// Slides, assignments and notes from just a topic, Canva-style: a few questions first, then the AI
// writes it in varied layouts. Slides take the institution, topic and a free description, and the AI
// also picks an entrance animation per slide. Everything can be edited and coloured on screen; slides
// download as PowerPoint (with or without animations) or PDF, the others as Word or print-PDF.
// Slides also get pictures: the AI names a search for each slide that needs one, the first free
// picture from Wikimedia Commons is put in, and the teacher can change, remove or upload their own.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { Presentation, Wand2, Square, Download, Printer, Trash2, Check, Play, ImageIcon, Upload, X, Search } from 'lucide-react'
import { SLIDE_ANIMS, type AiDoc, type DocSection, type DocRequest, type SlideAnim, type SlideImage } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth } from '../store/auth.ts'
import { Button, Card, Empty, Field, Input, Modal, Segmented, Select, Spinner, Textarea, toast, cx } from '../components/ui.tsx'
import { RichTools } from '../components/RichTools.tsx'
import { runAi, useProviders } from '../lib/ai.ts'
import { api, errorText } from '../lib/api.ts'
import { AiProgressCard, useAiProgress } from '../components/AiProgress.tsx'
import { download, uid } from '../lib/util.ts'
import { THEMES, themeOf, titleColors, slideFrame, titleFrame, imageBox, statParts, statJoin, bodyPt, stepCards, statGrid, cq, pt, SLIDE_W, SLIDE_H, type Box, type DocTheme } from '../lib/docThemes.ts'
import { autoImages, fromHit, fromUpload, imageData, imgSrc, searchImages, type ImageHit } from '../lib/slideImages.ts'
import { toEditHtml, fromEditDom, plainText } from '../lib/rich.ts'

export type DocKind = 'slides' | 'assignment' | 'notes'
type Kind = DocKind
type Extras = NonNullable<DocRequest['extras']>
interface DocState {
  noteStyle: 'class' | 'student'
  className: string; subject: string; topic: string; notes: string
  /** slides: the institution the talk is for (starts as the one in the profile) */
  slideInst: string; slideTopic: string; slideNotes: string
  slides: number; pages: number
  language: 'bn' | 'en'; depth: 'short' | 'detailed'
  extras: Extras; thanks: boolean
  theme: string
  cover: { studentName: string; roll: string; section: string; date: string }
  /** one finished document per kind, so each menu keeps its own work */
  docs: Partial<Record<Kind, AiDoc>>
  set: (p: Partial<DocState>) => void
}
// Pictures can make the saved work big: when the browser's storage is full the work stays on screen, with a warning.
let fullWarned = false
const safeStorage = createJSONStorage(() => ({
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => {
    try { localStorage.setItem(k, v); fullWarned = false } catch {
      if (!fullWarned) { fullWarned = true; toast(useUi.getState().lang === 'en' ? 'Browser storage is full: this work with its pictures was not saved. Download it before closing the page.' : 'ব্রাউজারে জায়গা নেই — ছবিসহ এই কাজটি সংরক্ষণ হয়নি। পাতা বন্ধের আগে নামিয়ে নিন।', 'error') }
    }
  },
  removeItem: (k: string) => localStorage.removeItem(k),
}))
const useDoc = create<DocState>()(persist((set) => ({
  noteStyle: 'class', className: '', subject: '', topic: '', notes: '', slideInst: '', slideTopic: '', slideNotes: '', slides: 10, pages: 3,
  language: 'bn', depth: 'short', extras: { examples: true, assessment: true, homework: true, table: true, references: false }, thanks: true,
  theme: 'classic', cover: { studentName: '', roll: '', section: '', date: '' },
  docs: {},
  set: (p) => set(p),
}), {
  name: 'questionlens-doc', version: 1, storage: safeStorage,
  // before v1 one document was kept for slides and assignments together
  migrate: (old) => { const o = old as { doc?: AiDoc | null; docKind?: Kind } & Partial<DocState>; return { ...o, docs: o.doc ? { [o.docKind ?? 'slides']: o.doc } : {} } as DocState },
}))

const safeName = (s: string) => plainText(s).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'file'

