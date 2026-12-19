// Slides and assignments from just a topic. Slides download as PowerPoint (editable),
// assignments show on screen and download as Word or print to PDF.
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Presentation, NotebookPen, Wand2, Square, Download, Printer, Trash2 } from 'lucide-react'
import type { AiDoc } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth } from '../store/auth.ts'
import { Button, Card, Empty, Field, Input, Segmented, Select, Textarea, toast } from '../components/ui.tsx'
import { runAi, useProviders } from '../lib/ai.ts'
import { api, errorText } from '../lib/api.ts'
import { AiProgressCard, useAiProgress } from '../components/AiProgress.tsx'
import { download, uid } from '../lib/util.ts'

type Kind = 'slides' | 'assignment'
interface DocState {
  kind: Kind
  className: string; subject: string; topic: string; notes: string
  slides: number; pages: number
  doc: AiDoc | null; docKind: Kind
  set: (p: Partial<DocState>) => void
}
const useDoc = create<DocState>()(persist((set) => ({
  kind: 'slides', className: '', subject: '', topic: '', notes: '', slides: 10, pages: 3, doc: null, docKind: 'slides',
  set: (p) => set(p),
}), { name: 'questionlens-doc' }))

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'file'

export function DocCreate() {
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
  useEffect(() => { api<{ institution?: string }>('/profile').then((p) => setInstitution(p?.institution ?? ''), () => {}) }, [])
  const info = { className: s.className, subject: s.subject, teacher: user.name, institution }

  const run = async () => {
    if (!s.topic.trim()) return toast(t('টপিক লিখুন', 'Write the topic'), 'error')
    setBusy(true)
    abort.current = new AbortController()
    pc.start([{ id: 'ai', label: s.kind === 'slides' ? t('AI স্লাইড লিখছে', 'The AI is writing slides') : t('AI অ্যাসাইনমেন্ট লিখছে', 'The AI is writing the assignment') }])
    let ok = false
    try {
      const doc = { kind: s.kind, className: s.className, subject: s.subject, topic: s.topic.trim(), notes: s.notes, count: s.kind === 'slides' ? s.slides : s.pages }
      const { result } = await runAi({ task: s.kind, doc, job: uid() }, abort.current.signal, pc.onAi)
      const d = result as unknown as AiDoc
      if (!d?.sections?.length) throw new Error(t('AI থেকে কিছু আসেনি — আবার চেষ্টা করুন', 'Nothing came back — try again'))
      s.set({ doc: { title: d.title || s.topic, subtitle: d.subtitle ?? '', other_text: '', sections: d.sections.map((x) => ({ heading: x.heading ?? '', points: x.points ?? [], text: x.text ?? '', notes: x.notes ?? '' })) }, docKind: s.kind })
      ok = true
      toast(s.kind === 'slides' ? t(`${uiNum(d.sections.length)}টি স্লাইড তৈরি — নামিয়ে নিন`, `${d.sections.length} slides ready — download them`) : t('অ্যাসাইনমেন্ট তৈরি', 'Assignment ready'))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { const m = errorText(e, lang); toast(m, 'error'); pc.log(m, 'warn') }
    } finally {
      setBusy(false)
      if (ok) setTimeout(pc.end, 1200)
      else if (abort.current?.signal.aborted) pc.end()
    }
  }

  const save = async (what: 'pptx' | 'docx') => {
    if (!s.doc) return
    setSaving(what)
    try {
      const m = await import('../lib/docExport.ts')
      const blob = what === 'pptx' ? await m.slidesPptx(s.doc, info) : await m.assignmentDocx(s.doc, info)
      download(`${safeName(s.doc.title)}.${what}`, blob)
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setSaving('') }
  }
  const editSection = (i: number, p: Partial<AiDoc['sections'][number]>) => s.doc && s.set({ doc: { ...s.doc, sections: s.doc.sections.map((x, k) => (k === i ? { ...x, ...p } : x)) } })

  return (
    <div className="grid gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
      <Card className="no-print lg:sticky lg:top-20 lg:self-start">
        <div className="space-y-4 p-4">
          <Segmented label={t('কী বানাবেন', 'What to make')} value={s.kind} onChange={(kind) => s.set({ kind })} options={[
            { value: 'slides', label: <span className="flex items-center gap-1.5"><Presentation className="size-4" />{t('স্লাইড', 'Slides')}</span> },
            { value: 'assignment', label: <span className="flex items-center gap-1.5"><NotebookPen className="size-4" />{t('অ্যাসাইনমেন্ট', 'Assignment')}</span> },
          ]} />
          <Field label={t('টপিক', 'Topic')}>{(id) => <Input id={id} value={s.topic} onChange={(e) => s.set({ topic: e.target.value })} placeholder={t('যেমন: সালোকসংশ্লেষণ', 'e.g. Photosynthesis')} autoFocus />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('শ্রেণি', 'Class')}>{(id) => (
              <Select id={id} value={s.className} onChange={(e) => s.set({ className: e.target.value })}>
                <option value="">—</option>{tax.filter((x) => x.kind === 'class').map((c) => <option key={c.id}>{c.name}</option>)}
              </Select>)}</Field>
            <Field label={t('বিষয়', 'Subject')}>{(id) => (
              <Select id={id} value={s.subject} onChange={(e) => s.set({ subject: e.target.value })}>
                <option value="">—</option>{tax.filter((x) => x.kind === 'subject').map((c) => <option key={c.id}>{c.name}</option>)}
              </Select>)}</Field>
          </div>
          {s.kind === 'slides'
            ? <Field label={t('কয়টি স্লাইড', 'How many slides')}>{(id) => <Input id={id} type="number" min={4} max={25} value={s.slides} onChange={(e) => s.set({ slides: Math.max(4, Math.min(25, Number(e.target.value) || 10)) })} />}</Field>
            : <Field label={t('প্রায় কত পৃষ্ঠা', 'About how many pages')}>{(id) => <Input id={id} type="number" min={1} max={10} value={s.pages} onChange={(e) => s.set({ pages: Math.max(1, Math.min(10, Number(e.target.value) || 3)) })} />}</Field>}
          <Field label={t('অতিরিক্ত নির্দেশনা', 'Extra instructions')}>{(id) => <Textarea id={id} value={s.notes} onChange={(e) => s.set({ notes: e.target.value })}
            placeholder={s.kind === 'slides' ? t('যেমন: উদাহরণ গ্রামের জীবন থেকে দাও', 'e.g. Use examples from village life') : t('যেমন: একটি সারণি ও উপসংহার রাখো', 'e.g. Include a table and a conclusion')} />}</Field>
          {!providers.length && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t('AI এখনো চালু করা হয়নি।', 'AI is not available yet.')}</p>}
          {busy
            ? <Button variant="danger" className="w-full" icon={<Square className="size-4" />} onClick={() => abort.current?.abort()}>{t('থামান', 'Stop')}</Button>
            : <Button variant="primary" className="w-full" icon={<Wand2 className="size-4" />} disabled={!providers.length} onClick={run}>{s.kind === 'slides' ? t('স্লাইড তৈরি করুন', 'Create slides') : t('অ্যাসাইনমেন্ট তৈরি করুন', 'Create assignment')}</Button>}
        </div>
      </Card>

      <div className="min-w-0 space-y-4">
        {prog && <div className="no-print"><AiProgressCard p={prog} onClose={busy ? undefined : pc.end} /></div>}
        {!s.doc ? (!prog && <Card><Empty icon={<Presentation className="size-5" />} title={t('শুধু টপিক বলুন', 'Just give a topic')} text={t('AI ক্লাসের জন্য স্লাইড (PowerPoint) বা অ্যাসাইনমেন্ট (Word) বানিয়ে দেবে। দরকারে লেখা বদলে নিয়ে নামাবেন।', 'The AI makes class slides (PowerPoint) or an assignment (Word). Edit the text if needed, then download.')} /></Card>) : (
          <>
            <div className="no-print flex flex-wrap items-center gap-2">
              {s.docKind === 'slides'
                ? <Button variant="primary" icon={<Download className="size-4" />} loading={saving === 'pptx'} onClick={() => save('pptx')}>{t('PowerPoint নামান', 'Download PowerPoint')}</Button>
                : <>
                  <Button variant="primary" icon={<Download className="size-4" />} loading={saving === 'docx'} onClick={() => save('docx')}>{t('Word নামান', 'Download Word')}</Button>
                  <Button icon={<Printer className="size-4" />} onClick={() => window.print()}>{t('প্রিন্ট / PDF', 'Print / PDF')}</Button>
                </>}
              <Button variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" />} onClick={() => s.set({ doc: null })}>{t('মুছুন', 'Clear')}</Button>
            </div>
            <p className="no-print text-sm text-slate-500">{t('লেখার উপর ক্লিক করে বদলাতে পারবেন — নামানোর সময় বদলানো লেখাই যাবে।', 'Click any text to change it — the download uses your edits.')}</p>
            <article className="doc-print space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 print:border-0 print:p-0 print:shadow-none">
              <header className="space-y-1 text-center">
                {institution && s.docKind === 'assignment' && <p className="text-lg font-bold">{institution}</p>}
                <Editable className="block text-2xl font-bold" value={s.doc.title} onChange={(v) => s.set({ doc: { ...s.doc!, title: v } })} />
                <Editable className="block text-slate-600 dark:text-slate-300" value={s.doc.subtitle} onChange={(v) => s.set({ doc: { ...s.doc!, subtitle: v } })} />
              </header>
              {s.doc.sections.map((x, i) => (
                <section key={i} className={s.docKind === 'slides' ? 'rounded-lg border border-slate-200 p-4 dark:border-slate-700' : ''}>
                  <div className="flex items-baseline gap-2">
                    {s.docKind === 'slides' && <span className="text-xs font-medium text-slate-400">{t(`স্লাইড ${uiNum(i + 1)}`, `Slide ${i + 1}`)}</span>}
                    <Editable className="text-lg font-semibold text-brand-700 dark:text-brand-100" value={x.heading} onChange={(v) => editSection(i, { heading: v })} />
                  </div>
                  {x.text && <Editable multiline className="mt-1 whitespace-pre-line text-justify leading-relaxed" value={x.text} onChange={(v) => editSection(i, { text: v })} />}
                  {x.points.length > 0 && (
                    <ul className="mt-1 list-disc space-y-1 pl-6">
                      {x.points.map((p, k) => <li key={k}><Editable value={p} onChange={(v) => editSection(i, { points: x.points.map((y, j) => (j === k ? v : y)).filter((y) => y.trim()) })} /></li>)}
                    </ul>
                  )}
                  {s.docKind === 'slides' && x.notes && <p className="mt-2 border-t border-dashed border-slate-200 pt-2 text-sm text-slate-500 dark:border-slate-700">{t('শিক্ষকের নোট: ', 'Notes: ')}<Editable value={x.notes} onChange={(v) => editSection(i, { notes: v })} /></p>}
                </section>
              ))}
            </article>
          </>
        )}
      </div>
    </div>
  )
}

/** Text that can be changed in place (plain text only). */
function Editable({ value, onChange, className, multiline }: { value: string; onChange: (v: string) => void; className?: string; multiline?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => { if (ref.current && ref.current.innerText !== value) ref.current.innerText = value }, [value])
  const Tag = (multiline ? 'div' : 'span') as 'span'
  return <Tag ref={ref} contentEditable="plaintext-only" suppressContentEditableWarning className={`rounded outline-none focus:bg-brand-50/60 focus:ring-1 focus:ring-brand-300 dark:focus:bg-brand-500/10 ${className ?? ''}`}
    onBlur={(e) => { const v = (e.currentTarget as HTMLElement).innerText.trim(); if (v !== value) onChange(v) }}
    onKeyDown={(e) => { if (!multiline && e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLElement).blur() } }} />
}
