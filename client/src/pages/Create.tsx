import { useEffect, useMemo, useRef, useState } from 'react'
import { EmailVerify } from '../components/EmailVerify.tsx'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Layers, Presentation, NotebookPen, BookOpen } from 'lucide-react'
import { BoardCreate } from './BoardCreate.tsx'
import { DocCreate } from './DocCreate.tsx'
import { Sparkles, BookOpenText, ImagePlus, Trash2, Square, Wand2, FileText, Loader2 } from 'lucide-react'
import { type Difficulty, type GenerateRequest, type Question } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth } from '../store/auth.ts'
import { Badge, Button, Card, Confirm, Empty, Field, IconButton, Input, Modal, Segmented, Select, Textarea, toast, cx } from '../components/ui.tsx'
import { QuestionList, saveToBank } from '../components/QuestionList.tsx'
import { usePaper, addToPaper, newPaperId } from '../store/paper.ts'
import { keepOpenPaper } from './Paper.tsx'
import { go } from '../App.tsx'
import { diffLabel } from '../lib/labels.ts'
import { loadFile, ACCEPT, MAX_PAGES } from '../lib/docs.ts'
import { runAi, runAiLane, laneOf, aiToQuestions, lanes, pool, PARALLEL } from '../lib/ai.ts'
import { api, errorText } from '../lib/api.ts'
import { prepareImage, canvasToDataUrl } from '../lib/imageProcessing.ts'
import { recognize, stopOcr } from '../lib/ocr.ts'
import { useProviders } from '../lib/ai.ts'
import { AiProgressCard, useAiProgress } from '../components/AiProgress.tsx'
import { uid } from '../lib/util.ts'
import { KindPicker } from '../components/KindPicker.tsx'
import { STYLE_BY_ID } from '../../../shared/qstyles.ts'

interface CreateState {
  mode: 'topic' | 'analyze'
  req: GenerateRequest
  results: Question[]
  providerId: number | null
  set: (p: Partial<CreateState>) => void
}
const useCreate = create<CreateState>()(persist((set) => ({
  mode: 'topic',
  req: { className: '', subject: '', chapter: '', type: 'mcq', counts: { easy: 2, medium: 2, hard: 1 }, notes: '', parts: [{ style: 'mcq', counts: { easy: 2, medium: 2, hard: 1 } }] },
  results: [],
  providerId: null,
  set: (p) => set(p),
}), {
  name: 'questionlens-create', version: 1,
  // before v1 one type was asked at a time: it becomes the first kind
  migrate: (old) => { const o = old as CreateState; const r = o.req; return { ...o, req: { ...r, parts: r.parts?.length ? r.parts : [{ style: r.type, counts: r.counts }] } } as CreateState },
}))

const ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2, '': 3 }

/** The five things the Create menu makes; each has its own address, #/create/<kind>. */
export type CreateKind = 'single' | 'board' | 'slides' | 'assignment' | 'notes'
export const CREATE_KINDS: CreateKind[] = ['single', 'board', 'slides', 'assignment', 'notes']
export const createKindOf = (): CreateKind => {
  const k = location.hash.replace('#/', '').split('/')[1] as CreateKind
  return CREATE_KINDS.includes(k) ? k : 'single'
}
export function createMenu(t: (bn: string, en: string) => string): { kind: CreateKind; icon: React.ReactNode; label: string; hint: string }[] {
  return [
    { kind: 'single', icon: <Sparkles className="size-4.5" />, label: t('প্রশ্ন', 'Questions'), hint: t('বিষয় বা বইয়ের পাতা থেকে নতুন প্রশ্ন', 'New questions from a topic or book pages') },
    { kind: 'board', icon: <Layers className="size-4.5" />, label: t('বোর্ড প্যাটার্ন', 'Board pattern'), hint: t('বোর্ডের মতো পুরো প্রশ্নপত্র একবারে', 'A whole board-style paper at once') },
    { kind: 'slides', icon: <Presentation className="size-4.5" />, label: t('স্লাইড / প্রেজেন্টেশন', 'Slides / presentation'), hint: t('ক্লাসের স্লাইড, PowerPoint নামান', 'Class slides, download as PowerPoint') },
    { kind: 'assignment', icon: <NotebookPen className="size-4.5" />, label: t('অ্যাসাইনমেন্ট', 'Assignment'), hint: t('কভার পেজসহ অ্যাসাইনমেন্ট, Word/PDF', 'Assignment with cover page, Word/PDF') },
    { kind: 'notes', icon: <BookOpen className="size-4.5" />, label: t('নোট', 'Notes'), hint: t('ক্লাস নোট বা ছাত্রদের পড়ার নোট', 'Class notes or study notes for students') },
  ]
}