export function DocCreate({ kind }: { kind: Kind }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const s = useDoc()
  const user = useAuth((x) => x.user)!
  const tax = useAuth((x) => x.taxonomy)
  const providers = useProviders()
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState('')
  const [institution, setInstitution] = useState('')
  const [prog, pc] = useAiProgress()
  const abort = useRef<AbortController | null>(null)
  const pics = useRef<AbortController | null>(null)
  const [finding, setFinding] = useState(false)
  useEffect(() => { api<{ institution?: string }>('/profile').then((p) => setInstitution(p?.institution ?? ''), () => {}) }, [])
  const th = themeOf(s.theme)
  const slides = kind === 'slides', notes = kind === 'notes'
  const info = slides
    ? { className: '', subject: '', teacher: user.name, institution: s.slideInst || institution, thanks: s.thanks, lang: s.language }
    : { className: s.className, subject: s.subject, teacher: user.name, institution, ...s.cover, thanks: s.thanks }
  const topic = slides ? s.slideTopic : s.topic
  const ex = (k: keyof Extras, v: boolean) => s.set({ extras: { ...s.extras, [k]: v } })
  const doc = s.docs[kind] ?? null
  const setDoc = (d: AiDoc | null) => s.set({ docs: { ...useDoc.getState().docs, [kind]: d ?? undefined } })
  const what = slides ? t('স্লাইড', 'slides') : notes ? t('নোট', 'notes') : t('অ্যাসাইনমেন্ট', 'assignment')

  const run = async () => {
    if (!topic.trim()) return toast(t(slides ? 'বিষয় / টপিক লিখুন' : 'টপিক লিখুন', 'Write the topic'), 'error')
    setBusy(true)
    pics.current?.abort()
    abort.current = new AbortController()
    pc.start([{ id: 'ai', label: t(`AI ${what} লিখছে`, `The AI is writing the ${what}`) }])
    let ok = false
    try {
      const req: DocRequest = slides
        ? { kind, className: '', subject: '', topic: topic.trim(), notes: s.slideNotes, count: s.slides, language: s.language, institution: s.slideInst || institution }
        : { kind, noteStyle: s.noteStyle, className: s.className, subject: s.subject, topic: topic.trim(), notes: s.notes, count: s.pages, language: s.language, depth: s.depth, extras: s.extras }
      const { result } = await runAi({ task: kind, doc: req, job: uid() }, abort.current.signal, pc.onAi)
      const d = result as unknown as AiDoc
      if (!d?.sections?.length) throw new Error(t('AI থেকে কিছু আসেনি — আবার চেষ্টা করুন', 'Nothing came back — try again'))
      const sections: DocSection[] = d.sections.map((x) => ({
        heading: x.heading ?? '', layout: x.layout ?? 'bullets', points: x.points ?? [], points2: x.points2 ?? [],
        label1: x.label1 ?? '', label2: x.label2 ?? '', table: (x.table ?? []).filter((r) => Array.isArray(r) && r.length), text: x.text ?? '', notes: x.notes ?? '',
        ...(slides ? { anim: SLIDE_ANIMS.includes(x.anim as SlideAnim) ? x.anim : 'fade', stagger: !!x.stagger, image_query: String(x.image_query ?? '').slice(0, 120), image: null } : {}),
      }))
      const made: AiDoc = { title: d.title || topic, subtitle: d.subtitle ?? '', other_text: '', sections, ...(slides ? { image_query: String(d.image_query ?? '').slice(0, 120), image: null } : {}) }
      setDoc(made)
      ok = true
      if (slides) findPictures(made)
      toast(slides ? t(`${uiNum(sections.length)}টি স্লাইড তৈরি — দরকারে বদলে নামিয়ে নিন`, `${sections.length} slides ready — edit and download`) : notes ? t('নোট তৈরি', 'Notes ready') : t('অ্যাসাইনমেন্ট তৈরি', 'Assignment ready'))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { const m = errorText(e, lang); toast(m, 'error'); pc.log(m, 'warn') }
    } finally {
      setBusy(false)
      if (ok) setTimeout(pc.end, 1200)
      else if (abort.current?.signal.aborted) pc.end()
    }
  }

  // the first free picture for each slide that asked for one, a few at a time, after the text is shown
  const findPictures = (made: AiDoc) => {
    const c = new AbortController()
    pics.current = c
    setFinding(true)
    autoImages(made, (i, img) => putImage(i, img), c.signal)
      .then((n) => { if (!c.signal.aborted && n) toast(t(`${uiNum(n)}টি ছবি যোগ হয়েছে — বদলাতে বা সরাতে স্লাইডের উপরের বোতাম দেখুন`, `${n} pictures added — change or remove them above each slide`)) })
      .finally(() => { if (pics.current === c) setFinding(false) })
  }
  /** i = -1 is the title slide */
  const putImage = (i: number, img: SlideImage | null) => {
    const cur = useDoc.getState().docs.slides
    if (!cur) return
    useDoc.getState().set({ docs: { ...useDoc.getState().docs, slides: i < 0 ? { ...cur, image: img } : { ...cur, sections: cur.sections.map((x, k) => (k === i ? { ...x, image: img } : x)) } } })
  }

  const save = async (fmt: 'pptx' | 'pptx-still' | 'docx') => {
    if (!doc) return
    setSaving(fmt)
    try {
      const m = await import('../lib/docExport.ts')
      const blob = fmt === 'docx' ? await m.assignmentDocx(doc, info, th, notes ? s.noteStyle : undefined) : await m.slidesPptx(doc, info, th, fmt === 'pptx', s.language, imageData)
      download(`${safeName(doc.title)}.${fmt === 'docx' ? 'docx' : 'pptx'}`, blob)
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setSaving('') }
  }
  const editSection = (i: number, p: Partial<DocSection>) => doc && setDoc({ ...doc, sections: doc.sections.map((x, k) => (k === i ? { ...x, ...p } : x)) })

  return (
    <div className="grid gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
      <Card className="no-print lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
        <div className="space-y-4 p-4">
          {notes && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t('কেমন নোট', 'Kind of notes')}</p>
              <div role="radiogroup" aria-label={t('কেমন নোট', 'Kind of notes')} className="grid grid-cols-2 gap-2">
                {([['class', t('ক্লাস নোট', 'Class notes'), t('আপনি ক্লাসে পড়াবেন: শিখনফল, বোর্ডে লেখা, ক্লাসের প্রশ্ন', 'For you to teach: outcomes, board work, class questions')],
                   ['student', t('ছাত্রদের নোট', 'Student notes'), t('ছাত্ররা পড়বে: সারকথা, সংজ্ঞা, সাধারণ ভুল, অনুশীলনী', 'For students: summary, terms, common mistakes, practice')]] as const).map(([v, name, hint]) => (
                  <button key={v} type="button" role="radio" aria-checked={s.noteStyle === v} onClick={() => s.set({ noteStyle: v })}
                    className={cx('rounded-xl border p-3 text-left transition-colors', s.noteStyle === v ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-500/10' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700')}>
                    <div className="text-sm font-semibold">{name}</div><div className="mt-0.5 text-xs text-slate-500">{hint}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
          {slides ? (
            <div className="space-y-3">
              <Field label={t('প্রতিষ্ঠানের নাম', 'Institution')}>{(id) => <Input id={id} value={s.slideInst || institution} onChange={(e) => s.set({ slideInst: e.target.value })} placeholder={t('যেমন: ঢাকা বিশ্ববিদ্যালয়', 'e.g. University of Dhaka')} />}</Field>
              <Field label={t('বিষয় / টপিক', 'Subject / topic')}>{(id) => <Input id={id} value={s.slideTopic} onChange={(e) => s.set({ slideTopic: e.target.value })} placeholder={t('যেমন: মাইক্রোইকোনমিক্স — চাহিদার স্থিতিস্থাপকতা', 'e.g. Microeconomics — price elasticity of demand')} autoFocus />}</Field>
              <Field label={t('বিস্তারিত ব্যাখ্যা', 'Describe what you need')}>{(id) => <Textarea id={id} rows={7} value={s.slideNotes} onChange={(e) => s.set({ slideNotes: e.target.value })}
                placeholder={t('কাদের জন্য, কী কী অংশ থাকবে, কতটা গভীরে যাবে, কোন উদাহরণ চান — যত খুলে বলবেন, স্লাইড তত কাজের হবে। যেমন: অনার্স ২য় বর্ষের ক্লাস, ৪০ মিনিট; সূত্র, গ্রাফের ব্যাখ্যা আর বাংলাদেশের বাজার থেকে উদাহরণ।', 'Who it is for, which parts, how deep, which examples. The more you say, the more useful the slides. e.g. 2nd-year honours class, 40 minutes; formulas, reading the graph, examples from the local market.')} />}</Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('স্লাইড সংখ্যা', 'Number of slides')}>{(id) => <Input id={id} type="number" min={4} max={25} value={s.slides} onChange={(e) => s.set({ slides: Math.max(4, Math.min(25, Number(e.target.value) || 10)) })} />}</Field>
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">{t('ভাষা', 'Language')}</p>
                  <Segmented size="sm" label={t('ভাষা', 'Language')} value={s.language} onChange={(language) => s.set({ language })} options={[{ value: 'bn', label: 'বাংলা' }, { value: 'en', label: 'English' }]} />
                </div>
              </div>
              <ThemePicker value={s.theme} onChange={(theme) => s.set({ theme })} />
              <Chip on={s.thanks} onClick={(v) => s.set({ thanks: v })}>{t('শেষে "ধন্যবাদ" স্লাইড', '"Thank you" slide')}</Chip>
            </div>
          ) : <>
          <Field label={t('টপিক', 'Topic')}>{(id) => <Input id={id} value={s.topic} onChange={(e) => s.set({ topic: e.target.value })} placeholder={t('যেমন: সালোকসংশ্লেষণ', 'e.g. Photosynthesis')} autoFocus />}</Field>

          <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <p className="text-sm font-semibold">{t('বানানোর আগে জানান — কেমন হবে?', 'Before we start — how should it be?')}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('কার জন্য (শ্রেণি)', 'For which class')}>{(id) => (
                <Select id={id} value={s.className} onChange={(e) => s.set({ className: e.target.value })}>
                  <option value="">—</option>{tax.filter((x) => x.kind === 'class').map((c) => <option key={c.id}>{c.name}</option>)}
                </Select>)}</Field>
              <Field label={t('বিষয়', 'Subject')}>{(id) => (
                <Select id={id} value={s.subject} onChange={(e) => s.set({ subject: e.target.value })}>
                  <option value="">—</option>{tax.filter((x) => x.kind === 'subject').map((c) => <option key={c.id}>{c.name}</option>)}
                </Select>)}</Field>
            </div>
            {slides
              ? <Field label={t('কয়টি স্লাইড (শিরোনাম ছাড়া)', 'How many slides (besides the title)')}>{(id) => <Input id={id} type="number" min={4} max={25} value={s.slides} onChange={(e) => s.set({ slides: Math.max(4, Math.min(25, Number(e.target.value) || 10)) })} />}</Field>
              : <Field label={t('প্রায় কত পৃষ্ঠা', 'About how many pages')}>{(id) => <Input id={id} type="number" min={1} max={10} value={s.pages} onChange={(e) => s.set({ pages: Math.max(1, Math.min(10, Number(e.target.value) || 3)) })} />}</Field>}
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t('ভাষা', 'Language')}</p>
              <Segmented size="sm" label={t('ভাষা', 'Language')} value={s.language} onChange={(language) => s.set({ language })} options={[{ value: 'bn', label: 'বাংলা' }, { value: 'en', label: 'English' }]} />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t('লেখা কেমন হবে', 'Detail')}</p>
              <Segmented size="sm" label={t('লেখা কেমন হবে', 'Detail')} value={s.depth} onChange={(depth) => s.set({ depth })} options={[{ value: 'short', label: t('সংক্ষেপে মূল কথা', 'Short, key points') }, { value: 'detailed', label: t('বিস্তারিত ব্যাখ্যা', 'Detailed') }]} />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t('কী কী থাকবে', 'Include')}</p>
              <div className="flex flex-wrap gap-1.5">
                <Chip on={!!s.extras.examples} onClick={(v) => ex('examples', v)}>{t('বাস্তব উদাহরণ', 'Real-life examples')}</Chip>
                <Chip on={!!s.extras.assessment} onClick={(v) => ex('assessment', v)}>{slides ? t('মূল্যায়ন প্রশ্ন', 'Check questions') : notes ? (s.noteStyle === 'student' ? t('অনুশীলনী প্রশ্ন', 'Practice questions') : t('ক্লাসের প্রশ্ন', 'Class questions')) : t('মূল্যায়ন রুব্রিক', 'Marking rubric')}</Chip>
                {(slides || (notes && s.noteStyle === 'class')) && <Chip on={!!s.extras.homework} onClick={(v) => ex('homework', v)}>{t('বাড়ির কাজ', 'Homework')}</Chip>}
                {!slides && <Chip on={!!s.extras.table} onClick={(v) => ex('table', v)}>{t('সারণি / টেবিল', 'A table')}</Chip>}
                <Chip on={!!s.extras.references} onClick={(v) => ex('references', v)}>{t('তথ্যসূত্র', 'References')}</Chip>
                {slides && <Chip on={s.thanks} onClick={(v) => s.set({ thanks: v })}>{t('শেষে "ধন্যবাদ" স্লাইড', '"Thank you" slide')}</Chip>}
              </div>
            </div>
            <ThemePicker value={s.theme} onChange={(theme) => s.set({ theme })} />
            {kind === 'assignment' && (
              <div className="space-y-2">
                <p className="text-sm font-medium">{t('কভার পেজ (খালি রাখলে লেখার জায়গা থাকবে)', 'Cover page (leave empty for a blank line)')}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input aria-label={t('শিক্ষার্থীর নাম', 'Student name')} placeholder={t('শিক্ষার্থীর নাম', 'Student name')} value={s.cover.studentName} onChange={(e) => s.set({ cover: { ...s.cover, studentName: e.target.value } })} />
                  <Input aria-label={t('রোল', 'Roll')} placeholder={t('রোল', 'Roll')} value={s.cover.roll} onChange={(e) => s.set({ cover: { ...s.cover, roll: e.target.value } })} />
                  <Input aria-label={t('শাখা', 'Section')} placeholder={t('শাখা', 'Section')} value={s.cover.section} onChange={(e) => s.set({ cover: { ...s.cover, section: e.target.value } })} />
                  <Input aria-label={t('জমার তারিখ', 'Due date')} placeholder={t('জমার তারিখ', 'Due date')} value={s.cover.date} onChange={(e) => s.set({ cover: { ...s.cover, date: e.target.value } })} />
                </div>
              </div>
            )}
          </div>

          <Field label={t('আরো কিছু বলার থাকলে', 'Anything else')}>{(id) => <Textarea id={id} value={s.notes} onChange={(e) => s.set({ notes: e.target.value })}
            placeholder={notes ? t('যেমন: পরীক্ষায় বারবার আসা অংশে জোর দাও', 'e.g. Stress the parts that come up in exams') : t('যেমন: উপসংহারে পরিবেশ রক্ষার কথা লেখো', 'e.g. End with protecting the environment')} />}</Field>
          </>}
          {!providers.length && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t('AI এখনো চালু করা হয়নি।', 'AI is not available yet.')}</p>}
          {busy
            ? <Button variant="danger" className="w-full" icon={<Square className="size-4" />} onClick={() => abort.current?.abort()}>{t('থামান', 'Stop')}</Button>
            : <Button variant="primary" className="w-full" icon={<Wand2 className="size-4" />} disabled={!providers.length} onClick={run}>{slides ? t('স্লাইড তৈরি করুন', 'Create slides') : notes ? t('নোট তৈরি করুন', 'Create notes') : t('অ্যাসাইনমেন্ট তৈরি করুন', 'Create assignment')}</Button>}
        </div>
      </Card>

      <div className="min-w-0 space-y-4">
        {prog && <div className="no-print"><AiProgressCard p={prog} onClose={busy ? undefined : pc.end} /></div>}
        {!doc ? (!prog && <Card><Empty icon={<Presentation className="size-5" />} title={t('শুধু টপিক বলুন', 'Just give a topic')} text={t('বাঁ পাশের কয়েকটা প্রশ্নের উত্তর দিন — AI বিভিন্ন লেআউটে (সংজ্ঞা, ধাপ, তুলনা, টেবিল) সাজানো ' + what + ' বানাবে। পরে লেখা ও রঙ বদলে ' + (slides ? 'PowerPoint' : 'Word/PDF') + ' নামাবেন।', 'Answer a few questions on the left — the AI lays it out in varied designs (definition, steps, comparison, table). Then edit, colour and download.')} /></Card>) : (
          <>
            <div className="no-print flex flex-wrap items-center gap-2">
              {slides
                ? <>
                  <Button variant="primary" icon={<Download className="size-4" />} loading={saving === 'pptx'} onClick={() => save('pptx')}>{t('PowerPoint (অ্যানিমেশনসহ)', 'PowerPoint (animated)')}</Button>
                  <Button icon={<Download className="size-4" />} loading={saving === 'pptx-still'} onClick={() => save('pptx-still')}>{t('PowerPoint (অ্যানিমেশন ছাড়া)', 'PowerPoint (no animation)')}</Button>
                  <Button icon={<Printer className="size-4" />} onClick={() => window.print()} title={t('প্রিন্ট উইন্ডোতে "Save as PDF" বাছুন', 'Choose "Save as PDF" in the print window')}>PDF</Button>
                </>
                : <>
                  <Button variant="primary" icon={<Download className="size-4" />} loading={saving === 'docx'} onClick={() => save('docx')}>{t('Word নামান', 'Download Word')}</Button>
                  <Button icon={<Printer className="size-4" />} onClick={() => window.print()}>{t('প্রিন্ট / PDF', 'Print / PDF')}</Button>
                </>}
              {slides && finding && <span className="flex items-center gap-1.5 text-sm text-slate-500"><Spinner className="size-4" />{t('ছবি খুঁজছে…', 'Finding pictures…')}</span>}
              <Button variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" />} onClick={() => { pics.current?.abort(); setDoc(null) }}>{t('মুছুন', 'Clear')}</Button>
            </div>
            <div className="no-print sticky top-14 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-2 text-sm shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
              <RichTools />
              <span className="text-slate-500">{t('লেখায় ক্লিক করে বদলান; শব্দ সিলেক্ট করে রঙ দিন। থিম বদলাতে বাঁ পাশ থেকে বাছুন।', 'Click a text to edit; select words to colour them. Change the theme on the left.')}</span>
            </div>
            {slides
              ? <SlidesView d={doc} th={th} info={info} edit={editSection} setDoc={setDoc} putImage={putImage} />
              : <AssignmentView d={doc} th={th} info={info} edit={editSection} setDoc={setDoc} note={notes ? s.noteStyle : undefined} />}
          </>
        )}
      </div>
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => onClick(!on)}
      className={cx('flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm', on ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100' : 'border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-300')}>
      {on && <Check className="size-3.5" />}{children}
    </button>
  )
}

function ThemePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{t('ডিজাইন / থিম', 'Design / theme')}</p>
      <div className="grid grid-cols-4 gap-2">
        {THEMES.map((th) => (
          <button key={th.id} type="button" onClick={() => onChange(th.id)} aria-pressed={value === th.id} title={th.name[lang === 'bn' ? 0 : 1]}
            className={cx('overflow-hidden rounded-lg border-2 text-left', value === th.id ? 'border-brand-500 ring-2 ring-brand-200 dark:ring-brand-500/30' : 'border-transparent')}>
            <div className="relative aspect-video" style={{ background: th.bg }}>
              <div className="absolute inset-x-0 top-0 h-[14%]" style={{ background: th.accent }} />
              <div className="absolute left-[10%] top-[30%] h-[10%] w-[55%] rounded-sm" style={{ background: th.accent }} />
              <div className="absolute left-[10%] top-[52%] h-[7%] w-[70%] rounded-sm" style={{ background: th.soft }} />
              <div className="absolute left-[10%] top-[68%] h-[7%] w-[50%] rounded-sm" style={{ background: th.soft }} />
            </div>
            <p className="truncate px-1 py-0.5 text-[11px] text-slate-600 dark:text-slate-300">{th.name[lang === 'bn' ? 0 : 1]}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

type Info = { className: string; subject: string; teacher: string; institution: string; studentName?: string; roll?: string; section?: string; date?: string; thanks?: boolean; lang?: 'bn' | 'en' }
interface ViewProps { d: AiDoc; th: DocTheme; info: Info; edit: (i: number, p: Partial<DocSection>) => void; setDoc: (d: AiDoc) => void }

/** A box in slide inches, placed on the preview card (sizes follow the card width). */
const abs = (b: Box): CSSProperties => ({ position: 'absolute', left: cq(b.x), top: cq(b.y), width: cq(b.w), height: cq(b.h) })

/** Slides drawn like the PowerPoint file: 16:9 cards laid out in the same inches as the file. */
function SlidesView({ d, th, info, edit, setDoc, putImage }: ViewProps & { putImage: (i: number, img: SlideImage | null) => void }) {
  const t = useT()
  const bodies = useRef<(HTMLDivElement | null)[]>([])
  const pics = useRef<(HTMLDivElement | null)[]>([])
  const [picking, setPicking] = useState<number | null>(null)
  const sub = d.subtitle || [info.className, info.subject].filter(Boolean).join(' · ')
  const card = 'slide-card relative aspect-video w-full overflow-hidden rounded-xl shadow-md [container-type:inline-size]'
  const TC = titleColors(th), tf = titleFrame(!!d.image)
  const kicker = info.institution || [info.className, info.subject].filter(Boolean).join(' · ')
  const pickQuery = picking === null ? '' : picking < 0 ? d.image_query || plainText(d.title) : d.sections[picking]?.image_query || plainText(d.sections[picking]?.heading ?? '')
  return (
    <div className="slides-print print-area space-y-4">
      {/* PDF: the print window gets one 16:9 page per slide */}
      <style>{'@media print { @page { size: 13.333in 7.5in; margin: 0 } .slides-print { width: 13.333in !important } .slides-print > * { margin: 0 !important } .slides-print .slide-card { width: 13.333in; border-radius: 0; box-shadow: none; break-after: page; -webkit-print-color-adjust: exact; print-color-adjust: exact } }'}</style>
      <div className="space-y-1">
        <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="font-medium text-slate-400">{t('শিরোনাম স্লাইড', 'Title slide')}</span>
          <ImageTools has={!!d.image} t={t} onPick={() => setPicking(-1)} onUpload={(img) => putImage(-1, img)} onRemove={() => putImage(-1, null)} />
        </div>
        <div className={card} style={{ background: TC.bg, color: TC.ink }}>
          {d.image ? <SlidePicture img={d.image} panel={tf.image!} th={th} cover /> : <>
            <div className="absolute rounded-full" style={{ ...abs({ x: SLIDE_W - 4.2, y: -1.8, w: 6, h: 6 }), background: TC.ink, opacity: 0.1 }} />
            <div className="absolute rounded-full" style={{ ...abs({ x: -1.2, y: SLIDE_H - 2.2, w: 3.4, h: 3.4 }), background: TC.ink, opacity: 0.08 }} />
          </>}
          {kicker && <div className="flex items-end font-bold opacity-80" style={{ ...abs({ x: tf.text.x, y: 1.2, w: tf.text.w, h: 0.5 }), fontSize: pt(15) }}>{kicker}</div>}
          <div style={{ ...abs({ x: tf.text.x, y: 1.85, w: 1.1, h: 0.08 }), background: TC.rule }} />
          <div className="overflow-hidden" style={{ ...abs({ x: tf.text.x, y: 2.1, w: tf.text.w, h: 2.1 }), fontSize: pt(d.image ? 36 : 42) }}>
            <RichEditable className="block font-bold leading-tight" value={d.title} onChange={(v) => setDoc({ ...d, title: v })} />
          </div>
          <div className="overflow-hidden opacity-80" style={{ ...abs({ x: tf.text.x, y: 4.3, w: tf.text.w, h: 0.9 }), fontSize: pt(20) }}>
            <RichEditable className="block leading-snug" value={sub} onChange={(v) => setDoc({ ...d, subtitle: v })} />
          </div>
          <p className="whitespace-pre-line opacity-80" style={{ ...abs({ x: tf.text.x, y: 5.7, w: tf.text.w, h: 1 }), fontSize: pt(15) }}>{[info.teacher, info.date].filter(Boolean).join('\n')}</p>
        </div>
      </div>
      {d.sections.map((s, i) => {
        const img = s.image ?? null
        const fr = slideFrame(th, !!img)
        const pts = s.points ?? []
        return (
          <div key={i} className="space-y-1">
            <AnimBar s={s} n={i + 2} t={t} edit={(p) => edit(i, p)} onPlay={() => playAnim(bodies.current[i], s, pics.current[i])}>
              <ImageTools has={!!img} t={t} onPick={() => setPicking(i)} onUpload={(im) => putImage(i, im)} onRemove={() => putImage(i, null)} />
            </AnimBar>
            <div className={card} style={{ background: th.bg, color: th.ink }}>
              <Deco th={th} />
              <div className="absolute opacity-60" style={{ ...abs({ x: 0.6, y: 7.0, w: 7, h: 0.35 }), fontSize: pt(11) }}>{[info.institution, info.subject].filter(Boolean).join(' · ')}</div>
              <div className="absolute opacity-80" style={{ ...abs({ x: 12.3, y: 7.0, w: 0.6, h: 0.35 }), fontSize: pt(11) }}>{uiNum(i + 2)}</div>
              {img && <div ref={(el) => { pics.current[i] = el }}><SlidePicture img={img} panel={fr.image!} th={th} /></div>}
              <div className="flex items-end overflow-hidden" style={{ ...abs(fr.heading), fontSize: pt(28), color: th.accent }}>
                <RichEditable className="block font-bold leading-tight" value={s.heading} onChange={(v) => edit(i, { heading: v })} />
              </div>
              <div style={{ ...abs(fr.rule), background: th.accent }} />
              <div ref={(el) => { bodies.current[i] = el }} className="overflow-hidden" style={{ ...abs(fr.body), fontSize: pt(bodyPt(pts.length + (s.text ? 2 : 0), !!img)) }}>
                <SlideBody s={s} th={th} img={!!img} box={fr.body} edit={(p) => edit(i, p)} />
              </div>
            </div>
            {s.notes && <p className="no-print text-sm text-slate-500">{t('শিক্ষকের নোট: ', 'Notes: ')}<RichEditable value={s.notes} onChange={(v) => edit(i, { notes: v })} /></p>}
          </div>
        )
      })}
      {info.thanks && (
        <div className={card} style={{ background: TC.bg, color: TC.ink }}>
          <div style={{ ...abs({ x: SLIDE_W / 2 - 0.55, y: 2.35, w: 1.1, h: 0.08 }), background: TC.rule }} />
          <div className="absolute inset-x-0 text-center" style={{ top: cq(2.6) }}><p className="font-bold leading-tight" style={{ fontSize: pt(54) }}>{info.lang === 'en' ? 'Thank you' : 'ধন্যবাদ'}</p><p className="mt-[1cqw] opacity-85" style={{ fontSize: pt(18) }}>{[info.teacher, info.institution].filter(Boolean).join(' · ')}</p></div>
        </div>
      )}
      <ImagePicker open={picking !== null} query={pickQuery} onClose={() => setPicking(null)}
        onPick={(img) => { if (picking !== null) putImage(picking, img); setPicking(null) }} />
    </div>
  )
}

/** A picture in its panel: edge to edge, or (a wide one) whole on a card, with the credit line. */
function SlidePicture({ img, panel, th, cover }: { img: SlideImage; panel: Box; th: DocTheme; cover?: boolean }) {
  const fit = cover ? { mode: 'cover' as const, box: panel } : imageBox(panel, img)
  const small = `max(9px, ${pt(8)})`
  return <>
    {fit.mode === 'card' && <div style={{ ...abs(panel), background: th.soft }} />}
    {/* not lazy: the print window must have every picture */}
    <img src={imgSrc(img.src)} alt="" draggable={false} className="object-cover" style={abs(fit.box)} />
    {img.credit && (fit.mode === 'cover'
      ? <div className="truncate px-[0.8cqw] text-right text-white" style={{ ...abs({ x: panel.x, y: panel.y + panel.h - 0.34, w: panel.w, h: 0.34 }), lineHeight: cq(0.34), background: 'rgba(0,0,0,0.55)', fontSize: small }}>{img.credit}</div>
      : <div className="text-center opacity-70" style={{ ...abs({ x: panel.x + 0.3, y: fit.box.y + fit.box.h + 0.08, w: panel.w - 0.6, h: 0.4 }), color: th.ink, fontSize: small }}>{img.credit}</div>)}
  </>
}

/** Change, upload or remove a slide's picture. */
function ImageTools({ has, t, onPick, onUpload, onRemove }: { has: boolean; t: (bn: string, en: string) => string; onPick: () => void; onUpload: (img: SlideImage) => void; onRemove: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const lang = useUi((s) => s.lang)
  const btn = 'flex items-center gap-1 rounded-md px-1.5 py-1 font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  return (
    <span className="flex items-center gap-0.5">
      <button type="button" className={btn} onClick={onPick}><ImageIcon className="size-3.5" />{has ? t('ছবি বদলান', 'Change picture') : t('ছবি দিন', 'Add picture')}</button>
      <button type="button" className={btn} onClick={() => file.current?.click()}><Upload className="size-3.5" />{t('নিজের ছবি', 'Upload')}</button>
      {has && <button type="button" className={cx(btn, 'hover:text-red-600')} onClick={onRemove} aria-label={t('ছবি সরান', 'Remove picture')}><X className="size-3.5" />{t('সরান', 'Remove')}</button>}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try { onUpload(await fromUpload(f)) } catch { toast(lang === 'en' ? 'This picture could not be opened — try a JPG or PNG' : 'ছবিটি খোলা যায়নি — JPG বা PNG দিন', 'error') }
      }} />
    </span>
  )
}

/** Free pictures from Wikimedia Commons for one slide: up to 8 results, and a search box. */
function ImagePicker({ open, query, onClose, onPick }: { open: boolean; query: string; onClose: () => void; onPick: (img: SlideImage) => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<ImageHit[] | null>(null)
  const [loading, setLoading] = useState(false)
  const ctl = useRef<AbortController | null>(null)
  const search = async (text: string) => {
    if (!text.trim()) return
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setLoading(true)
    try { const r = await searchImages(text, c.signal); if (!c.signal.aborted) setHits(r) }
    catch (e) { if (!c.signal.aborted) { setHits([]); toast(errorText(e, lang), 'error') } }
    finally { if (ctl.current === c) setLoading(false) }
  }
  useEffect(() => {
    if (!open) { ctl.current?.abort(); return }
    setQ(query); setHits(null)
    if (query.trim()) void search(query)
  }, [open, query]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onClose={onClose} title={t('ছবি বাছুন', 'Choose a picture')} wide="xl">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(q) }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ইংরেজিতে লিখলে বেশি ছবি পাবেন, যেমন: Padma Bridge', 'e.g. Padma Bridge')} aria-label={t('ছবি খুঁজুন', 'Search pictures')} />
        <Button type="submit" variant="primary" icon={<Search className="size-4" />} loading={loading}>{t('খুঁজুন', 'Search')}</Button>
      </form>
      <p className="mt-2 text-xs text-slate-500">{t('Wikimedia Commons এর ফ্রি লাইসেন্সের ছবি; স্লাইডে ছবির নিচে কৃতজ্ঞতা লেখা থাকবে।', 'Freely licensed pictures from Wikimedia Commons; the credit is shown under the picture.')}</p>
      <div className="mt-3 min-h-40">
        {loading && !hits && <div className="grid h-40 place-items-center"><Spinner /></div>}
        {hits && !hits.length && !loading && <p className="grid h-40 place-items-center text-sm text-slate-500">{t('কোনো ছবি পাওয়া যায়নি — অন্য শব্দে (ইংরেজিতে) খুঁজুন', 'No pictures found — try other words')}</p>}
        {hits && hits.length > 0 && (
          <div className={cx('grid grid-cols-2 gap-3 sm:grid-cols-4', loading && 'opacity-50')}>
            {hits.map((h) => (
              <button key={h.url} type="button" onClick={() => onPick(fromHit(h))} title={h.title}
                className="group overflow-hidden rounded-xl border border-slate-200 text-left transition hover:border-brand-500 hover:ring-2 hover:ring-brand-200 dark:border-slate-700 dark:hover:ring-brand-500/30">
                <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800"><img src={imgSrc(h.preview || h.url)} alt={h.title} className="size-full object-cover" /></div>
                <div className="space-y-0.5 p-2">
                  <p className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">{h.title}</p>
                  <p className="truncate text-[11px] text-slate-500">{h.license} · {h.author}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

const ANIM_NAMES: Record<SlideAnim, [string, string]> = { none: ['অ্যানিমেশন নেই', 'No animation'], fade: ['ফেড', 'Fade'], fly: ['নিচ থেকে উড়ে আসা', 'Fly in'], zoom: ['জুম', 'Zoom'], wipe: ['ওয়াইপ', 'Wipe'] }

/** Above each slide: its number and layout, picture tools, the animation the AI chose (changeable) and a preview. */
function AnimBar({ s, n, t, edit, onPlay, children }: { s: DocSection; n: number; t: (bn: string, en: string) => string; edit: (p: Partial<DocSection>) => void; onPlay: () => void; children?: React.ReactNode }) {
  const anim = s.anim ?? 'none'
  return (
    <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
      <span className="font-medium text-slate-400">{t(`স্লাইড ${uiNum(n)}`, `Slide ${n}`)} · {layoutName(s.layout, t)}</span>
      {children}
      <label className="ml-auto flex items-center gap-1">
        <span className="sr-only">{t('অ্যানিমেশন', 'Animation')}</span>
        <select value={anim} onChange={(e) => edit({ anim: e.target.value as SlideAnim })} aria-label={t(`স্লাইড ${uiNum(n)} এর অ্যানিমেশন`, `Animation of slide ${n}`)}
          className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
          {SLIDE_ANIMS.map((a) => <option key={a} value={a}>{t(...ANIM_NAMES[a])}</option>)}
        </select>
      </label>
      <label className={cx('flex items-center gap-1', anim === 'none' && 'opacity-40')}>
        <input type="checkbox" disabled={anim === 'none'} checked={!!s.stagger} onChange={(e) => edit({ stagger: e.target.checked })} className="accent-brand-600" />
        {t('একটি একটি করে', 'One by one')}
      </label>
      <button type="button" disabled={anim === 'none'} onClick={onPlay} className="flex items-center gap-1 rounded-md px-1.5 py-1 font-medium text-brand-600 hover:bg-brand-50 disabled:opacity-40 dark:hover:bg-brand-500/10">
        <Play className="size-3.5" />{t('দেখুন', 'Preview')}
      </button>
    </div>
  )
}

/** Plays a slide's animation on screen, close to how PowerPoint shows it (clicks become short pauses). */
/** The picture comes in first, with the first part of the slide, as in the PowerPoint file. */
function playAnim(body: HTMLElement | null, s: DocSection, pic?: HTMLElement | null) {
  const anim = s.anim ?? 'none'
  if (!body || anim === 'none') return
  const steps = body.querySelectorAll<HTMLElement>('[data-step]')
  const items = s.stagger ? [...steps, ...body.querySelectorAll<HTMLElement>('li')].filter((el) => !el.closest('[data-step]') || el.hasAttribute('data-step')) : [body]
  const frames: Record<Exclude<SlideAnim, 'none'>, Keyframe[]> = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    fly: [{ opacity: 0, transform: 'translateY(40%)' }, { opacity: 1, transform: 'none' }],
    zoom: [{ opacity: 0, transform: 'scale(0.3)' }, { opacity: 1, transform: 'none' }],
    wipe: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
  }
  if (pic) pic.querySelectorAll<HTMLElement>(':scope > *').forEach((el) => el.animate(frames[anim === 'fly' ? 'fade' : anim], { duration: 500, easing: 'ease-out', fill: 'backwards' }))
  ;(items.length ? items : [body]).forEach((el, k) => el.animate(frames[anim], { duration: 500, delay: k * 650, easing: 'ease-out', fill: 'backwards' }))
}

function layoutName(l: DocSection['layout'], t: (bn: string, en: string) => string) {
  return ({ bullets: t('বুলেট', 'Bullets'), two_column: t('দুই কলাম', 'Two columns'), compare: t('তুলনা', 'Comparison'), steps: t('ধাপ', 'Steps'), table: t('টেবিল', 'Table'), highlight: t('সংজ্ঞা / মূলকথা', 'Key idea'), stats: t('সংখ্যা / পরিসংখ্যান', 'Key numbers') } as const)[l ?? 'bullets']
}

function Deco({ th }: { th: DocTheme }) {
  if (th.deco === 'band') return <><div className="absolute inset-x-0 top-0 h-[2.2%]" style={{ background: th.accent }} /><div className="absolute inset-x-0 bottom-0 h-[1.1%]" style={{ background: th.soft }} /></>
  if (th.deco === 'bar') return <div className="absolute inset-y-0 left-0 w-[1.7%]" style={{ background: th.accent }} />
  if (th.deco === 'circles') return <><div className="absolute -right-[4%] -top-[12%] size-[19.5cqw] rounded-full" style={{ background: th.soft }} /><div className="absolute right-[1%] top-[15%] size-[8cqw] rounded-full opacity-30" style={{ background: th.accent }} /></>
  if (th.deco === 'rule') return <div style={{ ...abs({ x: 0.6, y: 6.88, w: SLIDE_W - 1.2, h: 0.02 }), background: th.soft }} />
  if (th.deco === 'block') return <div style={{ ...abs({ x: 0, y: 0.45, w: 0.32, h: 0.9 }), background: th.accent }} />
  if (th.deco === 'glow') return <><div className="rounded-full" style={{ ...abs({ x: SLIDE_W - 3.6, y: -2.2, w: 5.5, h: 5.5 }), background: th.accent, opacity: 0.12 }} /><div className="rounded-full" style={{ ...abs({ x: -1.5, y: SLIDE_H - 2, w: 3.2, h: 3.2 }), background: th.accent, opacity: 0.08 }} /></>
  return <div className="absolute bottom-0 right-0 size-[16.5cqw]" style={{ background: th.soft, clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />
}

const listEdit = (list: string[], k: number, v: string) => list.map((y, j) => (j === k ? v : y)).filter((y) => plainText(y).trim())

function Bullets({ list, onChange, numbered, marker }: { list: string[]; onChange: (l: string[]) => void; numbered?: boolean; marker?: string }) {
  const L = numbered ? 'ol' : 'ul'
  return <L className={cx('space-y-[0.6cqw] pl-[1.2em] marker:text-[var(--mk)]', numbered ? 'list-decimal marker:font-bold' : 'list-disc')} style={marker ? { '--mk': marker } as CSSProperties : undefined}>{list.map((p, k) => <li key={k}><RichEditable value={p} onChange={(v) => onChange(listEdit(list, k, v))} /></li>)}</L>
}

/** box: the body area in slide inches, so card sizes match the PowerPoint file */
function SlideBody({ s, th, img, box, edit }: { s: DocSection; th: DocTheme; img: boolean; box: Box; edit: (p: Partial<DocSection>) => void }) {
  const pts = s.points ?? [], pts2 = s.points2 ?? []
  const lay = s.layout ?? 'bullets'
  if (lay === 'highlight') {
    const rest = s.text ? pts : pts.slice(1)
    return (
      <div className="flex h-full flex-col">
        <div data-step className="flex shrink-0 items-center overflow-hidden rounded-[0.9cqw] font-bold leading-snug" style={{ height: cq(2.3), padding: `0 ${cq(0.45)}`, background: th.accent, color: th.onAccent, fontSize: pt(img ? 24 : 28) }}>
          <RichEditable value={s.text || pts[0] || ''} onChange={(v) => edit(s.text ? { text: v } : { points: [v, ...pts.slice(1)] })} />
        </div>
        {rest.length > 0 && <div className="pl-[0.75cqw]" style={{ marginTop: cq(0.3) }}><Bullets list={rest} marker={th.accent} onChange={(l) => edit({ points: s.text ? l : [pts[0], ...l] })} /></div>}
      </div>
    )
  }
  if (lay === 'stats' && pts.length) {
    const items = pts.slice(0, 4).map(statParts)
    const { cols, rows } = statGrid(items.length, img), gap = 0.3
    const ch = Math.min(2.8, (box.h - gap * (rows - 1)) / rows)
    return (
      <div className="space-y-[1cqw]">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridAutoRows: cq(ch), gap: cq(gap) }}>
          {items.map((it, k) => (
            <div key={k} data-step className="flex flex-col overflow-hidden rounded-[0.75cqw]" style={{ background: th.soft, borderTop: `${cq(0.09)} solid ${th.accent}`, padding: `${cq(0.16)} ${cq(0.25)} 0` }}>
              <div className="flex shrink-0 items-end font-bold leading-none" style={{ height: `calc(${cq(ch * 0.45)})`, color: th.accent, fontSize: pt(items.length > 3 || img ? 34 : 40) }}>
                <RichEditable value={it.big} onChange={(v) => edit({ points: pts.map((x, j) => (j === k ? statJoin(v, it.label) : x)) })} />
              </div>
              <div className="min-h-0 flex-1 overflow-hidden leading-snug" style={{ marginTop: cq(0.05), fontSize: pt(15) }}>
                <RichEditable value={it.label} onChange={(v) => edit({ points: listEdit(pts, k, statJoin(it.big, v)) })} />
              </div>
            </div>
          ))}
        </div>
        {pts.length > 4 && <div style={{ fontSize: pt(16) }}><Bullets list={pts.slice(4)} marker={th.accent} onChange={(l) => edit({ points: [...pts.slice(0, 4), ...l] })} /></div>}
      </div>
    )
  }
  if (lay === 'steps' && stepCards(pts.length, img)) {
    return (
      <div className="relative grid h-full" style={{ gridTemplateColumns: `repeat(${pts.length}, 1fr)` }}>
        <div className="absolute h-[0.25cqw]" style={{ top: cq(0.5), left: `${50 / pts.length}%`, right: `${50 / pts.length}%`, background: th.accent }} />
        {pts.map((p, k) => (
          <div key={k} data-step className="relative flex flex-col items-center">
            <span className="grid shrink-0 place-items-center rounded-full border-[0.25cqw] font-bold" style={{ width: cq(1), height: cq(1), background: th.accent, color: th.onAccent, borderColor: th.bg, fontSize: pt(24) }}>{k + 1}</span>
            <div className="w-[calc(100%-1.5cqw)] flex-1 overflow-hidden rounded-[0.75cqw] text-center leading-snug" style={{ marginTop: cq(0.3), marginBottom: cq(0.1), padding: cq(0.1), background: th.soft, fontSize: pt(pts.length > 4 || img ? 16 : 18) }}><RichEditable value={p} onChange={(v) => edit({ points: listEdit(pts, k, v) })} /></div>
          </div>
        ))}
      </div>
    )
  }
  if ((lay === 'compare' || lay === 'two_column') && (pts.length || pts2.length)) {
    const cols: [string, string[], 'label1' | 'label2', 'points' | 'points2', string, string][] = [
      [s.label1 ?? '', pts, 'label1', 'points', th.accent, th.onAccent],
      [s.label2 ?? '', pts2, 'label2', 'points2', lay === 'compare' ? th.ink : th.accent, lay === 'compare' ? th.bg : th.onAccent],
    ]
    return (
      <div className="grid h-full grid-cols-2" style={{ gap: cq(0.35), fontSize: pt(bodyPt(Math.max(pts.length, pts2.length), img)) }}>
        {cols.map(([label, list, lk, pk, bg, fg]) => (
          <div key={lk} data-step className="overflow-hidden rounded-[0.9cqw]" style={{ background: th.soft }}>
            <div className="flex items-center px-[1.5cqw] font-bold" style={{ height: cq(0.75), background: bg, color: fg, fontSize: pt(20) }}><RichEditable value={label} onChange={(v) => edit({ [lk]: v })} /></div>
            <div className="p-[1.5cqw]"><Bullets list={list} marker={th.accent} onChange={(l) => edit({ [pk]: l })} /></div>
          </div>
        ))}
      </div>
    )
  }
  if (lay === 'table' && (s.table?.length ?? 0) > 1) return <TableEdit rows={s.table!} th={th} onChange={(table) => edit({ table })} small={pt(img || s.table!.length > 6 || (s.table![0]?.length ?? 0) > 3 ? 14 : 18)} />
  return (
    <div className="space-y-[1cqw]">
      {s.text && <RichEditable multiline className="block" value={s.text} onChange={(v) => edit({ text: v })} />}
      <Bullets list={pts} numbered={lay === 'steps'} marker={th.accent} onChange={(l) => edit({ points: l })} />
    </div>
  )
}

/** small: the font size inside a slide (the table then fits its box instead of scrolling) */
function TableEdit({ rows, th, onChange, small, print }: { rows: string[][]; th: DocTheme; onChange: (r: string[][]) => void; small?: string; print?: { accent: string; soft: string } }) {
  const A = print?.accent ?? th.accent, S = print?.soft ?? th.soft
  return (
    // on a narrow phone a wide table scrolls inside its box instead of widening the page
    <div className={small ? undefined : 'max-w-full overflow-x-auto'}>
    <table className="w-full border-collapse" style={small ? { fontSize: small } : undefined}>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} style={ri === 0 ? { background: A, color: print ? '#fff' : th.onAccent, fontWeight: 700 } : { background: ri % 2 ? 'transparent' : S }}>
            {r.map((c, ci) => <td key={ci} className="border px-[0.8em] py-[0.35em] align-top" style={{ borderColor: A }}><RichEditable value={c} onChange={(v) => onChange(rows.map((row, i) => (i === ri ? row.map((x, j) => (j === ci ? v : x)) : row)))} /></td>)}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  )
}

/** The assignment on screen as it prints: cover page in the theme colours, then the parts. */
function AssignmentView({ d, th, info, edit, setDoc, note }: ViewProps & { note?: 'class' | 'student' }) {
  const lum = (c: string) => { const n = parseInt(c.slice(1), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 }
  const A = lum(th.bg) < 0.4 ? th.bg : th.accent, S = lum(th.bg) < 0.4 ? '#eef2ff' : th.soft
  const rows: [string, string | undefined][] = [['শিক্ষার্থীর নাম', info.studentName], ['রোল', info.roll], ['শ্রেণি', info.className], ['শাখা', info.section], ['বিষয়', info.subject], ['শিক্ষকের নাম', info.teacher], ['প্রতিষ্ঠান', info.institution], ['জমার তারিখ', info.date]]
  return (
    <article className="doc-print print-area space-y-5 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm dark:border-slate-800 print:border-0 print:p-0 print:shadow-none">
      {note ? (
        // notes: a title band and one info line, no cover page
        <section className="space-y-2">
          <div className="rounded-xl px-6 py-6 text-white" style={{ background: A }}>
            <p className="text-sm opacity-90">{note === 'student' ? 'পড়ার নোট' : 'ক্লাস নোট'}{info.institution ? ` · ${info.institution}` : ''}</p>
            <RichEditable className="mt-1 block text-2xl font-bold" value={d.title} onChange={(v) => setDoc({ ...d, title: v })} />
            <RichEditable className="mt-1 block opacity-90" value={d.subtitle} onChange={(v) => setDoc({ ...d, subtitle: v })} />
          </div>
          <p className="text-sm text-slate-600">{[info.className && `শ্রেণি: ${info.className}`, info.subject && `বিষয়: ${info.subject}`, info.teacher && `শিক্ষক: ${info.teacher}`].filter(Boolean).join('   ·   ')}</p>
        </section>
      ) : <section className="space-y-5 [break-after:page]">
        <div className="rounded-xl px-6 py-10 text-center text-white" style={{ background: A }}>
          {info.institution && <p className="mb-3 text-xl font-bold">{info.institution}</p>}
          <p className="text-sm opacity-90">অ্যাসাইনমেন্ট</p>
          <RichEditable className="mt-1 block text-3xl font-bold" value={d.title} onChange={(v) => setDoc({ ...d, title: v })} />
          <RichEditable className="mt-2 block opacity-90" value={d.subtitle} onChange={(v) => setDoc({ ...d, subtitle: v })} />
        </div>
        <table className="w-full border-collapse text-[15px]">
          <tbody>{rows.map(([k, v]) => <tr key={k}><td className="w-1/3 border px-3 py-2 font-semibold" style={{ borderColor: A, background: S }}>{k}</td><td className="border px-3 py-2" style={{ borderColor: A }}>{v || ''}</td></tr>)}</tbody>
        </table>
      </section>}
      {d.sections.map((s, i) => {
        const lay = s.layout ?? 'bullets', pts = s.points ?? [], pts2 = s.points2 ?? []
        return (
          <section key={i} className="space-y-2">
            <h3 className="border-b-2 pb-1 text-lg font-bold" style={{ color: A, borderColor: A }}><RichEditable value={s.heading} onChange={(v) => edit(i, { heading: v })} /></h3>
            {s.text && (lay === 'highlight'
              ? <div className="rounded-r-lg border-l-4 px-4 py-3 font-semibold" style={{ borderColor: A, background: S }}><RichEditable multiline value={s.text} onChange={(v) => edit(i, { text: v })} /></div>
              : <RichEditable multiline className="block whitespace-pre-line text-justify leading-relaxed" value={s.text} onChange={(v) => edit(i, { text: v })} />)}
            {(lay === 'compare' || lay === 'two_column') && (pts.length || pts2.length)
              ? <TableEdit th={th} print={{ accent: A, soft: S }} rows={[[s.label1 || ' ', s.label2 || ' '], ...Array.from({ length: Math.max(pts.length, pts2.length) }, (_, k) => [pts[k] ?? '', pts2[k] ?? ''])]}
                  onChange={(r) => edit(i, { label1: r[0][0], label2: r[0][1], points: r.slice(1).map((x) => x[0]).filter((x) => plainText(x).trim()), points2: r.slice(1).map((x) => x[1]).filter((x) => plainText(x).trim()) })} />
              : lay === 'table' && (s.table?.length ?? 0) > 1
                ? <><TableEdit th={th} print={{ accent: A, soft: S }} rows={s.table!} onChange={(table) => edit(i, { table })} />{pts.length > 0 && <Bullets list={pts} onChange={(l) => edit(i, { points: l })} />}</>
                : pts.length > 0 && <Bullets list={pts} numbered={lay === 'steps'} onChange={(l) => edit(i, { points: l })} />}
          </section>
        )
      })}
    </article>
  )
}

/**
 * Text changed in place with Word-like formatting: while focused it is the box the colour tools act on
 * (data-editing), and on leaving it the formatted text is stored.
 */
function RichEditable({ value, onChange, className, style, multiline }: { value: string; onChange: (v: string) => void; className?: string; style?: CSSProperties; multiline?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const focused = useRef(false)
  useLayoutEffect(() => { if (ref.current && !focused.current) ref.current.innerHTML = toEditHtml(value) }, [value])
  const Tag = (multiline ? 'div' : 'span') as 'span'
  return <Tag ref={ref} contentEditable suppressContentEditableWarning style={style}
    className={cx('rounded outline-none focus:ring-1 focus:ring-brand-300', multiline && 'whitespace-pre-line', className)}
    onFocus={(e) => { focused.current = true; document.querySelectorAll('[data-editing]').forEach((x) => x !== e.currentTarget && x.removeAttribute('data-editing')); e.currentTarget.setAttribute('data-editing', '') }}
    onBlur={(e) => {
      if ((e.relatedTarget as HTMLElement | null)?.closest?.('[data-rich-tools]')) return
      focused.current = false
      const el = e.currentTarget as HTMLElement
      el.removeAttribute('data-editing')
      const v = fromEditDom(el).trim()
      if (v !== value) onChange(v)
    }}
    onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }}
    onKeyDown={(e) => { if (!multiline && e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLElement).blur() } }} />
}
