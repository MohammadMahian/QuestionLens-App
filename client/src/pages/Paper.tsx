import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { RichTools } from '../components/RichTools.tsx'
import { toEditHtml, fromEditDom, plainText } from '../lib/rich.ts'
import { Printer, FileDown, FileType, Save, FolderOpen, Trash2, Plus, ArrowUp, ArrowDown, X, Bold, Italic, RotateCcw, Image as ImageIcon, Library, FilePlus2, Sigma, Building2, MousePointerClick, Presentation, ArrowLeft, ArrowRight, Minus, Move, Shuffle, Wand2, Copy, Pencil, KeyRound, Share2, CircleDot } from 'lucide-react'
import type { Question } from '../../../shared/types.ts'
import { usePaper, usePaperView, BN_FONTS, EN_FONTS, DEFAULT_HEADER, DEFAULT_SETTINGS, newPaperId, type ElementStyle, type PaperHeader, type PaperState } from '../store/paper.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText, ApiError } from '../lib/api.ts'
import { Badge, Button, Card, Confirm, Empty, Field, IconButton, Input, Modal, Segmented, Select, Switch, Textarea, toast, cx } from '../components/ui.tsx'
import { MathText } from '../components/MathText.tsx'
import { Figure } from '../components/Figure.tsx'
import { buildSections, questionLabel, sectionLabel, paperTotal, isMixed, shortOptions, answerText, lettered, letters, paperSettings, plabel, isEnglishPaper, type Section } from '../lib/paperModel.ts'
import { typeLabel, qLabel } from '../lib/labels.ts'
import { newQuestion } from '../components/QuestionEditor.tsx'
import { numerals, download, fmtDate } from '../lib/util.ts'
import { boardText } from '../lib/format.ts'
import { go } from '../App.tsx'
import { SetsModal, AutoPaperModal, RenameModal, copyPaper } from '../components/PaperTools.tsx'

// ---------- editing context ----------
interface Ctx {
  bnFont: string
  styles: Record<string, ElementStyle>
  selected: string | null
  editing: string | null
  select: (id: string | null) => void
  edit: (id: string | null) => void
}
const PaperCtx = createContext<Ctx>(null!)

/** Bangla fonts the app does not ship: they show only where the computer has them installed. */

function styleOf(st: ElementStyle | undefined): CSSProperties {
  if (!st) return {}
  return {
    ...(st.bn ? { ['--bnf' as string]: `'${st.bn}'` } : {}),
    ...(st.en ? { ['--enf' as string]: `'${st.en}'` } : {}),
    fontSize: st.size ? `${st.size}pt` : undefined,
    // false is a choice too: it un-bolds parts that are bold by default (institution, headings)
    fontWeight: st.bold === undefined ? undefined : st.bold ? 700 : 400,
    fontStyle: st.italic ? 'italic' : undefined,
    textAlign: st.align,
    ...(st.dx || st.dy ? { position: 'relative', left: `${st.dx ?? 0}mm`, top: `${st.dy ?? 0}mm` } : {}),
  }
}

/** A picture on the paper (logo, figure) that can be selected and moved like the texts. */
function Mov({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  const c = useContext(PaperCtx)
  return (
    <div data-edit={id} className={cx(className, c.selected === id && 'is-selected')} style={styleOf(c.styles[id])} onClick={(e) => { e.stopPropagation(); c.select(id) }}>
      {children}
    </div>
  )
}

/** Static Bangla/English text on the paper (labels, numbers). */
function Txt({ children, mixed = false }: { children: string; mixed?: boolean }) {
  const c = useContext(PaperCtx)
  return <MathText text={children} mixed={mixed} bijoy={c.bnFont === 'SutonnyMJ'} />
}

/** An element of the paper: click selects it (for fonts), double-click edits the text. */
function Ed({ id, value, onCommit, mixed = false, className, inline, placeholder }: { id: string; value: string; onCommit: (v: string) => void; mixed?: boolean; className?: string; inline?: boolean; placeholder?: string }) {
  const c = useContext(PaperCtx)
  const st = c.styles[id]
  const bnFont = st?.bn ?? c.bnFont
  const Tag = inline ? 'span' : 'div'
  if (c.editing === id) return <EditBox value={value} inline={inline} className={className} style={styleOf(st)} onDone={(v) => { if (v !== null && v !== value) onCommit(v); c.edit(null) }} />
  return (
    <Tag data-edit={id} className={cx(className, c.selected === id && 'is-selected')} style={styleOf(st)}
      onClick={(e) => { e.stopPropagation(); c.select(id) }} onDoubleClick={(e) => { e.stopPropagation(); c.select(id); c.edit(id) }}>
      {value ? <MathText text={value} mixed={mixed} bijoy={bnFont === 'SutonnyMJ'} /> : <span className="no-print text-slate-300">{placeholder ?? '…'}</span>}
    </Tag>
  )
}

function EditBox({ value, onDone, inline, className, style }: { value: string; onDone: (v: string | null) => void; inline?: boolean; className?: string; style: CSSProperties }) {
  const ref = useRef<HTMLElement>(null)
  const cancelled = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current!
    el.innerHTML = toEditHtml(value)
    document.execCommand('styleWithCSS', false, 'true') // colours become inline styles we can read back
    el.focus()
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false)
    const s = getSelection(); s?.removeAllRanges(); s?.addRange(r)
  }, [value])
  const Tag = inline ? 'span' : 'div'
  return (
    <Tag ref={ref as never} contentEditable suppressContentEditableWarning data-editing className={cx(className, 'whitespace-pre-wrap')} style={style}
      onBlur={(e) => {
        // the colour tools keep the edit open while the teacher picks a colour
        if ((e.relatedTarget as HTMLElement | null)?.closest?.('[data-rich-tools]')) return
        onDone(cancelled.current ? null : fromEditDom(ref.current!))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { cancelled.current = true; ref.current!.blur() }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ref.current!.blur()
      }}
      onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }}
      onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} />
  )
}

// ---------- image helper ----------
export async function imageToPng(file: Blob, max = 320): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c.toDataURL('image/png')
}

const BOARD_NOTES = {
  mcq: '[বিশেষ দ্রষ্টব্য: সরবরাহকৃত বহুনির্বাচনি অভীক্ষার উত্তরপত্রে প্রশ্নের ক্রমিক নম্বরের বিপরীতে প্রদত্ত বর্ণসংবলিত বৃত্তসমূহ হতে সঠিক/সর্বোৎকৃষ্ট উত্তরের বৃত্তটি বল পয়েন্ট কলম দ্বারা সম্পূর্ণ ভরাট কর। প্রতিটি প্রশ্নের মান ১।] প্রশ্নপত্রে কোনো প্রকার দাগ/চিহ্ন দেওয়া যাবে না।',
  cq: '[দ্রষ্টব্য: ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক। প্রদত্ত উদ্দীপকগুলো মনোযোগ দিয়ে পড়ে প্রশ্নগুলোর যথাযথ উত্তর দাও।]',
  other: '[দ্রষ্টব্য: ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক। সকল প্রশ্নের উত্তর দিতে হবে।]',
}

