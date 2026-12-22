// A whole board-style paper in one go: MCQ, creative, short… together, from a ready pattern or the
// teacher's own rows. Every part goes to the AI at the same time and counts as one AI use.
import { useRef, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Plus, Trash2, Wand2, Square, FileText, Layers, Info } from 'lucide-react'
import { Q_TYPES, type Question, type QType } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth } from '../store/auth.ts'
import { Button, Card, Confirm, Empty, Field, IconButton, Input, Select, Textarea, toast, cx } from '../components/ui.tsx'
import { QuestionList, saveToBank } from '../components/QuestionList.tsx'
import { usePaper, newPaperId, DEFAULT_SETTINGS } from '../store/paper.ts'
import { keepOpenPaper } from './Paper.tsx'
import { go } from '../App.tsx'
import { typeLabel } from '../lib/labels.ts'
import { Q_STYLES, STYLE_BY_ID, type QStyleGroup } from '../../../shared/qstyles.ts'
import type { Lang } from '../store/ui.ts'

const STYLE_GROUPS: [QStyleGroup, string][] = [['common', 'সব বিষয়ে'], ['bangla', 'বাংলা'], ['english1', 'English 1st Paper'], ['english2', 'English 2nd Paper'], ['science', 'গণিত ও বিজ্ঞান']]
/** a pattern row's name: its item (Cloze test, …) or its type */
const rowLabel = (r: PatternRow, lang: Lang) => { const st = r.style ? STYLE_BY_ID.get(r.style) : undefined; return st ? (lang === 'bn' ? st.bn : st.en) : typeLabel(r.type, lang) }
import { runAi, aiToQuestions, pool, PARALLEL, useProviders } from '../lib/ai.ts'
import { errorText } from '../lib/api.ts'
import { AiProgressCard, useAiProgress } from '../components/AiProgress.tsx'
import { uid, bnNum } from '../lib/util.ts'
import { PATTERNS, CHUNK, chunks, patternMarks, type PatternRow } from '../lib/boardPatterns.ts'

interface BoardState {
  patternId: string
  rows: PatternRow[]
  time: string
  className: string; subject: string; chapter: string; notes: string
  results: Question[]
  set: (p: Partial<BoardState>) => void
}
const useBoard = create<BoardState>()(persist((set) => ({
  patternId: 'ssc', rows: PATTERNS.find((p) => p.id === 'ssc')!.rows, time: PATTERNS.find((p) => p.id === 'ssc')!.time,
  className: '', subject: '', chapter: '', notes: '', results: [],
  set: (p) => set(p),
}), { name: 'questionlens-board' }))

const MAX_TOTAL = 80