export function CreatePage({ kind }: { kind: CreateKind }) {
  const t = useT()
  const item = createMenu(t).find((x) => x.kind === kind)!
  const intro: Record<CreateKind, [string, string]> = {
    single: ['বিষয় বা গাইড বইয়ের পাতা দিন — AI বোর্ডের ফরমেটে নতুন প্রশ্ন বানাবে, সহজ/মধ্যম/কঠিন ভাগ করে।', 'Give a topic or guide-book pages — the AI writes new board-style questions, split into easy, medium and hard.'],
    board: ['বহুনির্বাচনি, সৃজনশীল, সংক্ষিপ্ত — বোর্ডের মতো পুরো প্রশ্নপত্র একবারে, "যেকোনো N টির উত্তর" সহ।', 'MCQ, creative and short together — a whole board-style paper at once, with "answer any N".'],
    slides: ['শুধু টপিক বলুন — বিভিন্ন লেআউটে সাজানো ক্লাসের স্লাইড বানিয়ে দেবে, PowerPoint এ নামাবেন।', 'Just give a topic — get class slides in varied layouts, download as PowerPoint.'],
    assignment: ['শুধু টপিক বলুন — কভার পেজ, নির্দেশনা ও রুব্রিকসহ অ্যাসাইনমেন্ট বানিয়ে দেবে।', 'Just give a topic — get an assignment with cover page, guidance and rubric.'],
    notes: ['ক্লাসে পড়ানোর নোট বা ছাত্রদের পড়ার নোট — টপিক দিন, গুছিয়ে লিখে দেবে।', 'Lesson notes for class or study notes for students — give the topic.'],
  }
  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100">{item.icon}</span>{item.label}</h1>
        <p className="mt-1 text-slate-500">{t(...intro[kind])}</p>
      </div>
      <EmailVerify compact />
      <FreeLimitBar />
      {kind === 'single' && <SingleCreate />}
      {kind === 'board' && <BoardCreate />}
      {(kind === 'slides' || kind === 'assignment' || kind === 'notes') && <DocCreate key={kind} kind={kind} />}
    </div>
  )
}

/** Free teachers see what is left today; it refreshes after every AI job. */
function FreeLimitBar() {
  const t = useT()
  const plan = useAuth((x) => x.user?.plan)
  const [u, setU] = useState<{ used: { ai: number; images: number }; limits: { aiPerDay: number; imagesPerDay: number }; credits: number; package: { name: string } | null } | null>(null)
  useEffect(() => {
    if (plan !== 'free') return
    const load = () => api<NonNullable<typeof u>>('/me/plan').then(setU, () => {})
    load()
    window.addEventListener('ql-ai-done', load)
    window.addEventListener('ql-credits', load) // credits earned by sharing questions
    return () => { window.removeEventListener('ql-ai-done', load); window.removeEventListener('ql-credits', load) }
  }, [plan])
  if (plan !== 'free' || !u) return null
  const aiLeft = Math.max(0, u.limits.aiPerDay - u.used.ai), imgLeft = Math.max(0, u.limits.imagesPerDay - u.used.images)
  return (
    <div className={cx('no-print flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-2.5 text-sm', aiLeft || u.credits ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900' : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200')}>
      <span className="font-medium">{u.package ? u.package.name : t('ফ্রি প্ল্যান', 'Free plan')}</span>
      <span>{t(`আজ AI বাকি: ${uiNum(aiLeft)}/${uiNum(u.limits.aiPerDay)}`, `AI left today: ${aiLeft}/${u.limits.aiPerDay}`)}</span>
      <span>{t(`ছবি বাকি: ${uiNum(imgLeft)}/${uiNum(u.limits.imagesPerDay)}`, `Pictures left: ${imgLeft}/${u.limits.imagesPerDay}`)}</span>
      {u.credits > 0 && <span>{t(`ক্রেডিট: ${uiNum(u.credits)}`, `Credits: ${u.credits}`)}</span>}
      <a href="#/plans" className="ml-auto font-medium text-brand-600 hover:underline dark:text-brand-100">{t('আরো নিন', 'Get more')}</a>
    </div>
  )
}