// ---------- page ----------
export function PaperPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const p = usePaper()
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [tab, setTab] = useState<'header' | 'settings' | 'questions' | 'saved'>('header')
  const [busy, setBusy] = useState<'' | 'docx' | 'save' | 'pdf' | 'pptx'>('')
  const s = p.settings
  const mode = usePaperView((v) => v.mode)
  const answersOnly = mode === 'answers'
  const suffix = mode === 'answers' ? ' - উত্তরমালা' : mode === 'omr' ? ' - OMR' : ''
  // phones can hand the PDF straight to WhatsApp, Messenger, Drive…
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })

  // Fill the institution from the saved profile the first time.
  useEffect(() => {
    if (p.header.institution || p.header.logo) return
    api<Partial<PaperHeader>>('/profile').then((pr) => {
      if (pr && (pr.institution || pr.logo)) usePaper.getState().setHeader({ institution: pr.institution ?? '', address: pr.address ?? '', logo: pr.logo ?? '' })
    }).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const updateQ = (id: string, patch: Partial<Question>) => p.set({ questions: p.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) })
  const setText = (id: string, v: string) => p.set({ texts: { ...p.texts, [id]: v } })

  // font toolbar: applies to the selected element, or to the whole paper when nothing is selected
  const selStyle = selected ? p.styles[selected] ?? {} : {}
  /** what the selected part looks like now, its default included (headings start bold) */
  const isBold = () => {
    if (selStyle.bold !== undefined) return selStyle.bold
    const el = selected ? document.querySelector(`.paper [data-edit="${CSS.escape(selected)}"]`) : null
    return !!el && Number(getComputedStyle(el).fontWeight) >= 600
  }
  const applyStyle = (patch: ElementStyle) => {
    if (!selected) {
      if (patch.bn) p.setSettings({ bnFont: patch.bn })
      if (patch.en) p.setSettings({ enFont: patch.en })
      if (patch.size) p.setSettings({ fontSize: patch.size })
      return
    }
    p.set({ styles: { ...p.styles, [selected]: { ...selStyle, ...patch } } })
  }
  const insertFraction = () => {
    const box = document.querySelector('.paper [data-editing]') as HTMLElement | null
    if (!box) return toast(t('আগে কোনো লেখায় দুইবার ক্লিক করে এডিট শুরু করুন। অথবা সরাসরি ৩/৪ লিখুন — নিজে থেকেই ভগ্নাংশ হবে।', 'Double-click a text to edit first. Or just type 3/4 — it becomes a fraction by itself.'), 'info')
    const sel = getSelection()?.toString() ?? ''
    document.execCommand('insertText', false, sel ? `{${sel}}/{ }` : '{লব}/{হর}')
  }

  const doPrint = () => { setSelected(null); setEditing(null); setTimeout(() => window.print(), 50) }
  const doDocx = async () => {
    setBusy('docx')
    try {
      const { exportDocx } = await import('../lib/docx.ts')
      const blob = await exportDocx(usePaper.getState(), { answersOnly })
      download(`${fileName(p)}${suffix}.docx`, blob)
      toast(t('Word ফাইল নামানো হয়েছে', 'Word file downloaded'))
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }
  // PDF and PowerPoint are printed by the server from this exact page, so they match the screen
  const doFile = async (kind: 'pdf' | 'pptx', share = false) => {
    setSelected(null); setEditing(null); setBusy(kind)
    try {
      await new Promise((r) => setTimeout(r, 50)) // let the selection outline go away
      const m = await import('../lib/exportPaper.ts')
      const blob = kind === 'pdf' ? await m.paperPdf() : await m.paperPptx()
      const name = `${fileName(p)}${suffix}.${kind}`
      if (share) {
        const file = new File([blob], name, { type: blob.type || 'application/pdf' })
        try { await navigator.share({ files: [file], title: name }) } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) download(name, blob) }
      } else download(name, blob)
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 'no_browser') toast(t('সার্ভারে PDF বানানোর ব্রাউজার নেই — "প্রিন্ট / PDF" দিয়ে সেভ করুন', 'No browser on the server to make the PDF — use "Print / PDF"'), 'error')
      else toast(errorText(e, lang), 'error')
    } finally { setBusy('') }
  }
  const doText = () => { download(`${fileName(p)}${suffix}.txt`, paperToText(usePaper.getState(), answersOnly), 'text/plain;charset=utf-8'); toast(t('টেক্সট ফাইল নামানো হয়েছে', 'Text file downloaded')) }
  const [naming, setNaming] = useState<string | null>(null)
  const [autoOpen, setAutoOpen] = useState(false)
  const save = async (name?: string) => {
    const cur = usePaper.getState()
    // the first save asks for a name, so saved papers can be told apart
    if (!cur.title && name === undefined) return setNaming([cur.header.examName, cur.header.subject, cur.header.className].filter(Boolean).join(' — ') || t('প্রশ্নপত্র', 'Question paper'))
    if (name !== undefined) usePaper.getState().set({ title: name.trim() || t('প্রশ্নপত্র', 'Question paper') })
    setBusy('save')
    try {
      const st = usePaper.getState()
      await api(`/papers/${st.id}`, { method: 'PUT', body: snapshot(st) })
      toast(t('প্রশ্নপত্র সংরক্ষিত হয়েছে', 'Paper saved'))
      window.dispatchEvent(new Event('ql-paper-saved')) // the saved list refreshes
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }

  const fit = useFitWidth()
  useEffect(() => {
    if (selected && !document.querySelector(`.paper [data-edit="${CSS.escape(selected)}"]`)) setSelected(null)
  })
  const [view, setView] = useState<'paper' | 'edit'>('paper')
  const ctx: Ctx = { bnFont: s.bnFont, styles: p.styles, selected, editing, select: setSelected, edit: setEditing }
  const fontStyle = { ['--bn' as string]: `'${s.bnFont}'`, ['--en' as string]: `'${s.enFont}'`, fontSize: `${s.fontSize}pt` } as CSSProperties

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('প্রশ্নপত্র', 'Question paper')}</h1>
          <p className="hidden text-slate-500 sm:block">{t('একবার ক্লিক: সিলেক্ট (ফন্ট বদলাতে, সরাতে) · টেনে বা তীর চিহ্নে সরান · দুইবার ক্লিক: লেখা এডিট · খালি জায়গায় ক্লিক: পুরো প্রশ্নপত্র', 'Click: select (font, move) · Drag or use the arrows to move · Double-click: edit text · Click empty space: whole paper')}</p>
          <p className="text-sm text-slate-500 sm:hidden">{t('ট্যাপ: সিলেক্ট · দুইবার ট্যাপ: লেখা বদলান · দুই আঙুলে বড় করে দেখুন', 'Tap: select · Double-tap: edit text · Pinch to zoom')}</p>
        </div>
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Button icon={<Save className="size-4" />} loading={busy === 'save'} disabled={!p.questions.length} onClick={() => save()}>{t('সংরক্ষণ', 'Save')}</Button>
          <Button icon={<FileType className="size-4" />} onClick={doText} disabled={!p.questions.length || mode === 'omr'}>{t('টেক্সট', 'Text')}</Button>
          <Button icon={<FileDown className="size-4" />} loading={busy === 'docx'} onClick={doDocx} disabled={!p.questions.length || mode === 'omr'}>Word</Button>
          <Button icon={<FileDown className="size-4" />} loading={busy === 'pdf'} onClick={() => doFile('pdf')} disabled={!p.questions.length || !!busy}>PDF</Button>
          <Button icon={<Presentation className="size-4" />} loading={busy === 'pptx'} onClick={() => doFile('pptx')} disabled={!p.questions.length || !!busy || mode !== 'paper'}>{t('স্লাইড', 'Slides')}</Button>
          {canShare && <Button icon={<Share2 className="size-4" />} onClick={() => doFile('pdf', true)} disabled={!p.questions.length || !!busy}>{t('শেয়ার', 'Share')}</Button>}
          <Button variant="primary" icon={<Printer className="size-4" />} onClick={doPrint} disabled={!p.questions.length}>{t('প্রিন্ট', 'Print')}</Button>
        </div>
      </div>

      <div className="no-print lg:hidden">
        <Segmented label={t('দেখুন', 'View')} value={view} onChange={setView} options={[
          { value: 'paper', label: t('প্রশ্নপত্র', 'Paper') },
          { value: 'edit', label: <span className="flex items-center gap-1">{t('শিরোনাম ও সেটিংস', 'Header & settings')}</span> },
        ]} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
        <Card className={cx('no-print min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto', view === 'paper' && 'max-lg:hidden')}>
          <div className="border-b border-slate-100 p-2 dark:border-slate-800">
            <Segmented size="sm" label={t('প্যানেল', 'Panel')} value={tab} onChange={setTab} options={[
              { value: 'header', label: t('শিরোনাম', 'Header') },
              { value: 'settings', label: t('সেটিংস', 'Settings') },
              { value: 'questions', label: <span className="flex items-center gap-1">{t('প্রশ্ন', 'Questions')}<Badge>{uiNum(p.questions.length)}</Badge></span> },
              { value: 'saved', label: t('সংরক্ষিত', 'Saved') },
            ]} />
          </div>
          <div className="p-4">
            {tab === 'header' && <HeaderForm />}
            {tab === 'settings' && <SettingsForm />}
            {tab === 'questions' && <QuestionsPanel />}
            {tab === 'saved' && <SavedPanel />}
          </div>
        </Card>

        <div className={cx('min-w-0 space-y-3', view === 'edit' && 'max-lg:hidden')}>
          {/* font toolbar: wraps onto more lines on phones, no sideways scrolling; sticks to the top only on wider screens */}
          <div className="no-print z-20 flex flex-wrap items-center gap-2 sm:sticky sm:top-14 [&>select]:max-w-full rounded-xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
            {p.questions.length > 0 && <Segmented size="sm" label={t('কী দেখাবে', 'Show')} value={mode} onChange={(v) => { setSelected(null); usePaperView.setState({ mode: v }) }} options={[
              { value: 'paper', label: t('প্রশ্নপত্র', 'Paper') },
              { value: 'answers', label: <span className="flex items-center gap-1"><KeyRound className="size-3.5" />{t('শুধু উত্তরমালা', 'Answer key only')}</span> },
              ...(p.questions.some((q) => q.type === 'mcq') ? [{ value: 'omr' as const, label: <span className="flex items-center gap-1"><CircleDot className="size-3.5" />{t('OMR উত্তরপত্র', 'OMR sheet')}</span> }] : []),
            ]} />}
            <span className={cx('flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium', selected ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>
              <MousePointerClick className="size-3.5" />{selected ? t('শুধু সিলেক্ট করা অংশে', 'Selected part only') : t('পুরো প্রশ্নপত্রে', 'Whole paper')}
            </span>
            <Select aria-label={t('বাংলা ফন্ট', 'Bangla font')} className="!h-8 !w-auto text-sm" value={selStyle.bn ?? s.bnFont} onChange={(e) => applyStyle({ bn: e.target.value as ElementStyle['bn'] })}>
              {BN_FONTS.map((f) => <option key={f} value={f}>{f}{f === 'Nikosh' ? t(' (কম্পিউটারে ইনস্টল থাকলে)', ' (if installed)') : ''}</option>)}
            </Select>
            <Select aria-label={t('ইংরেজি ফন্ট', 'English font')} className="!h-8 !w-auto text-sm" value={selStyle.en ?? s.enFont} onChange={(e) => applyStyle({ en: e.target.value as ElementStyle['en'] })}>
              {EN_FONTS.map((f) => <option key={f}>{f}</option>)}
            </Select>
            <Select aria-label={t('সাইজ', 'Size')} className="!h-8 !w-auto text-sm" value={selStyle.size ?? s.fontSize} onChange={(e) => applyStyle({ size: Number(e.target.value) })}>
              {[10, 11, 12, 13, 14, 15, 16, 18, 20, 24].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
            {selected && <>
              <IconButton label={t('বোল্ড', 'Bold')} className={isBold() ? '!bg-slate-200 dark:!bg-slate-700' : ''} onClick={() => applyStyle({ bold: !isBold() })}><Bold className="size-4" /></IconButton>
              <IconButton label={t('ইটালিক', 'Italic')} className={selStyle.italic ? '!bg-slate-200 dark:!bg-slate-700' : ''} onClick={() => applyStyle({ italic: !selStyle.italic })}><Italic className="size-4" /></IconButton>
              <IconButton label={t('এই অংশের ফরমেট মুছুন', 'Clear this format')} onClick={() => { const { [selected]: _x, ...rest } = p.styles; p.set({ styles: rest }) }}><RotateCcw className="size-4" /></IconButton>
            </>}
            <RichTools />
            <Button size="sm" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={insertFraction} title={t('ভগ্নাংশ বসান', 'Insert fraction')}>
              <span className="frac !text-xs"><span>ক</span><span>খ</span></span>{t('ভগ্নাংশ', 'Fraction')}
            </Button>
            {selected && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(null)}>{t('পুরো প্রশ্নপত্র', 'Whole paper')}</Button>}
          </div>

          {p.questions.length === 0 && !p.header.examName ? (
            <Card><Empty icon={<FilePlus2 className="size-5" />} title={t('প্রশ্নপত্রে এখনো কোনো প্রশ্ন নেই', 'The paper has no questions yet')}
              text={t('প্রশ্ন ব্যাংক থেকে প্রশ্ন বাছাই করে "প্রশ্নপত্রে যোগ" চাপুন, অথবা "প্রশ্ন তৈরি" পাতা থেকে যোগ করুন।', 'Pick questions in the bank and press "Add to paper", or add them from "Create Question".')}
              action={<div className="flex flex-wrap justify-center gap-2"><Button variant="primary" icon={<Library className="size-4" />} onClick={() => go('bank')}>{t('প্রশ্ন ব্যাংকে যান', 'Open the bank')}</Button><Button icon={<Wand2 className="size-4" />} onClick={() => setAutoOpen(true)}>{t('ব্যাংক থেকে অটো প্রশ্নপত্র', 'Auto paper from the bank')}</Button></div>} /></Card>
          ) : (
            <div ref={fit.boxRef} className="overflow-hidden rounded-xl bg-slate-200/70 p-2 dark:bg-slate-800/60 sm:p-5" onClick={() => setSelected(null)}>
              <PaperCtx.Provider value={ctx}>
                {/* phones: the whole A4 page is shrunk to the screen width, like a PDF viewer (pinch to zoom) */}
                <div style={fit.scale < 1 ? { width: fit.paperPx * fit.scale, height: fit.height * fit.scale, margin: '0 auto' } : undefined}>
                  <div ref={fit.areaRef} className="print-area" style={fit.scale < 1 ? { ...fontStyle, width: fit.paperPx, transform: `scale(${fit.scale})`, transformOrigin: 'top left' } : fontStyle}>
                    <PaperDoc p={p} updateQ={updateQ} setText={setText} />
                  </div>
                </div>
              </PaperCtx.Provider>
            </div>
          )}
        </div>
      </div>
      <AutoPaperModal open={autoOpen} onClose={() => setAutoOpen(false)} />
      {naming !== null && (
        <Modal open onClose={() => setNaming(null)} title={t('প্রশ্নপত্রের নাম', 'Name of the paper')}
          footer={<><Button onClick={() => setNaming(null)}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" onClick={() => { const n = naming; setNaming(null); save(n) }}>{t('সংরক্ষণ', 'Save')}</Button></>}>
          <Field label={t('নাম', 'Name')} hint={t('"সংরক্ষিত" তালিকায় এই নামে দেখাবে। পরে আবার সংরক্ষণ করলে নাম চাইবে না।', 'Shown with this name in the "Saved" list. Later saves do not ask again.')}>
            {(id) => <Input id={id} autoFocus value={naming} maxLength={80} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { const n = naming; setNaming(null); save(n) } }} />}</Field>
        </Modal>
      )}
    </div>
  )
}