export function BoardCreate() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const s = useBoard()
  const tax = useAuth((x) => x.taxonomy)
  const providers = useProviders()
  const [busy, setBusy] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [limitAsk, setLimitAsk] = useState(false)
  const [prog, pc] = useAiProgress()
  const abort = useRef<AbortController | null>(null)
  const total = s.rows.reduce((n, r) => n + r.given, 0)
  const marks = patternMarks(s.rows)
  const chapters = tax.filter((x) => x.kind === 'chapter' && tax.find((y) => y.id === x.parentId)?.name === s.subject)
  const groups = [...new Set(PATTERNS.map((p) => p.group))]
  const pattern = PATTERNS.find((p) => p.id === s.patternId)

  const pick = (id: string) => {
    const p = PATTERNS.find((x) => x.id === id)
    // a pattern made for one subject (English papers) also picks that subject, when it is in the list
    const subject = p?.subject && tax.some((x) => x.kind === 'subject' && x.name === p.subject) ? { subject: p.subject } : {}
    s.set(p ? { patternId: id, rows: p.rows.map((r) => ({ ...r })), time: p.time, ...subject } : { patternId: '' })
  }
  const setRow = (i: number, p: Partial<PatternRow>) => s.set({ patternId: '', rows: s.rows.map((r, k) => {
    if (k !== i) return r
    const n = { ...r, ...p }
    n.given = Math.max(0, Math.min(40, Math.floor(n.given) || 0))
    n.answer = Math.max(0, Math.min(n.given, Math.floor(n.answer) || 0))
    n.marks = Math.max(0, Math.min(100, Number(n.marks) || 0))
    return n
  }) })

  const run = async () => {
    const rows = s.rows.filter((r) => r.given > 0)
    if (!rows.length) return toast(t('অন্তত একটি ধরনের প্রশ্নের সংখ্যা দিন', 'Set at least one question count'), 'error')
    if (total > MAX_TOTAL) return toast(t(`একবারে সর্বোচ্চ ${uiNum(MAX_TOTAL)}টি প্রশ্ন`, `At most ${MAX_TOTAL} questions at a time`), 'error')
    if (!s.chapter.trim() && !s.subject) return toast(t('বিষয় বা অধ্যায়/টপিক দিন', 'Choose a subject or a chapter/topic'), 'error')
    setBusy(true)
    abort.current = new AbortController()
    const signal = abort.current.signal
    const job = uid() // the whole paper counts as one AI use
    const parts = rows.flatMap((r, ri) => chunks(r.given, CHUNK[r.type]).map((counts, k, all) => ({ id: `${r.style ?? r.type}${ri}-${k}`, row: r, counts, k, n: all.length })))
    pc.start([
      ...parts.map((p) => ({ id: p.id, label: `${rowLabel(p.row, lang)}${p.n > 1 ? ` (${uiNum(p.k + 1)}/${uiNum(p.n)})` : ''}: ${uiNum(p.counts.easy + p.counts.medium + p.counts.hard)}${t('টি', '')}` })),
      { id: 'arrange', label: t('প্রশ্ন সাজানো', 'Arranging the questions') },
    ])
    let ok = false
    try {
      const results = await pool(parts, PARALLEL, async (p) => {
        pc.step(p.id, 'active')
        const request = { className: s.className, subject: s.subject, chapter: s.chapter, type: p.row.type, counts: p.counts,
          ...(p.row.style ? { parts: [{ style: p.row.style, counts: p.counts }] } : {}),
          notes: [s.notes, p.row.type === 'cq' && p.n > 1 ? `এটি ${p.n} ভাগের ${p.k + 1} নম্বর ভাগ: অন্য ভাগের সাথে উদ্দীপক যেন না মেলে, ভিন্ন প্রসঙ্গ নেবে।` : ''].filter(Boolean).join('\n') }
        const { result, provider } = await runAi({ task: 'generate', request, providerId: null, job }, signal, pc.onAiFor(p.id))
        return aiToQuestions(result, { className: s.className, subject: s.subject, chapter: s.chapter }, { markAi: true, source: `AI: ${provider.name}` })
          .map((q) => ({ ...q, marks: p.row.marks, ...(p.row.style ? { style: p.row.style } : {}) }))
      })
      if (signal.aborted) throw new DOMException('stopped', 'AbortError')
      for (const [i, r] of results.entries()) if (r.status === 'rejected') pc.step(parts[i].id, 'fail', errorText(r.reason, lang))
      const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[]
      if (failed.length === results.length) throw failed[0].reason
      const qs = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      // board order: by type, as in the pattern
      const order = (q: Question) => { const k = rows.findIndex((r) => (r.style ?? r.type) === (q.style ?? q.type)); return k >= 0 ? k : rows.findIndex((r) => r.type === q.type) }
      qs.sort((a, b) => order(a) - order(b))
      pc.step('arrange', 'done', t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি`, `${qs.length} questions ready`))
      s.set({ results: qs })
      ok = !failed.length
      const valid = qs.filter((q) => q.stem.trim() || q.items.some((i) => i.text.trim()))
      if (valid.length) saveToBank(valid, { auto: true }).catch(() => {})
      toast(failed.length
        ? t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি হয়েছে; ${uiNum(failed.length)}টি অংশ হয়নি`, `${qs.length} questions made; ${failed.length} part(s) failed`)
        : t(`${uiNum(qs.length)}টি প্রশ্ন তৈরি হয়েছে`, `${qs.length} questions created`), failed.length ? 'error' : 'success')
    } catch (e) {
      if ((e as Error).name !== 'AbortError' && !signal.aborted) { const m = errorText(e, lang); toast(m, 'error'); pc.log(m, 'warn') }
    } finally {
      setBusy(false)
      if (ok) setTimeout(pc.end, 1500)
      else if (signal.aborted) pc.end()
    }
  }

  /** A new paper with the right "answer any N", full marks and time; the open paper is kept in the saved list. */
  const place = async (dropOpen = false) => {
    const valid = s.results.filter((q) => q.stem.trim() || q.items.some((i) => i.text.trim()))
    if (!valid.length) return
    setPlacing(true)
    try {
      // the open paper goes to the saved list; if the plan cannot save it, ask first
      if (!dropOpen && (await keepOpenPaper()) === 'limit') return setLimitAsk(true)
      // these were saved to the bank when they were made; this save is not the teacher's review, so nothing is learned
      await saveToBank(valid, { auto: true })
      const cur = usePaper.getState()
      const have = new Set(valid.flatMap((q) => [q.type, q.style ?? '']))
      const answerAny: Record<string, number> = {}
      for (const r of s.rows) { const key = r.style ?? r.type; if (have.has(key) && r.answer > 0 && r.answer < r.given) answerAny[key] = r.answer }
      const num = (n: number | string) => (lang === 'bn' ? bnNum(n) : String(n))
      cur.set({
        id: newPaperId(), title: '', questions: valid, texts: {}, styles: {},
        header: { ...cur.header, className: s.className, subject: s.subject, time: s.time, fullMarks: num(marks), setCode: '' },
        settings: { ...DEFAULT_SETTINGS, ...cur.settings, groupByType: true, answerAny },
      })
      s.set({ results: [] }) // they are in the bank and the paper now
      toast(t('প্রশ্নপত্র তৈরি — আগের প্রশ্নপত্রটি "সংরক্ষিত" তালিকায় আছে', 'Paper ready — the previous one is in the saved list'))
      go('paper')
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setPlacing(false) }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[440px_minmax(0,1fr)]">
      <Card className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto">
        <div className="space-y-4 p-4">
          <Field label={t('প্যাটার্ন', 'Pattern')}>{(id) => (
            <Select id={id} value={s.patternId} onChange={(e) => pick(e.target.value)}>
              {groups.map((g) => <optgroup key={g} label={g}>{PATTERNS.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
              <option value="">{t('নিজের মতো (কাস্টম)', 'Custom')}</option>
            </Select>)}</Field>
          {pattern?.note && <p className="text-xs text-slate-500">{pattern.note}</p>}

          <div className="space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_3.6rem_3.6rem_3.6rem_2rem] items-end gap-1.5 text-xs font-medium text-slate-500">
              <span>{t('ধরন', 'Type')}</span><span>{t('প্রশ্ন', 'Given')}</span><span>{t('উত্তর', 'Answer')}</span><span>{t('নম্বর', 'Marks')}</span><span />
            </div>
            {s.rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_3.6rem_3.6rem_3.6rem_2rem] items-center gap-1.5">
                <Select aria-label={t('ধরন', 'Type')} value={r.style ?? r.type} onChange={(e) => {
                  const v = e.target.value
                  // the six plain types stay plain; any other kind keeps its name and default marks
                  if ((Q_TYPES as string[]).includes(v)) return setRow(i, { type: v as QType, style: undefined })
                  const st = STYLE_BY_ID.get(v)
                  if (st) setRow(i, { type: st.base, style: st.id, marks: st.marks })
                }}>
                  <optgroup label={t('সাধারণ ধরন', 'Basic types')}>{Q_TYPES.map((ty) => <option key={ty} value={ty}>{typeLabel(ty, lang)}</option>)}</optgroup>
                  {STYLE_GROUPS.map(([g, name]) => <optgroup key={g} label={name}>{Q_STYLES.filter((x) => x.group === g && !(Q_TYPES as string[]).includes(x.id)).map((x) => <option key={x.id} value={x.id}>{lang === 'bn' ? x.bn : x.en}</option>)}</optgroup>)}
                </Select>
                <Input aria-label={t('কয়টি প্রশ্ন থাকবে', 'Questions given')} type="number" min={0} max={40} value={r.given} onChange={(e) => setRow(i, { given: Number(e.target.value), answer: r.answer === r.given ? Number(e.target.value) : r.answer })} />
                <Input aria-label={t('কয়টির উত্তর দিতে হবে', 'Questions to answer')} type="number" min={0} max={r.given} value={r.answer} onChange={(e) => setRow(i, { answer: Number(e.target.value) })} />
                <Input aria-label={t('প্রতিটির নম্বর', 'Marks each')} type="number" min={0} step="0.5" value={r.marks} onChange={(e) => setRow(i, { marks: Number(e.target.value) })} />
                <IconButton label={t('সারি মুছুন', 'Remove row')} onClick={() => s.set({ patternId: '', rows: s.rows.filter((_, k) => k !== i) })}><Trash2 className="size-4" /></IconButton>
              </div>
            ))}
            <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => s.set({ patternId: '', rows: [...s.rows, { type: 'short', given: 5, answer: 5, marks: 2 }] })}>{t('ধরন যোগ করুন', 'Add a type')}</Button>
            <p className={cx('text-sm', total > MAX_TOTAL && 'font-medium text-red-600')}>{t(`মোট ${uiNum(total)}টি প্রশ্ন · পূর্ণমান ${uiNum(marks)}`, `${total} questions · full marks ${marks}`)}</p>
            <p className="flex gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 size-3.5 shrink-0" />{t('"উত্তর" = শিক্ষার্থী কয়টির উত্তর দেবে (যেমন ৮টি থেকে ৫টি)। প্যাটার্ন আনুমানিক — আপনার বোর্ড/প্রতিষ্ঠানের সর্বশেষ নিয়ম মিলিয়ে বদলে নিন।', '"Answer" = how many students answer (e.g. 5 of 8). Patterns are a guide — match them to your board’s latest rules.')}</p>
          </div>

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
          <Field label={t('অধ্যায় / টপিক (একাধিক হলে কমা দিন)', 'Chapters / topics (comma separated)')}>{(id) => (
            <><Input id={id} list="board-ch" value={s.chapter} onChange={(e) => s.set({ chapter: e.target.value })} placeholder={t('খালি রাখলে পুরো বই', 'Empty = whole book')} />
              <datalist id="board-ch">{chapters.map((c) => <option key={c.id} value={c.name} />)}</datalist></>)}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('সময়', 'Time')}>{(id) => <Input id={id} value={s.time} onChange={(e) => s.set({ time: e.target.value })} />}</Field>
            <Field label={t('পূর্ণমান', 'Full marks')}>{(id) => <Input id={id} value={uiNum(marks)} readOnly className="bg-slate-50 dark:bg-slate-800" />}</Field>
          </div>
          <Field label={t('অতিরিক্ত নির্দেশনা', 'Extra instructions')}>{(id) => <Textarea id={id} value={s.notes} onChange={(e) => s.set({ notes: e.target.value })} placeholder={t('যেমন: অর্ধবার্ষিক পরীক্ষার মান', 'e.g. Half-yearly exam level')} />}</Field>
          {!providers.length && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t('AI এখনো চালু করা হয়নি।', 'AI is not available yet.')}</p>}
          {busy
            ? <Button variant="danger" className="w-full" icon={<Square className="size-4" />} onClick={() => abort.current?.abort()}>{t('থামান', 'Stop')}</Button>
            : <Button variant="primary" className="w-full" icon={<Wand2 className="size-4" />} disabled={!providers.length} onClick={run}>{t('পুরো প্রশ্নপত্রের প্রশ্ন তৈরি করুন', 'Create the whole paper')}</Button>}
        </div>
      </Card>

      <div className="min-w-0 space-y-4">
        {prog && <AiProgressCard p={prog} onClose={busy ? undefined : pc.end} />}
        {prog && !s.results.length ? null : !s.results.length ? (
          <Card><Empty icon={<Layers className="size-5" />} title={t('বোর্ডের মতো পূর্ণ প্রশ্নপত্র', 'A full board-style paper')} text={t('প্যাটার্ন বাছুন বা নিজের মতো সারি বানান — বহুনির্বাচনি, সৃজনশীল, সংক্ষিপ্ত সব একসাথে তৈরি হবে, "যেকোনো N টির উত্তর" সহ।', 'Pick a pattern or make your own rows — MCQ, creative and short questions are made together, with "answer any N".')} /></Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-500/30 bg-brand-50 p-4 dark:bg-brand-500/10">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t('প্রশ্নপত্রে বসান', 'Put it on a paper')}</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">{t(`${uiNum(s.results.length)}টি প্রশ্ন দিয়ে নতুন প্রশ্নপত্র হবে — পূর্ণমান ${uiNum(marks)}, সময় ${s.time}, "যেকোনো N টির উত্তর" বসানো থাকবে।`, `A new paper with ${s.results.length} questions — full marks ${marks}, time ${s.time}, with "answer any N" set.`)}</p>
              </div>
              <Button variant="primary" className="!h-11 px-5 text-base" icon={<FileText className="size-5" />} loading={placing} disabled={busy} onClick={() => place()}>{t('প্রশ্নপত্র বানান', 'Make paper')}</Button>
            </div>
            <div className="flex justify-end"><Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => s.set({ results: [] })}>{t('তালিকা খালি করুন', 'Clear list')}</Button></div>
            <QuestionList questions={s.results} onChange={(qs) => s.set({ results: qs })} />
            <Confirm open={limitAsk} onClose={() => setLimitAsk(false)} danger onConfirm={() => { setLimitAsk(false); place(true) }}
              title={t('খোলা প্রশ্নপত্রটি সংরক্ষণ হবে না', 'The open paper will not be saved')}
              text={t('আপনার প্ল্যানে আর প্রশ্নপত্র সংরক্ষণ করা যায় না। এগোলে এখন খোলা প্রশ্নপত্রটি হারিয়ে যাবে। চাইলে আগে সেটি Word/PDF নামিয়ে রাখুন, অথবা পুরনো একটি মুছুন।', 'Your plan cannot save more papers. If you go on, the paper open now is lost. Download it first, or delete an old one.')}
              confirmLabel={t('না রেখেই বানান', 'Make it anyway')} cancelLabel={t('বাতিল', 'Cancel')} />
          </>
        )}
      </div>
    </div>
  )
}