function SingleCreate() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const s = useCreate()
  const tax = useAuth((x) => x.taxonomy)
  const providers = useProviders()
  const [pages, setPages] = useState<{ id: string; url: string; file: File }[]>([])
  // Word, PowerPoint and text files: their text goes to the AI as it is
  const [docs, setDocs] = useState<{ id: string; name: string; text: string }[]>([])
  const [loadingFiles, setLoadingFiles] = useState(false)
  const docText = () => docs.map((d) => `--- ${d.name} ---\n${d.text}`).join('\n\n').slice(0, 20000)
  const addFiles = async (files: File[]) => {
    setLoadingFiles(true)
    let room = MAX_PAGES - pages.length
    const newPages: typeof pages = [], newDocs: typeof docs = []
    try {
      for (const f of files) {
        const r = await loadFile(f, room)
        if (r.kind === 'unsupported') { toast(t(`"${f.name}" — এই ধরনের ফাইল নেওয়া যায় না`, `"${f.name}" — this file type is not supported`), 'error'); continue }
        if (r.kind === 'text') { if (r.text.trim()) newDocs.push({ id: uid(), name: f.name, text: r.text.trim() }); else toast(t(`"${f.name}" ফাইলে কোনো লেখা পাওয়া যায়নি`, `No text found in "${f.name}"`), 'error'); continue }
        newPages.push(...r.files.map((file) => ({ id: uid(), url: URL.createObjectURL(file), file })))
        room -= r.files.length
        if (r.total > r.files.length) toast(t(`সর্বোচ্চ ${uiNum(MAX_PAGES)} পাতা নেওয়া যায় — "${f.name}" এর ${uiNum(r.total)} পাতার মধ্যে ${uiNum(r.files.length)}টি নেওয়া হলো`, `At most ${MAX_PAGES} pages — took ${r.files.length} of ${r.total} pages from "${f.name}"`), 'error')
      }
    } catch (e) { toast(errorText(e, lang), 'error') }
    finally {
      setPages((x) => [...x, ...newPages]); setDocs((x) => [...x, ...newDocs]); setLoadingFiles(false)
    }
  }
  const [busy, setBusy] = useState(false)
  // Stop turns back into Create in the same spot: a late tap on Stop must not start another job
  const [cool, setCool] = useState(false)
  const wasBusy = useRef(false)
  useEffect(() => {
    if (busy) { wasBusy.current = true; return }
    if (!wasBusy.current) return
    wasBusy.current = false
    setCool(true)
    const id = setTimeout(() => setCool(false), 1200)
    return () => clearTimeout(id)
  }, [busy])
  const [prog, pc] = useAiProgress()
  const [toPaperAsk, setToPaperAsk] = useState(false)
  const [limitAsk, setLimitAsk] = useState(false)
  const [toPaperBusy, setToPaperBusy] = useState(false)
  const [filter, setFilter] = useState<'all' | Exclude<Difficulty, ''>>('all')
  const abort = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const req = s.req
  const setReq = (p: Partial<GenerateRequest>) => s.set({ req: { ...req, ...p } })
  const parts = req.parts ?? []
  const sumOf = (k: 'easy' | 'medium' | 'hard') => parts.reduce((a, p) => a + p.counts[k], 0)
  const total = sumOf('easy') + sumOf('medium') + sumOf('hard')
  // photo mode "copy exactly": the pages decide the kinds and the counts
  const copy = s.mode === 'analyze' && req.photoMode === 'copy'
  /** what goes to the AI: every chosen kind with its counts; type and counts follow from them */
  const fullReq = (): GenerateRequest => copy
    ? { ...req, counts: { easy: 0, medium: 0, hard: 0 }, parts: [], photoMode: 'copy' }
    : { ...req, photoMode: undefined, type: STYLE_BY_ID.get(parts.find((p) => p.counts.easy + p.counts.medium + p.counts.hard)?.style ?? '')?.base ?? req.type,
      counts: { easy: sumOf('easy'), medium: sumOf('medium'), hard: sumOf('hard') }, parts: parts.filter((p) => p.counts.easy + p.counts.medium + p.counts.hard > 0) }
  const chapters = tax.filter((x) => x.kind === 'chapter' && tax.find((y) => y.id === x.parentId)?.name === req.subject)

  const run = async () => {
    if (!copy && !parts.length) return toast(t('অন্তত একটি প্রশ্নের ধরন বাছুন', 'Choose at least one question type'), 'error')
    if (!copy && !total) return toast(t('অন্তত একটি প্রশ্নের সংখ্যা দিন', 'Set at least one question count'), 'error')
    if (!copy && total > 40) return toast(t('একবারে সর্বোচ্চ ৪০টি প্রশ্ন বানানো যাবে', 'At most 40 questions at a time'), 'error')
    if (s.mode === 'analyze' && !pages.length && !docs.length) return toast(t('গাইড বা বইয়ের পাতার ছবি বা ফাইল দিন', 'Add photos or files of guide or book pages'), 'error')
    if (s.mode === 'analyze' && providers.some((p) => p.vision)) return runSplit()
    setBusy(true)
    abort.current = new AbortController()
    const analyze = s.mode === 'analyze'
    pc.start([
      ...(analyze ? [{ id: 'read', label: t(`${uiNum(pages.length)}টি পাতার লেখা পড়া`, `Reading ${pages.length} page(s)`) }, { id: 'prep', label: t('ছবি AI-এর জন্য প্রস্তুত করা', 'Preparing images for the AI') }] : []),
      { id: 'ai', label: copy ? t('AI প্রশ্নগুলো হুবহু তুলছে', 'The AI is copying the questions') : t('AI প্রশ্ন বানাচ্ছে', 'The AI is writing questions') },
      { id: 'arrange', label: t('প্রশ্ন সাজানো ও যাচাই', 'Arranging and checking questions') },
    ])
    let ok = false
    try {
      let images: string[] | undefined
      let pageText: string | undefined
      if (s.mode === 'analyze') {
        // Read the pages offline first: every model then gets the exact Bangla text, even one that cannot see images.
        const texts: string[] = []
        for (const [k, p] of pages.entries()) {
          if (abort.current.signal.aborted) throw new DOMException('stopped', 'AbortError')
          const pageLabel = t(`পাতা ${uiNum(k + 1)}/${uiNum(pages.length)} পড়া হচ্ছে`, `Reading page ${k + 1}/${pages.length}`)
          pc.step('read', 'active', pageLabel, k / pages.length)
          const canvas = await prepareImage(p.file, { rotation: 0, crop: null, enhance: true, minSide: 1800, maxSide: 3200 })
          const r = await recognize(canvas, 'ben+eng', (f) => pc.step('read', 'active', `${pageLabel} · ${uiNum(Math.round(f * 100))}%`, (k + f) / pages.length))
          texts.push(`--- পাতা ${k + 1} ---\n${r.text.trim()}`)
        }
        pageText = [texts.join('\n\n'), docText()].filter(Boolean).join('\n\n')
        pc.step('read', 'done', t(`${uiNum(pageText.length)} অক্ষর পাওয়া গেছে`, `${pageText.length} characters found`))
        pc.step('prep', 'active')
        const chosen = providers.find((p) => p.id === s.providerId) ?? providers.find((p) => p.isDefault) ?? providers[0]
        if (chosen?.vision) images = await Promise.all(pages.map(async (p) => canvasToDataUrl(await prepareImage(p.file, { rotation: 0, crop: null, enhance: false, maxSide: 1600 }), 0.8)))
        pc.step('prep', 'done', images ? t('লেখা ও ছবি দুটোই পাঠানো হবে', 'Text and images will be sent') : t('শুধু লেখা পাঠানো হবে', 'Only the text will be sent'))
      }
      pc.step('ai', 'active', t('AI-এর সাথে সংযোগ হচ্ছে…', 'Connecting to the AI…'))
      const { result, provider } = await runAi({ task: analyze ? 'analyze' : 'generate', request: fullReq(), images, pageText, providerId: s.providerId, job: uid(), pages: analyze ? pages.length : 0 }, abort.current.signal, pc.onAi)
      pc.step('arrange', 'active')
      const qs = aiToQuestions(result, { className: req.className, subject: req.subject, chapter: req.chapter }, { markAi: true, source: `AI: ${provider.name}`, exact: copy })
      // copied questions keep the order of the pages
      if (!copy) qs.sort((a, b) => ORDER[a.meta.difficulty] - ORDER[b.meta.difficulty])
      pc.step('arrange', 'done', t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি`, `${qs.length} questions ready`))
      ok = true
      s.set({ results: [...qs, ...s.results] })
      setFilter('all')
      toast(t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি হয়েছে`, `${qs.length} questions created`))
      autoSave(qs)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        const msg = errorText(e, lang)
        toast(msg, 'error')
        pc.log(msg, 'warn')
      }
    } finally {
      setBusy(false)
      // success: let the finished list show for a moment; failure or stop: keep it so the teacher sees what happened
      if (ok) setTimeout(pc.end, 1500)
      else if (abort.current?.signal.aborted) pc.end()
    }
  }

  /**
   * Guide photos with an image-reading AI: the pages are split into parts and every part goes
   * to a model at the same time (no slow offline reading). The question counts are shared out too.
   */
  /** New AI questions go to the bank by themselves (shared unless the teacher turned that off). */
  const autoSave = (qs: Question[]) => {
    const valid = qs.filter((q) => q.stem.trim() || q.items.some((i) => i.text.trim()))
    if (valid.length) saveToBank(valid, { auto: true }).catch(() => {})
  }

  const runSplit = async () => {
    setBusy(true)
    abort.current = new AbortController()
    const signal = abort.current.signal
    const ids = lanes(providers, s.providerId)
    const job = uid() // all parts count as one AI use
    // picture parts of at most about 8 pages; the text files make one more part
    let text = docs.length ? docText() : ''
    let nText = text ? 1 : 0
    let nImg = pages.length ? Math.max(Math.min(PARALLEL, pages.length), Math.ceil(pages.length / 8)) : 0
    // copying has no counts to share out: every part copies what is on its own pages
    if (!copy) nImg = Math.min(nImg, Math.max(pages.length ? 1 : 0, total - nText))
    if (!copy && nImg && nText && nImg + nText > total) nText = 0 // too few questions to split: the text rides with the pictures
    const n = nImg + nText
    const chunks: { id: string; pages: typeof pages; from: number; to: number; text: string; counts: GenerateRequest['counts']; kinds: NonNullable<GenerateRequest['parts']> }[] = Array.from({ length: nImg }, (_, i) => {
      const from = Math.floor((i * pages.length) / nImg), to = Math.floor(((i + 1) * pages.length) / nImg)
      return { id: `part${i}`, pages: pages.slice(from, to), from, to, text: '', counts: { easy: 0, medium: 0, hard: 0 }, kinds: [] }
    })
    if (nText) chunks.push({ id: 'text', pages: [], from: 0, to: 0, text, counts: { easy: 0, medium: 0, hard: 0 }, kinds: [] })
    else if (text) { chunks[0].text = text; text = '' }
    // deal the questions out one by one so every part gets a fair share of each difficulty
    let deal = 0
    if (!copy) for (const p of parts) for (const d of ['easy', 'medium', 'hard'] as const) for (let k = 0; k < p.counts[d]; k++) {
      const c = chunks[deal++ % n]
      c.counts[d]++
      let kind = c.kinds.find((x) => x.style === p.style)
      if (!kind) c.kinds.push(kind = { style: p.style, counts: { easy: 0, medium: 0, hard: 0 } })
      kind.counts[d]++
    }
    const parts2 = copy ? chunks : chunks.filter((c) => c.counts.easy + c.counts.medium + c.counts.hard > 0)
    const pageRange = (p: (typeof parts2)[number]): string => (p.to - p.from > 1 ? `${uiNum(p.from + 1)}–${uiNum(p.to)}` : uiNum(p.from + 1))
    const partTotal = (p: (typeof parts2)[number]) => p.counts.easy + p.counts.medium + p.counts.hard
    pc.start([
      ...parts2.map((p, i) => ({ id: p.id, label: copy
        ? (!p.pages.length ? t(`লেখার ফাইল (${uiNum(docs.length)}টি): হুবহু তোলা`, `Text files (${docs.length}): copying`)
          : n > 1 ? t(`অংশ ${uiNum(i + 1)} (পাতা ${pageRange(p)}): হুবহু তোলা`, `Part ${i + 1} (page ${p.from + 1}${p.to - p.from > 1 ? `–${p.to}` : ''}): copying`)
          : t('AI পাতার প্রশ্নগুলো হুবহু তুলছে', 'The AI copies the questions on the pages'))
        : !p.pages.length
        ? t(`লেখার ফাইল (${uiNum(docs.length)}টি): ${uiNum(partTotal(p))}টি প্রশ্ন`, `Text files (${docs.length}): ${partTotal(p)} questions`)
        : n > 1
        ? t(`অংশ ${uiNum(i + 1)} (পাতা ${pageRange(p)}): ${uiNum(partTotal(p))}টি প্রশ্ন`, `Part ${i + 1} (page ${p.from + 1}${p.to - p.from > 1 ? `–${p.to}` : ''}): ${partTotal(p)} questions`)
        : t('AI পাতা পড়ে প্রশ্ন বানাচ্ছে', 'The AI reads the pages and writes questions') })),
      { id: 'arrange', label: t('প্রশ্ন সাজানো ও যাচাই', 'Arranging and checking questions') },
    ])
    if (n > 1) pc.log(t(`${uiNum(n)}টি অংশ একসাথে চলছে, ${uiNum(ids.length)}টি মডেলে ভাগ করে`, `${n} parts running at once, shared between ${ids.length} models`))
    let ok = false
    try {
      const results = await pool(parts2, PARALLEL, async (p, _i, w) => {
        pc.step(p.id, 'active', p.pages.length ? t('ছবি প্রস্তুত হচ্ছে…', 'Preparing the images…') : undefined)
        const images = await Promise.all(p.pages.map(async (pg) => canvasToDataUrl(await prepareImage(pg.file, { rotation: 0, crop: null, enhance: false, maxSide: 1600 }), 0.8)))
        if (signal.aborted) throw new DOMException('stopped', 'AbortError')
        const { result, provider } = await runAiLane({ task: 'analyze', request: copy ? fullReq() : { ...fullReq(), counts: p.counts, parts: p.kinds }, images, ...(p.text ? { pageText: p.text } : {}), job, jobPages: pages.length }, ids, laneOf(w, ids), signal, pc.onAiFor(p.id), 45_000)
        return aiToQuestions(result, { className: req.className, subject: req.subject, chapter: req.chapter }, { markAi: true, source: `AI: ${provider.name}`, exact: copy })
      })
      if (signal.aborted) throw new DOMException('stopped', 'AbortError')
      const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[]
      for (const [i, r] of results.entries()) if (r.status === 'rejected') pc.step(parts2[i].id, 'fail', errorText(r.reason, lang))
      if (failed.length === results.length) throw failed[0].reason
      pc.step('arrange', 'active')
      const qs = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      if (!copy) qs.sort((a, b) => ORDER[a.meta.difficulty] - ORDER[b.meta.difficulty])
      pc.step('arrange', 'done', t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি`, `${qs.length} questions ready`))
      ok = !failed.length
      s.set({ results: [...qs, ...s.results] })
      setFilter('all')
      autoSave(qs)
      if (failed.length) toast(t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি হয়েছে; ${uiNum(failed.length)}টি অংশ হয়নি — আবার চেষ্টা করুন`, `${qs.length} questions created; ${failed.length} part(s) failed — try again`), 'error')
      else toast(t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি হয়েছে`, `${qs.length} questions created`))
    } catch (e) {
      if ((e as Error).name !== 'AbortError' && !signal.aborted) {
        const msg = errorText(e, lang)
        toast(msg, 'error')
        pc.log(msg, 'warn')
      }
    } finally {
      setBusy(false)
      if (ok) setTimeout(pc.end, 1500)
      else if (signal.aborted) pc.end()
    }
  }

  /** One click: save the questions to the bank, put them in the paper and open the paper. */
  const finishToPaper = async (mode: 'append' | 'replace' | 'new', dropOpen = false) => {
    setToPaperAsk(false)
    const valid = s.results.filter((q) => q.stem.trim() || q.items.some((i) => i.text.trim()))
    if (!valid.length) return toast(t('প্রশ্নপত্রে দেওয়ার মতো কোনো প্রশ্ন নেই', 'No questions to put in the paper'), 'error')
    setToPaperBusy(true)
    try {
      // keep the open paper first: if the plan cannot save it, ask before anything else happens
      if (mode === 'new' && !dropOpen && (await keepOpenPaper()) === 'limit') return setLimitAsk(true)
      await saveToBank(valid)
      if (mode === 'replace') usePaper.getState().set({ questions: [], texts: {} })
      if (mode === 'new') {
        // keep the old paper in the saved list, then start a fresh one (institution details stay)
        const old = usePaper.getState()
        old.set({ id: newPaperId(), title: '', questions: [], texts: {}, styles: {} })
      }
      addToPaper(valid)
      // they are in the bank and the paper now: an empty list keeps this page short when the teacher comes back
      s.set({ results: [] })
      toast(t(`${uiNum(valid.length)}টি প্রশ্ন ব্যাংকে সংরক্ষিত ও প্রশ্নপত্রে যোগ হয়েছে`, `${valid.length} questions saved to the bank and added to the paper`))
      go('paper')
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setToPaperBusy(false) }
  }
  const startToPaper = () => (usePaper.getState().questions.length ? setToPaperAsk(true) : finishToPaper('append'))

  const counts = useMemo(() => ({
    easy: s.results.filter((q) => q.meta.difficulty === 'easy').length,
    medium: s.results.filter((q) => q.meta.difficulty === 'medium').length,
    hard: s.results.filter((q) => q.meta.difficulty === 'hard').length,
  }), [s.results])
  const visible = filter === 'all' ? s.results : s.results.filter((q) => q.meta.difficulty === filter)
  const setVisible = (qs: Question[]) => {
    if (filter === 'all') return s.set({ results: qs })
    const others = s.results.filter((q) => q.meta.difficulty !== filter)
    s.set({ results: [...others, ...qs].sort((a, b) => ORDER[a.meta.difficulty] - ORDER[b.meta.difficulty]) })
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
        <Card className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto">
          <div className="space-y-4 p-4">
            <Segmented label={t('তৈরির ধরন', 'Mode')} value={s.mode} onChange={(mode) => s.set({ mode })} options={[
              { value: 'topic', label: <span className="flex items-center gap-1.5"><BookOpenText className="size-4" />{t('বিষয় থেকে', 'From topic')}</span> },
              { value: 'analyze', label: <span className="flex items-center gap-1.5"><ImagePlus className="size-4" />{t('ছবি বিশ্লেষণ', 'Analyze photos')}</span> },
            ]} />

            {s.mode === 'analyze' && (
              <div className="space-y-2">
                <div role="radiogroup" aria-label={t('ছবি দিয়ে কী করবে', 'What to do with the photos')} className="grid grid-cols-2 gap-2">
                  {([
                    ['new', t('নতুন প্রশ্ন বানাও', 'Write new questions'), t('একই বিষয় ও স্টাইলে নতুন প্রশ্ন', 'New ones in the same style')],
                    ['copy', t('হুবহু তুলে দাও', 'Copy exactly'), t('ছবির প্রশ্ন যেমন আছে তেমন', 'The questions as printed')],
                  ] as const).map(([v, title, sub]) => {
                    const on = (req.photoMode ?? 'new') === v
                    return (
                      <button key={v} type="button" role="radio" aria-checked={on} onClick={() => setReq({ photoMode: v })}
                        className={cx('rounded-xl border px-3 py-2 text-left transition-colors',
                          on ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-500/15' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600')}>
                        <span className={cx('block text-sm font-semibold', on && 'text-brand-700 dark:text-brand-100')}>{title}</span>
                        <span className="block text-xs text-slate-500">{sub}</span>
                      </button>
                    )
                  })}
                </div>
                <p className="text-sm text-slate-500">{copy
                  ? t('গাইড বা বইয়ের পাতার ছবি, PDF, Word, PowerPoint বা লেখার ফাইল দিন (সর্বোচ্চ ৫০ পাতা)। AI পাতার প্রশ্নগুলো হুবহু তুলে দেবে — একই ক্রম, নম্বর ও অপশন; নতুন প্রশ্ন বানাবে না।', 'Add photos, PDF, Word, PowerPoint or text files of guide or book pages (up to 50 pages). The AI copies the questions exactly — same order, marks and options; it writes no new ones.')
                  : t('গাইড বা বইয়ের পাতার ছবি, PDF, Word, PowerPoint বা লেখার ফাইল দিন (সর্বোচ্চ ৫০ পাতা)। AI বিষয়বস্তু ও স্টাইল বুঝে নতুন প্রশ্ন বানাবে। পাতার প্রশ্ন হুবহু চাইলে "হুবহু তুলে দাও" বাছুন।', 'Add photos, PDF, Word, PowerPoint or text files of guide or book pages (up to 50 pages). The AI learns the content and style and writes new questions. To get the printed questions as they are, choose "Copy exactly".')}</p>
                <div className="grid grid-cols-4 gap-2">
                  {pages.map((p) => (
                    <div key={p.id} className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                      <img src={p.url} alt="" className="size-full object-cover" />
                      <IconButton label={t('মুছুন', 'Remove')} className="absolute right-0.5 top-0.5 !size-6 bg-white/90 dark:bg-slate-900/90" onClick={() => { URL.revokeObjectURL(p.url); setPages(pages.filter((x) => x.id !== p.id)) }}><Trash2 className="size-3.5" /></IconButton>
                    </div>
                  ))}
                  {docs.map((d) => (
                    <div key={d.id} className="relative flex aspect-[3/4] flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1 text-center dark:border-slate-700 dark:bg-slate-900">
                      <FileText className="size-6 text-brand-600" />
                      <span className="line-clamp-2 break-all text-[11px] leading-tight">{d.name}</span>
                      <span className="text-[10px] text-slate-500">{t(`${uiNum(d.text.length)} অক্ষর`, `${d.text.length} chars`)}</span>
                      <IconButton label={t('মুছুন', 'Remove')} className="absolute right-0.5 top-0.5 !size-6 bg-white/90 dark:bg-slate-900/90" onClick={() => setDocs(docs.filter((x) => x.id !== d.id))}><Trash2 className="size-3.5" /></IconButton>
                    </div>
                  ))}
                  {pages.length < MAX_PAGES && (
                    <button type="button" disabled={loadingFiles} onClick={() => fileRef.current?.click()} className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-500 hover:border-brand-500 hover:text-brand-600 dark:border-slate-700">
                      {loadingFiles ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}{loadingFiles ? t('পড়ছে…', 'Reading…') : t('যোগ', 'Add')}
                    </button>
                  )}
                </div>
                <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => {
                  const files = [...(e.target.files ?? [])]; e.target.value = ''
                  if (files.length) addFiles(files)
                }} />
                {pages.length > 0 && <p className="text-xs text-slate-500">{t(`${uiNum(pages.length)}/${uiNum(MAX_PAGES)} পাতা`, `${pages.length}/${MAX_PAGES} pages`)}</p>}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('শ্রেণি', 'Class')}>{(id) => (
                <Select id={id} value={req.className} onChange={(e) => setReq({ className: e.target.value })}>
                  <option value="">{s.mode === 'analyze' ? t('ছবি থেকে বুঝবে', 'From photos') : '—'}</option>
                  {tax.filter((x) => x.kind === 'class').map((c) => <option key={c.id}>{c.name}</option>)}
                </Select>)}</Field>
              <Field label={t('বিষয়', 'Subject')}>{(id) => (
                <Select id={id} value={req.subject} onChange={(e) => setReq({ subject: e.target.value })}>
                  <option value="">{s.mode === 'analyze' ? t('ছবি থেকে বুঝবে', 'From photos') : '—'}</option>
                  {tax.filter((x) => x.kind === 'subject').map((c) => <option key={c.id}>{c.name}</option>)}
                </Select>)}</Field>
            </div>
            <Field label={t('অধ্যায় / টপিক', 'Chapter / topic')}>{(id) => (
              <><Input id={id} list="create-ch" value={req.chapter} onChange={(e) => setReq({ chapter: e.target.value })} placeholder={t('যেমন: বীজগাণিতিক রাশি', 'e.g. Algebraic expressions')} />
                <datalist id="create-ch">{chapters.map((c) => <option key={c.id} value={c.name} />)}</datalist></>)}</Field>
            {copy
              ? <p className="rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm text-slate-500 dark:border-slate-700">{t('হুবহু তোলার সময় প্রশ্নের ধরন ও সংখ্যা পাতা থেকেই নেওয়া হবে — পাতায় যত প্রশ্ন আছে সবই আসবে। কিছু বাদ দিতে চাইলে নিচে নির্দেশনায় লিখুন।', 'When copying, the kinds and counts come from the pages — every question on them is taken. To leave some out, say so in the instructions below.')}</p>
              : <KindPicker parts={parts} subject={req.subject} onChange={(p) => setReq({ parts: p })} />}
            <Field label={t('অতিরিক্ত নির্দেশনা', 'Extra instructions')}>{(id) => (
              <Textarea id={id} value={req.notes} onChange={(e) => setReq({ notes: e.target.value })} placeholder={t('যেমন: উদ্দীপকে গ্রামের প্রেক্ষাপট দাও', 'e.g. Use a village setting in the stimulus')} />)}</Field>
            {providers.length > 1 && (
              <Field label={t('AI মডেল', 'AI model')}>{(id) => (
                <Select id={id} value={s.providerId ?? ''} onChange={(e) => s.set({ providerId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">{t('ডিফল্ট', 'Default')}</option>
                  {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>)}</Field>
            )}
            {!providers.length && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t('AI এখনো চালু করা হয়নি।', 'AI is not available yet.')}</p>}
            {busy
              ? <Button variant="danger" className="w-full" icon={<Square className="size-4" />} onClick={() => { abort.current?.abort(); stopOcr() }}>{t('থামান', 'Stop')}</Button>
              : <Button variant="primary" className="w-full" icon={<Wand2 className="size-4" />} disabled={!providers.length || cool} onClick={run}>{copy ? t('প্রশ্ন তুলে দিন', 'Copy the questions') : t('প্রশ্ন তৈরি করুন', 'Create questions')}</Button>}
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          {prog && <AiProgressCard p={prog} onClose={busy ? undefined : pc.end} />}
          {prog && s.results.length === 0 ? null : s.results.length === 0 ? (
            <Card><Empty icon={<Sparkles className="size-5" />} title={t('এখনো কোনো প্রশ্ন তৈরি হয়নি', 'No questions yet')} text={t('বিষয় ও সংখ্যা ঠিক করে "প্রশ্ন তৈরি করুন" চাপুন।', 'Set the topic and counts, then press "Create questions".')} /></Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-500/30 bg-brand-50 p-4 dark:bg-brand-500/10">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t('কাজ শেষ? এবার প্রশ্নপত্র বানান', 'Done? Make the question paper')}</p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t(`${uiNum(s.results.length)}টি প্রশ্ন ব্যাংকে সংরক্ষিত হবে, প্রশ্নপত্রে যোগ হবে আর প্রশ্নপত্র পাতা খুলবে।`, `${s.results.length} questions will be saved to the bank, added to the paper, and the paper will open.`)}</p>
                </div>
                <Button variant="primary" className="!h-11 px-5 text-base" icon={<FileText className="size-5" />} loading={toPaperBusy} disabled={busy} onClick={startToPaper}>{t('প্রশ্নপত্র বানান', 'Make paper')}</Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'easy', 'medium', 'hard'] as const).map((k) => (
                  <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
                    className={cx('flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium',
                      filter === k ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100' : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300')}>
                    {k === 'all' ? t('সব', 'All') : diffLabel(k, lang)}
                    <Badge color={k === 'easy' ? 'green' : k === 'medium' ? 'amber' : k === 'hard' ? 'red' : 'slate'}>{uiNum(k === 'all' ? s.results.length : counts[k])}</Badge>
                  </button>
                ))}
                <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" />} onClick={() => s.set({ results: [] })}>{t('তালিকা খালি করুন', 'Clear list')}</Button>
              </div>
              <QuestionList questions={visible} onChange={setVisible} />
            </>
          )}
          <Modal open={toPaperAsk} wide onClose={() => setToPaperAsk(false)} title={t('প্রশ্নপত্রে আগে থেকেই প্রশ্ন আছে', 'The paper already has questions')}
            footer={<>
              <Button onClick={() => setToPaperAsk(false)}>{t('বাতিল', 'Cancel')}</Button>
              <Button variant="danger" onClick={() => finishToPaper('replace')}>{t('আগেরগুলো মুছে নতুন দিন', 'Replace them')}</Button>
              <Button onClick={() => finishToPaper('new')}>{t('নতুন প্রশ্নপত্র', 'New paper')}</Button>
              <Button variant="primary" onClick={() => finishToPaper('append')}>{t('আগেরগুলোর পরে যোগ করুন', 'Add after them')}</Button>
            </>}>
            <p className="text-slate-600 dark:text-slate-300">{t(`বর্তমান প্রশ্নপত্রে ${uiNum(usePaper.getState().questions.length)}টি প্রশ্ন আছে। নতুন ${uiNum(s.results.length)}টি প্রশ্ন কী করবেন? "নতুন প্রশ্নপত্র" বাছলে বর্তমানটি সংরক্ষিত তালিকায় থেকে যাবে।`, `The current paper has ${usePaper.getState().questions.length} questions. What should happen with the ${s.results.length} new ones? "New paper" keeps the current one in the saved list.`)}</p>
          </Modal>
          <Confirm open={limitAsk} onClose={() => setLimitAsk(false)} danger onConfirm={() => { setLimitAsk(false); finishToPaper('new', true) }}
            title={t('খোলা প্রশ্নপত্রটি সংরক্ষণ হবে না', 'The open paper will not be saved')}
            text={t('আপনার প্ল্যানে আর প্রশ্নপত্র সংরক্ষণ করা যায় না। এগোলে খোলা প্রশ্নপত্রটি হারিয়ে যাবে। চাইলে আগে সেটি Word/PDF নামিয়ে রাখুন, অথবা "আগেরগুলোর পরে যোগ করুন" বাছুন।', 'Your plan cannot save more papers. If you go on, the open paper is lost. Download it first, or choose "Add after them".')}
            confirmLabel={t('না রেখেই নতুন', 'New without it')} cancelLabel={t('বাতিল', 'Cancel')} />
        </div>
      </div>
    </div>
  )
}