const fileName = (p: PaperState) => (p.title || p.header.examName || p.header.subject || 'question-paper').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60)
/**
 * Keeps the open paper in the saved list before another one takes its place.
 * 'limit': the plan cannot save more papers, so the caller asks before going on without it.
 */
export async function keepOpenPaper(): Promise<'kept' | 'limit'> {
  const cur = usePaper.getState()
  if (!cur.questions.length) return 'kept'
  try { await api(`/papers/${cur.id}`, { method: 'PUT', body: snapshot(cur) }) } catch (e) {
    if (e instanceof ApiError && e.status === 402) return 'limit'
    throw e
  }
  window.dispatchEvent(new Event('ql-paper-saved'))
  return 'kept'
}
export const snapshot = (st: PaperState) => ({ id: st.id, title: st.title || st.header.examName || st.header.subject || 'প্রশ্নপত্র', header: st.header, settings: st.settings, questions: st.questions, texts: st.texts, styles: st.styles })

/** Shrinks the A4 paper to fit a narrow screen; returns the scale and the paper's own size. */
function useFitWidth() {
  const boxRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const [st, setSt] = useState({ scale: 1, height: 0, paperPx: 794 })
  useLayoutEffect(() => {
    const box = boxRef.current, area = areaRef.current
    if (!box || !area) return
    const measure = () => {
      const paper = area.querySelector<HTMLElement>('.paper')
      const paperPx = paper?.offsetWidth || 794 // 210 mm
      const cs = getComputedStyle(box)
      const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const scale = Math.min(1, Math.floor((avail / paperPx) * 1000) / 1000)
      const height = area.offsetHeight
      setSt((o) => (o.scale === scale && o.height === height && o.paperPx === paperPx ? o : { scale, height, paperPx }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box); ro.observe(area)
    return () => ro.disconnect()
  })
  return { ...st, boxRef, areaRef }
}

/** On phones the paper is shown shrunk (CSS transform): screen px per layout px. */
const scaleOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1

// ---------- the A4 document ----------
function PaperDoc({ p, updateQ, setText }: { p: PaperState; updateQ: (id: string, patch: Partial<Question>) => void; setText: (id: string, v: string) => void }) {
  const t = useT()
  const h = p.header, s = paperSettings(p.settings, h)
  const sections = useMemo(() => buildSections(p.questions, s), [p.questions, s])
  const total = paperTotal(sections)
  const mode = usePaperView((v) => v.mode)
  const answersOnly = mode === 'answers'
  const n = (x: number) => numerals(x, s.numerals)
  const tx = (id: string, def: string) => p.texts[id] ?? def
  const H = (field: keyof PaperHeader, ph: string, cls?: string, inline?: boolean) =>
    <Ed id={`h:${field}`} value={h[field]} placeholder={ph} className={cls} inline={inline} onCommit={(v) => usePaper.getState().setHeader({ [field]: v })} />
  const L = (id: string, def: string, cls?: string) => <Ed id={id} value={tx(id, def)} inline className={cls} onCommit={(v) => setText(id, v)} />
  const showLogo = s.layout === 'school' || !!h.logo
  const subtitle = s.en ? '' : sections.length === 1 && sections[0].type === 'mcq' ? '(বহুনির্বাচনি অভীক্ষা)' : sections.length === 1 && sections[0].type === 'cq' ? '(সৃজনশীল প্রশ্ন)' : ''

  // One delete button floats over the question under the mouse. It lives outside the questions:
  // an absolute button inside the two-column MCQ block stops Chrome from forming the columns.
  const paperRef = useRef<HTMLDivElement>(null)
  const [hoverQ, setHoverQ] = useState<{ id: string; top: number; left: number; k: number } | null>(null)
  const c = useContext(PaperCtx)
  const mover = useMover(paperRef, sections, c)
  const onHover = (e: React.MouseEvent) => {
    if (!matchMedia('(hover: hover)').matches) return // phones delete from the selected question's bar
    const target = e.target as HTMLElement
    if (target.closest('[data-del]')) return
    const el = target.closest<HTMLElement>('[data-qid]')
    if (!el || !paperRef.current) return setHoverQ(null)
    const pr = paperRef.current.getBoundingClientRect(), r = el.getBoundingClientRect()
    const k = scaleOf(paperRef.current)
    setHoverQ({ id: el.dataset.qid!, top: (r.top - pr.top) / k, left: (r.right - pr.left) / k, k })
  }

  const answerKey = <AnswerKeyBody p={p} sections={sections} />
  if (mode === 'omr') return <OmrSheet p={p} />
  if (answersOnly) return (
    // the answer key alone, with a short header so the sheet can be told apart (set, subject)
    <div className="paper mx-auto shadow-md" onClick={(e) => e.stopPropagation()}>
      <div className="text-center">
        {h.institution && <div className="text-[1.1em] font-bold"><Txt>{h.institution}</Txt></div>}
        {h.examName && <div className="font-semibold"><Txt>{h.examName}</Txt></div>}
        <div>{[h.className && `${plabel(s, 'class')}${h.className}`, h.subject && `${plabel(s, 'subject')}${h.subject}`, h.setCode && `${plabel(s, 'set')}${h.setCode}`].filter(Boolean).map((x, i) => <span key={i} className="mx-2"><Txt>{x as string}</Txt></span>)}</div>
        <div className="my-1.5 text-[1.15em] font-bold">{L('l:answers', plabel(s, 'answers'))}</div>
      </div>
      <hr className="mb-2 border-0 border-t-[1.5px] border-black" />
      {answerKey}
    </div>
  )

  return (
    <>
      <div ref={paperRef} className="paper relative mx-auto shadow-md" onClick={(e) => { e.stopPropagation(); if (!mover.justDragged()) c.select(null) }} onMouseOver={onHover} onMouseLeave={() => setHoverQ(null)} onPointerDown={mover.onPointerDown}>
        {mover.ui}
        {p.settings.mcqColumns === 2 && p.questions.some((q) => q.type === 'mcq') ? null : <PageBreaks paperRef={paperRef} />}
        {hoverQ && (
          <button type="button" data-del title={t('প্রশ্নপত্র থেকে মুছুন', 'Remove from paper')} aria-label={t('প্রশ্নপত্র থেকে মুছুন', 'Remove from paper')}
            onClick={() => { removeWithUndo(hoverQ.id, t); setHoverQ(null) }}
            style={{ top: hoverQ.top - 4 / hoverQ.k, left: hoverQ.left - 24 / hoverQ.k, transform: `scale(${1 / hoverQ.k})`, transformOrigin: 'top left' }}
            className="no-print absolute z-10 grid size-6 place-items-center rounded-md bg-red-600 text-white shadow hover:bg-red-700">
            <Trash2 className="size-3.5" />
          </button>
        )}
        {/* set / code row */}
        {(h.setCode || h.subjectCode) && (
          <div className="flex items-baseline justify-between">
            {h.setCode ? <span className="border-[1.5px] border-black px-2.5 font-bold"><Txt>{plabel(s, 'set')}</Txt>{H('setCode', '', '', true)}</span> : <span />}
            {h.subjectCode && <span><Txt>{plabel(s, 'subjectCode')}</Txt><span className="inline-flex align-middle">{[...h.subjectCode].map((ch, i) => <span key={i} className="w-[1.5em] border border-black text-center leading-tight"><Txt>{ch}</Txt></span>)}</span></span>}
          </div>
        )}
        <div className={cx('grid items-center gap-2', showLogo ? 'grid-cols-[24mm_1fr_24mm]' : 'grid-cols-1')}>
          {showLogo && <Mov id="logo" className="justify-self-center"><LogoBox /></Mov>}
          <div className="text-center">
            {H('institution', 'প্রতিষ্ঠানের নাম', 'text-[1.2em] font-bold')}
            {(h.address || s.layout === 'school') && H('address', 'ঠিকানা', 'text-[0.85em]')}
            {H('examName', 'পরীক্ষার নাম', s.layout === 'board' ? 'text-[1.1em] font-bold' : 'font-semibold')}
            <div>
              {s.layout === 'school' ? (
                <>{L('l:class', plabel(s, 'class'))}{H('className', 'শ্রেণি', '', true)}<span className="inline-block w-6" />{L('l:subject', plabel(s, 'subject'))}{H('subject', 'বিষয়', '', true)}</>
              ) : (
                <>{H('subject', 'বিষয়', 'font-bold', true)}{subtitle && <> {L('l:subtitle', subtitle)}</>}</>
              )}
            </div>
          </div>
          {showLogo && <div />}
        </div>
        <div className="mt-1 flex items-baseline justify-between">
          <span>{L('l:time', plabel(s, 'time'))}{H('time', '…', '', true)}</span>
          <span>{L('l:full', plabel(s, 'full'))}<Ed id="h:fullMarks" inline value={h.fullMarks || (total ? n(total) : '')} onCommit={(v) => usePaper.getState().setHeader({ fullMarks: v })} /></span>
        </div>
        {h.instructions && <Ed id="h:instructions" value={h.instructions} className="mb-2 mt-1 text-justify text-[0.8em]" onCommit={(v) => usePaper.getState().setHeader({ instructions: v })} />}
        <hr className="my-1.5 border-0 border-t-[1.5px] border-black" />

        {sections.map((sec, si) => (
          <div key={sec.key} className="mt-2">
            {sec.title && (sections.length > 1 || s.layout === 'school' || !!sec.anyOf) && (
              s.layout === 'board'
                ? <div className="avoid my-1.5 flex items-baseline justify-between gap-2 font-bold"><span>{L(`sec:${sec.key}`, sec.title)}</span>{s.showMarks && sec.marksLine && <span className="font-normal"><Txt>{`(${sec.marksLine})`}</Txt></span>}</div>
                : <div className="avoid mb-1 flex items-baseline justify-between font-bold"><span><Txt>{sectionLabel(s, si)}</Txt>{L(`sec:${sec.key}`, `${sec.title}:`)}</span>{s.showMarks && <span className="font-normal"><Txt>{sec.marksLine}</Txt></span>}</div>
            )}
            <SectionBody sec={sec} p={p} updateQ={updateQ} />
          </div>
        ))}
      </div>

      {s.includeAnswerKey && p.questions.length > 0 && (
        <div className="paper mx-auto mt-5 shadow-md" onClick={(e) => e.stopPropagation()}>
          <div className="mb-2 text-center text-[1.15em] font-bold">{L('l:answers', plabel(s, 'answers'))}</div>
          {answerKey}
        </div>
      )}
    </>
  )
}

/** A bubble answer sheet for the MCQs: name, roll and set bubbles, then one row of ক–ঘ per question. */
/**
 * MCQ answer sheet laid out like the education boards' OMR sheet: title band, roll / registration /
 * subject code / set code bubble grids, the right and wrong ways to fill, answer grid in blocks of
 * ten, signature boxes and corner marks. Ink is red like the board's sheet, or black for photocopies.
 */
function OmrSheet({ p }: { p: PaperState }) {
  const h = p.header, s = p.settings
  const nMcq = p.questions.filter((q) => q.type === 'mcq').length
  const n = (x: number) => numerals(x, s.numerals)
  const ink = s.omrColor === 'black' ? '#000' : '#c8102e'
  const digits = Array.from({ length: 10 }, (_, d) => n(d))
  const B = ({ ch, fill }: { ch: string; fill?: boolean }) => (
    <span className="inline-grid size-[1.42em] place-items-center rounded-full border text-[0.74em] leading-none" style={{ borderColor: ink, color: fill ? '#fff' : ink, background: fill ? '#000' : undefined }}><Txt>{ch}</Txt></span>
  )
  const Box = ({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) => (
    <div className={cx('border-[1.5px]', className)} style={{ borderColor: ink }}>
      <div className="px-1 py-0.5 text-center text-[0.8em] font-bold text-white" style={{ background: ink }}><Txt>{title}</Txt></div>
      <div className="p-1.5">{children}</div>
    </div>
  )
  /** columns of write-in box + 0–9 bubbles; `given` pre-fills the write-in boxes */
  const DigitGrid = ({ count, given = '' }: { count: number; given?: string }) => {
    const g = given.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '').slice(0, count)
    return (
      <div className="flex justify-center gap-[3px]">
        {Array.from({ length: count }, (_, c) => (
          <div key={c} className="flex flex-col items-center gap-[2px]">
            <span className="mb-0.5 grid h-[1.55em] w-[1.55em] place-items-center border text-[0.85em] font-bold" style={{ borderColor: ink }}><Txt>{g[c] ? n(Number(g[c])) : ''}</Txt></span>
            {digits.map((d) => <B key={d} ch={d} />)}
          </div>
        ))}
      </div>
    )
  }
  const blocks = Array.from({ length: Math.ceil(nMcq / 10) }, (_, b) => Array.from({ length: Math.min(10, nMcq - b * 10) }, (_, i) => b * 10 + i + 1))
  const corner = 'absolute size-[5mm] bg-black'
  const info = [['শ্রেণি', h.className], ['বিষয়', h.subject], ['সময়', h.time], ['পূর্ণমান', h.fullMarks]].filter(([, v]) => v)
  return (
    <div className="paper relative mx-auto shadow-md" onClick={(e) => e.stopPropagation()}>
      <span className={cx(corner, 'left-[6mm] top-[6mm]')} /><span className={cx(corner, 'right-[6mm] top-[6mm]')} />
      <span className={cx(corner, 'bottom-[6mm] left-[6mm]')} /><span className={cx(corner, 'bottom-[6mm] right-[6mm]')} />

      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
        <div className="w-[18mm]">{h.logo && <img src={h.logo} alt="" className="max-h-[18mm] max-w-[18mm] object-contain" />}</div>
        <div className="text-center">
          {h.institution && <div className="text-[1.25em] font-bold leading-tight"><Txt>{h.institution}</Txt></div>}
          {h.address && <div className="text-[0.85em]"><Txt>{h.address}</Txt></div>}
          {h.examName && <div className="font-semibold"><Txt>{h.examName}</Txt></div>}
          <div className="mt-1 inline-block rounded-full px-4 py-0.5 font-bold text-white" style={{ background: ink }}><Txt>বহুনির্বাচনি অভীক্ষার উত্তরপত্র</Txt></div>
        </div>
        <div className="w-[18mm]" />
      </div>
      {info.length > 0 && (
        <div className="mt-2 flex flex-wrap justify-center gap-x-6 text-[0.9em]">
          {info.map(([l, v]) => <span key={l}><Txt>{l + ': ' + v}</Txt></span>)}
        </div>
      )}

      <div className="mt-2 flex items-end gap-2 text-[0.92em]"><Txt>পরীক্ষার্থীর নাম:</Txt><span className="flex-1 border-b border-dotted border-black" /></div>

      <div className="mt-3 flex items-start justify-between gap-2">
        <Box title="রোল নম্বর"><DigitGrid count={6} /></Box>
        <Box title="রেজিস্ট্রেশন নম্বর"><DigitGrid count={10} /></Box>
        <Box title="বিষয় কোড"><DigitGrid count={3} given={h.subjectCode} /></Box>
        <div className="flex flex-col gap-2">
          <Box title="সেট কোড" className="min-w-[17mm]">
            <div className="flex flex-col items-center gap-[3px]">
              <span className="mb-0.5 grid h-[1.55em] w-[1.55em] place-items-center border text-[0.85em] font-bold" style={{ borderColor: ink }}><Txt>{h.setCode}</Txt></span>
              {['ক', 'খ', 'গ', 'ঘ'].map((c) => <B key={c} ch={c} />)}
            </div>
          </Box>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2 text-[0.8em]">
        <div className="border-[1.5px] p-1.5" style={{ borderColor: ink }}>
          <div className="font-bold" style={{ color: ink }}><Txt>নির্দেশনা</Txt></div>
          <Txt>১. শুধু কালো বল পয়েন্ট কলম ব্যবহার করবে। ২. সঠিক উত্তরের বৃত্তটি সম্পূর্ণ ভরাট করবে। ৩. উত্তরপত্র ভাঁজ করবে না, এতে কোনো দাগ দেবে না। ৪. একবার ভরাট করা উত্তর বদলানো যাবে না।</Txt>
        </div>
        <div className="border-[1.5px] p-1.5" style={{ borderColor: ink }}>
          <div className="mb-1 font-bold" style={{ color: ink }}><Txt>বৃত্ত ভরাটের নিয়ম</Txt></div>
          <div className="flex items-center gap-1.5"><Txt>সঠিক:</Txt><B ch="ক" /><B ch="" fill /><B ch="গ" /><B ch="ঘ" /></div>
          <div className="mt-1 flex items-center gap-1.5"><Txt>ভুল:</Txt>
            {['✓', '✗', '•'].map((m) => <span key={m} className="inline-grid size-[1.42em] place-items-center rounded-full border text-[0.85em] font-bold leading-none" style={{ borderColor: ink }}>{m}</span>)}
            <span className="inline-block size-[1.42em] rounded-full border" style={{ borderColor: ink, background: 'linear-gradient(90deg,#000 50%,transparent 50%)' }} />
          </div>
        </div>
      </div>

      <div className="mt-3 border-[1.5px] p-2" style={{ borderColor: ink }}>
        <div className="mb-1.5 text-center text-[0.85em] font-bold" style={{ color: ink }}><Txt>উত্তর</Txt></div>
        <div className="flex flex-wrap justify-around gap-y-3">
          {blocks.map((col, ci) => (
            <div key={ci} className="space-y-[4px]">
              {col.map((no) => (
                <div key={no} className={cx('flex items-center gap-1.5', no % 5 === 0 && no % 10 !== 0 && 'mb-[7px]')}>
                  <span className="w-[1.7em] text-right text-[0.9em] font-semibold"><Txt>{n(no)}</Txt></span>
                  {['ক', 'খ', 'গ', 'ঘ'].map((c) => <B key={c} ch={c} />)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 text-[0.82em]">
        {['পরীক্ষার্থীর স্বাক্ষর', 'কক্ষ পরিদর্শকের স্বাক্ষর ও তারিখ'].map((l) => (
          <div key={l} className="border-[1.5px]" style={{ borderColor: ink }}>
            <div className="h-[11mm]" />
            <div className="border-t px-1 text-center" style={{ borderColor: ink }}><Txt>{l}</Txt></div>
          </div>
        ))}
      </div>
    </div>
  )
}

function AnswerKeyBody({ p, sections }: { p: PaperState; sections: Section[] }) {
  const h = p.header, s = paperSettings(p.settings, h)
  return (
    <>
          {sections.map((sec) => (
            <div key={sec.key} className="mb-2">
              {sec.name && sections.length > 1 && <div className="font-bold"><Txt>{sec.name}</Txt></div>}
              <div className={cx(sec.type === 'mcq' ? 'grid grid-cols-4 gap-x-4' : 'space-y-0.5')}>
                {sec.questions.map((q, i) => (
                  <div key={q.id} className="flex gap-1.5">
                    <Txt>{questionLabel(s, sec, i, q)}</Txt>
                    <span className="flex-1"><Txt mixed={isMixed(q, s, h)}>{q.type === 'mcq' ? answerText(q, s).split('.')[0] : answerText(q, s)}</Txt></span>
                  </div>
                ))}
              </div>
            </div>
          ))}
    </>
  )
}

// ---------- moving things on the paper ----------
// Questions (ids "q:…") keep their flow and only change order; everything else (header texts,
// section titles, logo, figures) moves freely by a dx/dy offset in mm.
const isQuestionId = (id: string) => id.startsWith('q:')
const qidOf = (id: string) => id.slice(2).split(':')[0]
const round = (x: number) => Math.round(x * 2) / 2

function setStyle(id: string, patch: Partial<ElementStyle>) {
  const st = usePaper.getState()
  st.set({ styles: { ...st.styles, [id]: { ...st.styles[id], ...patch } } })
}
function nudge(id: string, dx: number, dy: number) {
  const cur = usePaper.getState().styles[id] ?? {}
  setStyle(id, { dx: round((cur.dx ?? 0) + dx), dy: round((cur.dy ?? 0) + dy) })
}
/** Moves question `id` just before or after question `target`. */
function reorder(id: string, target: string, where: 'before' | 'after') {
  if (id === target) return
  const qs = [...usePaper.getState().questions]
  const from = qs.findIndex((q) => q.id === id)
  if (from < 0) return
  const [q] = qs.splice(from, 1)
  let to = qs.findIndex((x) => x.id === target)
  if (to < 0) return
  if (where === 'after') to++
  qs.splice(to, 0, q)
  usePaper.getState().set({ questions: qs })
}

type Drag = { id: string; x0: number; y0: number; dx0: number; dy0: number; mm: number; moved: boolean; target: { id: string; where: 'before' | 'after' } | null }

function useMover(paperRef: React.RefObject<HTMLDivElement | null>, sections: Section[], c: Ctx) {
  const t = useT()
  const styles = usePaper((st) => st.styles)
  const drag = useRef<Drag | null>(null)
  const dragged = useRef(0)
  const [drop, setDrop] = useState<{ top: number; left: number; width: number } | null>(null)
  const [pad, setPad] = useState<{ top: number; left: number; k: number } | null>(null)
  const sel = c.editing ? null : c.selected

  const moveQ = (qid: string, dir: -1 | 1) => {
    for (const sec of sections) {
      const i = sec.questions.findIndex((q) => q.id === qid)
      if (i < 0) continue
      const nb = sec.questions[i + dir]
      if (nb) reorder(qid, nb.id, dir > 0 ? 'after' : 'before')
      return
    }
  }

  // keep the arrow pad next to the selected element
  useLayoutEffect(() => {
    const paper = paperRef.current
    const el = sel && paper?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(sel)}"]`)
    if (!paper || !el) { if (pad) setPad(null); return }
    const pr = paper.getBoundingClientRect(), r = el.getBoundingClientRect()
    const k = scaleOf(paper)
    const next = { top: Math.round((r.top - pr.top) / k), left: Math.round(Math.max((r.left - pr.left) / k, 0)), k: Math.round(k * 1000) / 1000 }
    if (!pad || pad.top !== next.top || pad.left !== next.left || pad.k !== next.k) setPad(next)
  })

  // keyboard: arrows move the selected element (Shift = 5 mm)
  useEffect(() => {
    if (!sel) return
    const onKey = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement
      if (tg.closest('input, textarea, select, [contenteditable="true"]')) return
      const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
      if (!d) return
      e.preventDefault()
      if (isQuestionId(sel)) { if (d[1]) moveQ(qidOf(sel), d[1] as -1 | 1) }
      else nudge(sel, d[0] * (e.shiftKey ? 5 : 1), d[1] * (e.shiftKey ? 5 : 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onPointerDown = (e: React.PointerEvent) => {
    if (c.editing || e.button !== 0) return
    const tg = e.target as HTMLElement
    if (tg.closest('[data-pad], [data-del]')) return
    const el = tg.closest<HTMLElement>('[data-edit]')
    if (!el || e.pointerType !== 'mouse') return
    startDrag(e, el.dataset.edit!)
  }
  const startDrag = (e: React.PointerEvent, id: string) => {
    if (!paperRef.current) return
    const st = usePaper.getState().styles[id] ?? {}
    drag.current = { id, x0: e.clientX, y0: e.clientY, dx0: st.dx ?? 0, dy0: st.dy ?? 0, mm: paperRef.current.getBoundingClientRect().width / 210, moved: false, target: null }
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const ddx = e.clientX - d.x0, ddy = e.clientY - d.y0
      if (!d.moved) {
        if (Math.hypot(ddx, ddy) < 5) return
        d.moved = true
        c.select(d.id)
        getSelection()?.removeAllRanges()
        document.body.style.userSelect = 'none'
      }
      e.preventDefault()
      if (!isQuestionId(d.id)) return setStyle(d.id, { dx: round(d.dx0 + ddx / d.mm), dy: round(d.dy0 + ddy / d.mm) })
      // a question: find the question under the finger and show where it will land
      const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-qid]')
      const paper = paperRef.current
      if (!under || !paper || under.dataset.qid === qidOf(d.id)) { d.target = null; return setDrop(null) }
      const r = under.getBoundingClientRect(), pr = paper.getBoundingClientRect()
      const where = e.clientY < r.top + r.height / 2 ? 'before' : 'after'
      d.target = { id: under.dataset.qid!, where }
      const k = scaleOf(paper)
      setDrop({ top: ((where === 'before' ? r.top : r.bottom) - pr.top) / k, left: (r.left - pr.left) / k, width: r.width / k })
    }
    const onUp = () => {
      const d = drag.current
      drag.current = null
      if (!d?.moved) return
      document.body.style.userSelect = ''
      dragged.current = Date.now()
      if (d.target) reorder(qidOf(d.id), d.target.id, d.target.where)
      setDrop(null)
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp) }
  }, [c, paperRef])

  const btn = 'grid size-10 place-items-center rounded-md sm:size-8 text-slate-700 hover:bg-slate-100 active:bg-brand-100 dark:text-slate-200 dark:hover:bg-slate-800'
  const isQ = sel ? isQuestionId(sel) : false
  const pic = sel === 'logo' || sel?.startsWith('fig:')
  const st = (sel && styles[sel]) || {}
  // press: one step; hold: keeps stepping (moving 2 cm needs no 20 taps)
  const hold = useRef<number>(0)
  const stopHold = () => { clearTimeout(hold.current); clearInterval(hold.current) }
  useEffect(() => stopHold, [])
  const B = (label: string, icon: React.ReactNode, on: () => void, repeat = true) => (
    <button type="button" title={label} aria-label={label} className={btn}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); on(); stopHold(); if (repeat) hold.current = window.setTimeout(() => { hold.current = window.setInterval(on, 90) }, 400) }}
      onPointerUp={stopHold} onLostPointerCapture={stopHold} onPointerCancel={stopHold}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); on() } }}>{icon}</button>
  )
  const ui = (
    <>
      {drop && <div className="no-print pointer-events-none absolute z-30 h-0.5 rounded bg-brand-600" style={{ top: drop.top - 1, left: drop.left, width: drop.width }} />}
      {sel && pad && (
        // drawn at full size even when the page is shrunk to fit a phone
        <div data-pad className="no-print absolute z-30 flex touch-none items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 font-sans shadow-lg dark:border-slate-700 dark:bg-slate-900"
          style={{ top: Math.max(pad.top - 46 / pad.k, 0), left: Math.max(0, Math.min(pad.left, 794 - 260 / pad.k)), transform: pad.k < 1 ? `scale(${1 / pad.k})` : undefined, transformOrigin: 'top left' }}
          onClick={(e) => e.stopPropagation()}>
          <span role="button" tabIndex={-1} title={t('ধরে টেনে সরান', 'Hold and drag to move')} aria-label={t('ধরে টেনে সরান', 'Hold and drag to move')}
            className={cx(btn, 'cursor-grab text-brand-600')} onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); startDrag(e, sel) }}><Move className="size-4" /></span>
          {isQ ? <>
            {B(t('উপরে নিন', 'Move up'), <ArrowUp className="size-4" />, () => moveQ(qidOf(sel), -1), false)}
            {B(t('নিচে নিন', 'Move down'), <ArrowDown className="size-4" />, () => moveQ(qidOf(sel), 1), false)}
            <span className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />
            <button type="button" title={t('প্রশ্নপত্র থেকে মুছুন', 'Remove from paper')} aria-label={t('প্রশ্নপত্র থেকে মুছুন', 'Remove from paper')} className={cx(btn, '!text-red-600')}
              onClick={(e) => { e.stopPropagation(); removeWithUndo(qidOf(sel), t); c.select(null) }}>
              <Trash2 className="size-4" /></button>
          </> : <>
            {B(t('বামে', 'Left'), <ArrowLeft className="size-4" />, () => nudge(sel, -1, 0))}
            {B(t('উপরে', 'Up'), <ArrowUp className="size-4" />, () => nudge(sel, 0, -1))}
            {B(t('নিচে', 'Down'), <ArrowDown className="size-4" />, () => nudge(sel, 0, 1))}
            {B(t('ডানে', 'Right'), <ArrowRight className="size-4" />, () => nudge(sel, 1, 0))}
            {pic && <>
              <span className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />
              {B(t('ছোট করুন', 'Smaller'), <Minus className="size-4" />, () => setStyle(sel, { scale: Math.max(0.4, Math.round(((st.scale ?? 1) - 0.1) * 10) / 10) }))}
              {B(t('বড় করুন', 'Bigger'), <Plus className="size-4" />, () => setStyle(sel, { scale: Math.min(2.5, Math.round(((st.scale ?? 1) + 0.1) * 10) / 10) }))}
            </>}
            {(st.dx || st.dy || (st.scale && st.scale !== 1)) ? <>
              <span className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />
              {B(t('আগের জায়গায় ফেরান', 'Back to its place'), <RotateCcw className="size-4" />, () => setStyle(sel, { dx: undefined, dy: undefined, scale: undefined }))}
            </> : null}
          </>}
        </div>
      )}
    </>
  )
  return { onPointerDown, ui, justDragged: () => Date.now() - dragged.current < 300 }
}

/** Dashed lines where the printed pages end. On screen the paper has 14 mm padding; in print that is the @page margin,
 *  so each A4 page holds 269 mm. Only right for one-column layout: print splits columns page by page, the screen does not. */
function PageBreaks({ paperRef }: { paperRef: React.RefObject<HTMLDivElement | null> }) {
  const t = useT()
  const [lines, setLines] = useState<number[]>([])
  // useEffect, not useLayoutEffect: the parent div's ref is set only after a child's layout effects run
  useEffect(() => {
    const el = paperRef.current
    if (!el) return
    const measure = () => {
      const mm = el.offsetWidth / 210
      const out: number[] = []
      for (let k = 1; (14 + 269 * k) * mm < el.offsetHeight - 14 * mm; k++) out.push(Math.round((14 + 269 * k) * mm))
      setLines((o) => (o.join() === out.join() ? o : out))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [paperRef])
  return <>{lines.map((top, i) => (
    <div key={top} className="no-print pointer-events-none absolute inset-x-0 z-0 border-t-2 border-dashed border-sky-400/70" style={{ top }}>
      <span className="absolute right-1 -top-4 rounded bg-sky-100 px-1 font-sans text-[10px] text-sky-700">{t(`পৃষ্ঠা ${uiNum(i + 2)} শুরু (প্রায়)`, `Page ${i + 2} starts (about)`)}</span>
    </div>
  ))}</>
}

/** Removes a question and offers "ফেরান" (undo) in the toast. */
function removeWithUndo(id: string, t: (bn: string, en: string) => string) {
  const before = usePaper.getState()
  const snap = { questions: before.questions, texts: before.texts }
  removeFromPaper(id)
  toast(t('প্রশ্নটি প্রশ্নপত্র থেকে সরানো হয়েছে', 'Question removed from the paper'), 'info', { label: t('ফেরান', 'Undo'), run: () => usePaper.getState().set(snap) })
}

/** Removes one question from the current paper (the bank copy stays). */
function removeFromPaper(id: string) {
  const p = usePaper.getState()
  // drop the paper-only text edits of that question too
  const texts = Object.fromEntries(Object.entries(p.texts).filter(([k]) => k !== `q:${id}` && !k.startsWith(`q:${id}:`)))
  p.set({ questions: p.questions.filter((x) => x.id !== id), texts })
}

function SectionBody({ sec, p, updateQ }: { sec: Section; p: PaperState; updateQ: (id: string, patch: Partial<Question>) => void }) {
  const s = paperSettings(p.settings, p.header)
  const setItem = (q: Question, itemId: string, text: string) => updateQ(q.id, { items: q.items.map((i) => (i.id === itemId ? { ...i, text } : i)) })
  const n = (x: number) => numerals(x, s.numerals)
  const isMcqCols = sec.type === 'mcq' && s.mcqColumns === 2
  return (
    <div className={cx(isMcqCols && 'mcq-cols columns-2 text-[0.92em]')}>
      {sec.questions.map((q, i) => {
        const mixed = isMixed(q, s, p.header)
        const label = questionLabel(s, sec, i, q)
        const showQMarks = s.showMarks && s.layout === 'board' && (q.type === 'short' || q.type === 'broad') && !lettered(s, sec.type)
        return (
          <div key={q.id} data-qid={q.id} className={cx('avoid flex gap-1 rounded-sm hover:bg-red-50/40', q.type === 'cq' ? 'mb-3' : 'mb-1.5')}>
            <span className="min-w-[1.6em]"><Txt>{label}</Txt></span>
            <div className="min-w-0 flex-1">
              <div className="flex gap-2">
                <Ed id={`q:${q.id}`} className="flex-1 text-justify" value={q.stem} mixed={mixed} onCommit={(v) => updateQ(q.id, { stem: v })} />
                {showQMarks && <span><Txt>{n(q.marks)}</Txt></span>}
              </div>
              {q.figure && <Mov id={`fig:${q.id}`}><Figure svg={q.figure} scale={p.styles[`fig:${q.id}`]?.scale} className={isMcqCols ? 'max-w-[55mm]' : undefined} /></Mov>}
              {q.type === 'mcq' && (
                <div className={cx('grid gap-x-2', shortOptions(q) && !isMcqCols ? 'grid-cols-4' : 'grid-cols-2')}>
                  {q.items.map((it, k) => (
                    <div key={it.id} className="flex gap-1"><Txt>{`${letters(s)[k]}.`}</Txt><Ed id={`q:${q.id}:${it.id}`} inline value={it.text} mixed={mixed} onCommit={(v) => setItem(q, it.id, v)} /></div>
                  ))}
                </div>
              )}
              {q.type === 'cq' && q.items.map((it, k) => (
                <div key={it.id} className="flex gap-1.5">
                  <Txt>{`${letters(s)[k]}.`}</Txt>
                  <Ed id={`q:${q.id}:${it.id}`} className="flex-1 text-justify" value={it.text} mixed={mixed} onCommit={(v) => setItem(q, it.id, v)} />
                  {s.showMarks && it.marks != null && <span className="min-w-[1.4em] text-right"><Txt>{n(it.marks)}</Txt></span>}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function LogoBox() {
  const t = useT()
  const logo = usePaper((s) => s.header.logo)
  const ref = useRef<HTMLInputElement>(null)
  return (
    <button type="button" onClick={(e) => { if (logo) return; e.stopPropagation(); ref.current?.click() }} onDoubleClick={(e) => { e.stopPropagation(); ref.current?.click() }}
      title={logo ? t('দুইবার ক্লিক: লোগো বদলান', 'Double-click: change logo') : t('লোগো দিন', 'Add a logo')}
      style={{ zoom: usePaper.getState().styles.logo?.scale ?? 1 }}
      className={cx('grid size-[24mm] place-items-center overflow-hidden rounded-full text-center font-sans text-[11px] text-slate-500', !logo && 'border-[1.5px] border-dashed border-slate-400')}>
      {logo ? <img src={logo} alt="" className="size-full object-contain" /> : <span className="no-print px-1">{t('লোগো দিতে ক্লিক করুন', 'Click to add a logo')}</span>}
      <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) usePaper.getState().setHeader({ logo: await imageToPng(f) }); e.target.value = '' }} />
    </button>
  )
}

// ---------- side panels ----------
function HeaderForm() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const h = usePaper((s) => s.header)
  const qs = usePaper((s) => s.questions)
  const setHeader = usePaper((s) => s.setHeader)
  const f = (k: keyof PaperHeader, label: string, ph = '') => <Field label={label}>{(id) => <Input id={id} value={h[k]} placeholder={ph} onChange={(e) => setHeader({ [k]: e.target.value })} />}</Field>
  const saveProfile = async () => {
    try { await api('/profile', { method: 'PUT', body: { institution: h.institution, address: h.address, logo: h.logo } }); toast(t('প্রতিষ্ঠানের তথ্য সংরক্ষিত — পরের প্রশ্নপত্রে নিজে থেকেই বসবে', 'Institution saved — it will fill in automatically next time')) }
    catch (e) { toast(errorText(e, lang), 'error') }
  }
  const boardNote = () => {
    const types = new Set(qs.map((q) => q.type))
    if (isEnglishPaper(h)) return setHeader({ instructions: '[N.B. The figures in the right margin indicate full marks. Answer all the questions.]' })
    setHeader({ instructions: types.size === 1 && types.has('mcq') ? BOARD_NOTES.mcq : types.size === 1 && types.has('cq') ? BOARD_NOTES.cq : BOARD_NOTES.other })
  }
  return (
    <div className="space-y-3">
      {f('institution', t('প্রতিষ্ঠানের নাম', 'Institution'))}
      {f('address', t('ঠিকানা', 'Address'))}
      <div className="flex items-center gap-2">
        {h.logo ? <img src={h.logo} alt="" className="size-12 rounded-full border border-slate-200 object-contain" /> : <span className="grid size-12 place-items-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800"><ImageIcon className="size-5" /></span>}
        <label className="cursor-pointer text-sm font-medium text-brand-600 hover:underline">
          {h.logo ? t('লোগো বদলান', 'Change logo') : t('লোগো দিন', 'Add logo')}
          <input type="file" accept="image/*" hidden onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) setHeader({ logo: await imageToPng(fl) }); e.target.value = '' }} />
        </label>
        {h.logo && <button className="text-sm text-slate-500 hover:text-red-600" onClick={() => setHeader({ logo: '' })}>{t('সরান', 'Remove')}</button>}
      </div>
      <Button size="sm" className="w-full" icon={<Building2 className="size-4" />} onClick={saveProfile}>{t('প্রতিষ্ঠানের তথ্য মনে রাখুন', 'Remember institution')}</Button>
      <hr className="border-slate-100 dark:border-slate-800" />
      {f('examName', t('পরীক্ষার নাম', 'Exam name'), t('অর্ধবার্ষিক পরীক্ষা — ২০২৬', 'Half-yearly exam — 2026'))}
      <div className="grid grid-cols-2 gap-2">
        {f('className', t('শ্রেণি', 'Class'))}
        {f('subject', t('বিষয়', 'Subject'))}
        {f('time', t('সময়', 'Time'), t('২ ঘণ্টা ৩০ মিনিট', '2 h 30 min'))}
        {f('fullMarks', t('পূর্ণমান', 'Full marks'), t('নিজে থেকে', 'Auto'))}
        {f('setCode', t('সেট', 'Set'), 'ক')}
        {f('subjectCode', t('বিষয় কোড', 'Subject code'), '১০৯')}
      </div>
      <Field label={t('নির্দেশনা', 'Instructions')}>{(id) => <Textarea id={id} value={h.instructions} onChange={(e) => setHeader({ instructions: e.target.value })} />}</Field>
      <Button size="sm" variant="ghost" onClick={boardNote}>{t('বোর্ডের নির্দেশনা বসান', 'Insert board instructions')}</Button>
    </div>
  )
}

function SettingsForm() {
  const t = useT()
  const s = usePaper((x) => x.settings)
  const set = usePaper((x) => x.setSettings)
  const styles = usePaper((x) => x.styles)
  const hasMcq = usePaper((x) => x.questions.some((q) => q.type === 'mcq'))
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t('ফরমেট', 'Format')}</p>
        <Segmented size="sm" label={t('ফরমেট', 'Format')} value={s.layout} onChange={(v) => set({ layout: v })} options={[
          { value: 'board', label: t('বোর্ড (SSC/HSC)', 'Board (SSC/HSC)') },
          { value: 'school', label: t('স্কুল পরীক্ষা', 'School exam') },
        ]} />
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t('সংখ্যা', 'Numerals')}</p>
        <Segmented size="sm" label={t('সংখ্যা', 'Numerals')} value={s.numerals} onChange={(v) => set({ numerals: v })} options={[{ value: 'bn', label: '১, ২, ৩' }, { value: 'en', label: '1, 2, 3' }]} />
      </div>
      <div className="space-y-1.5">
        <p className="flex items-center gap-1 text-sm font-medium"><Sigma className="size-4" />{t('গণিতের মিশ্র ফরমেট', 'Mixed math format')}</p>
        <Select value={s.mixed === null ? 'auto' : s.mixed ? 'on' : 'off'} onChange={(e) => set({ mixed: e.target.value === 'auto' ? null : e.target.value === 'on' })}>
          <option value="auto">{t('বিষয় অনুযায়ী (স্বয়ংক্রিয়)', 'By subject (auto)')}</option>
          <option value="on">{t('চালু — সমীকরণে ইংরেজি সংখ্যা', 'On — English digits in equations')}</option>
          <option value="off">{t('বন্ধ — সব বাংলা', 'Off — all Bangla')}</option>
        </Select>
        <p className="text-xs text-slate-500">{t('গণিত, পদার্থ, রসায়ন, ICT ইত্যাদিতে বোর্ডের মতো x² + 5x = 6 লেখা হবে; প্রশ্ন নম্বর বাংলায় থাকবে।', 'In maths, physics, chemistry, ICT and so on, equations use English digits like the board; question numbers stay Bangla.')}</p>
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t('বহুনির্বাচনি কলাম', 'MCQ columns')}</p>
        <Segmented size="sm" label={t('বহুনির্বাচনি কলাম', 'MCQ columns')} value={String(s.mcqColumns) as '1' | '2'} onChange={(v) => set({ mcqColumns: Number(v) as 1 | 2 })} options={[{ value: '1', label: t('এক কলাম', 'One') }, { value: '2', label: t('দুই কলাম', 'Two') }]} />
      </div>
      {hasMcq && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('OMR উত্তরপত্রের রঙ', 'OMR sheet ink')}</p>
          <Segmented size="sm" label={t('OMR উত্তরপত্রের রঙ', 'OMR sheet ink')} value={s.omrColor ?? 'red'} onChange={(v) => set({ omrColor: v })} options={[{ value: 'red', label: t('বোর্ডের মতো লাল', 'Red like the board') }, { value: 'black', label: t('কালো (ফটোকপির জন্য)', 'Black (for photocopies)') }]} />
        </div>
      )}
      <Switch checked={s.groupByType} onChange={(v) => set({ groupByType: v })} label={t('ধরন অনুযায়ী ভাগ', 'Group by type')} description={t('বহুনির্বাচনি, সৃজনশীল… আলাদা অংশে', 'MCQ, CQ… in separate parts')} />
      <AnswerAnyFields />
      <Switch checked={s.showMarks} onChange={(v) => set({ showMarks: v })} label={t('নম্বর দেখান', 'Show marks')} />
      <Switch checked={s.includeAnswerKey} onChange={(v) => set({ includeAnswerKey: v })} label={t('উত্তরমালা যোগ করুন', 'Add answer key')} description={t('আলাদা পাতায়', 'On a separate page')} />
      {Object.keys(styles).length > 0 && <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setConfirm(true)}>{t('সব অংশের আলাদা ফন্ট মুছুন', 'Clear all part fonts')}</Button>}
      <Confirm open={confirm} onClose={() => setConfirm(false)} onConfirm={() => usePaper.getState().set({ styles: {} })} title={t('আলাদা ফরমেট মুছবেন?', 'Clear part formats?')}
        text={t('যেসব অংশে আলাদা ফন্ট/সাইজ দেওয়া হয়েছে সেগুলো পুরো প্রশ্নপত্রের ফন্টে ফিরে যাবে।', 'Parts with their own font or size go back to the paper font.')} confirmLabel={t('মুছুন', 'Clear')} cancelLabel={t('বাতিল', 'Cancel')} />
      <p className="text-xs text-slate-500">{t('SutonnyMJ বেছে নিলে লেখা নিজে থেকে বিজয়ে রূপান্তর হয়ে প্রিন্ট ও Word-এ সঠিক দেখাবে।', 'With SutonnyMJ, text is converted to Bijoy automatically so print and Word show it correctly.')}</p>
    </div>
  )
}

/** "Answer any N of M" for each part that has more than one question. */
function AnswerAnyFields() {
  const t = useT()
  const qs = usePaper((x) => x.questions)
  const s = usePaper((x) => x.settings)
  const set = usePaper((x) => x.setSettings)
  const secs = buildSections(qs, { ...s, answerAny: {} }).filter((x) => x.questions.length > 1)
  if (!secs.length) return null
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{t('কয়টির উত্তর দিতে হবে', 'How many to answer')}</p>
      {secs.map((sec) => (
        <label key={sec.key} className="flex items-center justify-between gap-2 text-sm">
          <span className="min-w-0 truncate">{sec.title || t('সব প্রশ্ন', 'All questions')} <span className="text-slate-500">({uiNum(sec.questions.length)}টি)</span></span>
          <Select className="!h-9 !w-auto" value={String(s.answerAny?.[sec.key] ?? 0)} onChange={(e) => set({ answerAny: { ...s.answerAny, [sec.key]: Number(e.target.value) } })}>
            <option value="0">{t('সবগুলো', 'All')}</option>
            {Array.from({ length: sec.questions.length - 1 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{t(`যেকোনো ${uiNum(k)}টি`, `Any ${k}`)}</option>)}
          </Select>
        </label>
      ))}
      <p className="text-xs text-slate-500">{t('পূর্ণমান নিজে থেকে ঠিক হবে, অংশের শিরোনামে "যেকোনো …টির উত্তর দাও" লেখা আসবে।', 'Full marks adjust by themselves; the part title says "answer any …".')}</p>
    </div>
  )
}

function QuestionsPanel() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const qs = usePaper((s) => s.questions)
  const set = usePaper((s) => s.set)
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= qs.length) return; const l = [...qs]; [l[i], l[j]] = [l[j], l[i]]; set({ questions: l }) }
  const [clearAsk, setClearAsk] = useState(false)
  const [auto, setAuto] = useState(false)
  const [sets, setSets] = useState(false)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" icon={<Wand2 className="size-4" />} onClick={() => setAuto(true)}>{t('ব্যাংক থেকে অটো', 'Auto from bank')}</Button>
        <Button size="sm" icon={<Shuffle className="size-4" />} disabled={!qs.some((q) => q.type === 'mcq')} onClick={() => setSets(true)}>{t('সেট ক/খ/গ/ঘ', 'Sets ক/খ/গ/ঘ')}</Button>
      </div>
      <AutoPaperModal open={auto} onClose={() => setAuto(false)} />
      <SetsModal open={sets} onClose={() => setSets(false)} />
      {qs.length > 0 && (
        <Button size="sm" variant="danger" className="w-full" icon={<Trash2 className="size-4" />} onClick={() => setClearAsk(true)}>{t(`সব প্রশ্ন মুছুন (${uiNum(qs.length)}টি)`, `Remove all questions (${qs.length})`)}</Button>
      )}
      <Confirm open={clearAsk} onClose={() => setClearAsk(false)} danger onConfirm={() => set({ questions: [], texts: {} })}
        title={t('সব প্রশ্ন মুছবেন?', 'Remove all questions?')}
        text={t('প্রশ্নপত্র থেকে সব প্রশ্ন সরে যাবে। প্রশ্ন ব্যাংকের প্রশ্ন আর প্রতিষ্ঠানের তথ্য থেকে যাবে।', 'All questions leave this paper. Questions in the bank and the institution details stay.')}
        confirmLabel={t('সব মুছুন', 'Remove all')} cancelLabel={t('বাতিল', 'Cancel')} />
      <div className="flex gap-2">
        <Button size="sm" className="flex-1" icon={<Library className="size-4" />} onClick={() => go('bank')}>{t('ব্যাংক থেকে', 'From bank')}</Button>
        <Select aria-label={t('নতুন প্রশ্ন', 'New question')} className="!h-8 flex-1 text-sm" value="" onChange={(e) => { if (e.target.value) set({ questions: [...qs, newQuestion(e.target.value as Question['type'])] }) }}>
          <option value="">{t('+ খালি প্রশ্ন', '+ Blank question')}</option>
          {(['mcq', 'cq', 'short', 'broad', 'fill', 'tf'] as const).map((ty) => <option key={ty} value={ty}>{typeLabel(ty, lang)}</option>)}
        </Select>
      </div>
      {qs.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t('কোনো প্রশ্ন নেই', 'No questions')}</p> : (
        <ol className="space-y-1">
          {qs.map((q, i) => (
            <li key={q.id} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-sm dark:border-slate-700">
              <span className="w-5 text-slate-400">{uiNum(i + 1)}</span>
              <Badge>{qLabel(q, lang)}</Badge>
              <span className="min-w-0 flex-1 truncate" title={q.stem}>{q.stem || '—'}</span>
              <IconButton label={t('উপরে', 'Up')} className="!size-6" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></IconButton>
              <IconButton label={t('নিচে', 'Down')} className="!size-6" disabled={i === qs.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></IconButton>
              <IconButton label={t('সরান', 'Remove')} className="!size-6 hover:!text-red-600" onClick={() => removeWithUndo(q.id, t)}><X className="size-3.5" /></IconButton>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-slate-500">{t('প্রশ্নের লেখা বদলাতে প্রশ্নপত্রে দুইবার ক্লিক করুন। এখানে বদলালে ব্যাংকের মূল প্রশ্ন বদলায় না।', 'Double-click on the paper to change a question. Changes here do not change the bank copy.')}</p>
    </div>
  )
}

function SavedPanel() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [list, setList] = useState<{ id: string; title: string; updated_at: number }[] | null>(null)
  const [del, setDel] = useState<string | null>(null)
  const [newConfirm, setNewConfirm] = useState(false)
  const [ren, setRen] = useState<{ id: string; title: string } | null>(null)
  // the open paper could not be kept (saved-paper limit): this action waits for the teacher's yes
  const [unsaved, setUnsaved] = useState<null | (() => void)>(null)
  const load = () => api<typeof list>('/papers').then(setList).catch(() => setList([]))
  useEffect(() => { load(); window.addEventListener('ql-paper-saved', load); return () => window.removeEventListener('ql-paper-saved', load) }, [])
  /** The current paper goes to the saved list before another one replaces it, so nothing is lost. */
  const keepCurrent = async () => {
    const cur = usePaper.getState()
    if (!cur.questions.length) return
    await api(`/papers/${cur.id}`, { method: 'PUT', body: snapshot(cur) })
    window.dispatchEvent(new Event('ql-paper-saved'))
  }
  /** Keeps the open paper, then does `next`; when the limit stops the save, asks before going on without it. */
  const keepThen = async (next: () => void | Promise<void>) => {
    try { await keepCurrent() } catch (e) {
      if (e instanceof ApiError && e.status === 402) return setUnsaved(() => () => void next())
      return toast(errorText(e, lang), 'error')
    }
    await next()
  }
  const open = (id: string) => {
    if (id === usePaper.getState().id) return toast(t('এই প্রশ্নপত্রটিই এখন খোলা আছে', 'This paper is already open'), 'info')
    return keepThen(() => load1(id))
  }
  const load1 = async (id: string) => {
    try {
      const d = await api<ReturnType<typeof snapshot>>(`/papers/${id}`)
      usePaper.getState().set({ id: d.id ?? id, title: d.title ?? '', header: { ...DEFAULT_HEADER, ...d.header }, settings: { ...DEFAULT_SETTINGS, ...d.settings }, questions: d.questions ?? [], texts: d.texts ?? {}, styles: d.styles ?? {} })
      toast(t('প্রশ্নপত্র খোলা হয়েছে — আগেরটি "সংরক্ষিত" তালিকায় রাখা আছে', 'Paper opened — the previous one is kept in the saved list'))
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const newPaper = () => keepThen(clearEditor)
  /** An empty paper; the institution details stay. Nothing is saved. */
  const clearEditor = () => {
    const h = usePaper.getState().header
    usePaper.getState().set({ id: newPaperId(), title: '', header: { ...DEFAULT_HEADER, institution: h.institution, address: h.address, logo: h.logo }, questions: [], texts: {}, styles: {} })
  }
  return (
    <div className="space-y-3">
      <Button size="sm" className="w-full" icon={<Plus className="size-4" />} onClick={() => setNewConfirm(true)}>{t('নতুন প্রশ্নপত্র', 'New paper')}</Button>
      {list === null ? null : list.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t('কোনো সংরক্ষিত প্রশ্নপত্র নেই', 'No saved papers')}</p> : (
        <ul className="space-y-1">
          {list.map((x) => (
            <li key={x.id} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm dark:border-slate-700">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{x.title}</span><span className="text-xs text-slate-500">{fmtDate(x.updated_at, lang)}</span></span>
              <IconButton label={t('খুলুন', 'Open')} onClick={() => open(x.id)}><FolderOpen className="size-4" /></IconButton>
              <IconButton label={t('নাম বদলান', 'Rename')} onClick={() => setRen({ id: x.id, title: x.title })}><Pencil className="size-4" /></IconButton>
              <IconButton label={t('কপি করে নতুন', 'Copy as new')} onClick={() => copyPaper(x.id).then(() => toast(t('কপি তৈরি হয়েছে — তালিকায় "(কপি)" নামে আছে', 'Copy made — it is in the list as "(copy)"'))).catch((e) => toast(errorText(e, lang), 'error'))}><Copy className="size-4" /></IconButton>
              <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => setDel(x.id)}><Trash2 className="size-4" /></IconButton>
            </li>
          ))}
        </ul>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} danger onConfirm={async () => {
        try {
          await api(`/papers/${del}`, { method: 'DELETE' })
          // the open paper was deleted: clear the editor without saving it again (that would bring it back)
          if (del === usePaper.getState().id) clearEditor()
          toast(t('প্রশ্নপত্র মুছে ফেলা হয়েছে', 'Paper deleted'))
        } catch (e) { toast(errorText(e, lang), 'error') }
        load()
      }}
        title={t('প্রশ্নপত্র মুছবেন?', 'Delete paper?')} text={t('সংরক্ষিত প্রশ্নপত্রটি স্থায়ীভাবে মুছে যাবে, ফেরত আনা যাবে না। এটি খোলা থাকলে সম্পাদকও খালি হবে।', 'The saved paper is deleted permanently and cannot be restored. If it is open, the editor is cleared too.')} confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')} />
      <Confirm open={!!unsaved} onClose={() => setUnsaved(null)} danger onConfirm={() => { const f = unsaved; setUnsaved(null); f?.() }}
        title={t('বর্তমান প্রশ্নপত্রটি সংরক্ষণ হবে না', 'The open paper will not be saved')}
        text={t('আপনার প্ল্যানে আর প্রশ্নপত্র সংরক্ষণ করা যায় না। এগোলে খোলা প্রশ্নপত্রটি হারিয়ে যাবে। চাইলে আগে Word/PDF নামিয়ে রাখুন, অথবা পুরনো একটি মুছুন।', 'Your plan cannot save more papers. If you go on, the open paper is lost. Download it as Word/PDF first, or delete an old one.')}
        confirmLabel={t('না রেখেই এগোন', 'Go on without it')} cancelLabel={t('বাতিল', 'Cancel')} />
      <RenameModal id={ren?.id ?? null} title={ren?.title ?? ''} onClose={(ch) => { setRen(null); if (ch) load() }} />
      <Confirm open={newConfirm} onClose={() => setNewConfirm(false)} onConfirm={newPaper}
        title={t('নতুন প্রশ্নপত্র শুরু করবেন?', 'Start a new paper?')} text={t('বর্তমান প্রশ্নপত্রটি "সংরক্ষিত" তালিকায় রাখা হবে। প্রতিষ্ঠানের তথ্য নতুনটিতেও থাকবে।', 'The current paper is kept in the saved list. Institution details carry over.')} confirmLabel={t('নতুন শুরু', 'Start new')} cancelLabel={t('বাতিল', 'Cancel')} />
    </div>
  )
}

// ---------- plain text export ----------
export function paperToText(p: PaperState, answersOnly = false): string {
  const h = p.header, s = paperSettings(p.settings, h)
  const sections = buildSections(p.questions, s)
  const total = paperTotal(sections)
  const out: string[] = []
  const line = (...x: string[]) => out.push(x.filter(Boolean).join(''))
  if (answersOnly) {
    line([h.institution, h.examName, h.subject, h.setCode && `${plabel(s, 'set')}${h.setCode}`].filter(Boolean).join(' — '))
    line(p.texts['l:answers'] ?? plabel(s, 'answers'))
    sections.forEach((sec) => sec.questions.forEach((q, i) => line(questionLabel(s, sec, i, q), ' ', answerText(q, s))))
    return plainText(out.join('\n'))
  }
  if (h.institution) line(h.institution)
  if (h.address) line(h.address)
  if (h.examName) line(h.examName)
  if (h.className || h.subject) line(h.className && `${p.texts['l:class'] ?? plabel(s, 'class')}${h.className}   `, h.subject && `${p.texts['l:subject'] ?? plabel(s, 'subject')}${h.subject}`)
  line(h.time && `${p.texts['l:time'] ?? plabel(s, 'time')}${h.time}    `, `${p.texts['l:full'] ?? plabel(s, 'full')}${h.fullMarks || numerals(total, s.numerals)}`)
  if (h.instructions) line(h.instructions)
  out.push('')
  sections.forEach((sec, si) => {
    if (sec.title && (sections.length > 1 || s.layout === 'school' || sec.anyOf)) line(sectionLabel(s, si), p.texts[`sec:${sec.key}`] ?? sec.title, s.showMarks && sec.marksLine ? `  (${sec.marksLine})` : '')
    sec.questions.forEach((q, i) => {
      const mixed = isMixed(q, s, h)
      const fmt = (x: string) => boardText(x, mixed)
      line(questionLabel(s, sec, i, q), ' ', fmt(q.stem))
      if (q.type === 'mcq') line('   ', q.items.map((it, k) => `${letters(s)[k]}. ${fmt(it.text)}`).join('   '))
      if (q.type === 'cq') q.items.forEach((it, k) => line('   ', `${letters(s)[k]}. ${fmt(it.text)}`, s.showMarks && it.marks != null ? `  ${numerals(it.marks, s.numerals)}` : ''))
    })
    out.push('')
  })
  if (s.includeAnswerKey) {
    line(p.texts['l:answers'] ?? plabel(s, 'answers'))
    sections.forEach((sec) => sec.questions.forEach((q, i) => line(questionLabel(s, sec, i, q), ' ', answerText(q, s))))
  }
  return plainText(out.join('\n'))
}
