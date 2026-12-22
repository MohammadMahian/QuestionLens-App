import { useState } from 'react'
import { ArrowUp, ArrowDown, Copy, Trash2, Merge, Plus, X, Wand2, CheckCircle2, Circle, Sigma } from 'lucide-react'
import { DEFAULT_MARKS, Q_TYPES, type Difficulty, type Question, type QType, type QItem } from '../../../shared/types.ts'
import { Badge, Button, IconButton, Input, Select, Textarea, cx } from './ui.tsx'
import { typeLabel, qLabel, diffLabel, DIFF_COLOR } from '../lib/labels.ts'
import { useT, useUi } from '../store/ui.ts'
import { useAuth, isMixedSubject } from '../store/auth.ts'
import { BN_LETTERS, uid } from '../lib/util.ts'
import { MathText } from './MathText.tsx'
import { cqPartMarks } from '../../../shared/qstyles.ts'
import { Figure } from './Figure.tsx'

export interface EditorActions {
  onUp?: () => void
  onDown?: () => void
  onDuplicate?: () => void
  onDelete?: () => void
  onMergeNext?: () => void
  onImprove?: () => void
}

/** Change type without losing text. */
export function changeType(q: Question, type: QType): Question {
  let items = q.items
  if (type === 'mcq' && items.length < 4) items = [...items, ...Array.from({ length: 4 - items.length }, () => ({ id: uid(), text: '' }))]
  if (type === 'cq' && items.length === 0) items = cqPartMarks(q.meta.subject).map((m) => ({ id: uid(), text: '', marks: m }))
  let stem = q.stem
  if (type !== 'mcq' && type !== 'cq' && items.some((i) => i.text)) {
    stem = [stem, ...items.filter((i) => i.text).map((i, k) => `${BN_LETTERS[k]}. ${i.text}`)].join('\n')
    items = []
  }
  const partSum = type === 'cq' ? items.reduce((s, i) => s + (i.marks ?? 0), 0) : 0
  return { ...q, type, style: undefined, stem, items, marks: partSum || DEFAULT_MARKS[type], answer: type === 'mcq' ? '' : q.type === 'mcq' ? '' : q.answer }
}

export function MetaFields({ meta, onChange, compact }: { meta: Question['meta']; onChange: (m: Question['meta']) => void; compact?: boolean }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const tax = useAuth((s) => s.taxonomy)
  const classes = tax.filter((x) => x.kind === 'class')
  const subjects = tax.filter((x) => x.kind === 'subject')
  const chapters = tax.filter((x) => x.kind === 'chapter' && subjects.find((s) => s.id === x.parentId)?.name === meta.subject)
  const listId = `ch-${meta.subject}`
  return (
    <div className={cx('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4')}>
      <Select aria-label={t('শ্রেণি', 'Class')} value={meta.className} onChange={(e) => onChange({ ...meta, className: e.target.value })}>
        <option value="">{t('শ্রেণি', 'Class')}</option>
        {classes.map((c) => <option key={c.id}>{c.name}</option>)}
        {meta.className && !classes.some((c) => c.name === meta.className) && <option>{meta.className}</option>}
      </Select>
      <Select aria-label={t('বিষয়', 'Subject')} value={meta.subject} onChange={(e) => onChange({ ...meta, subject: e.target.value })}>
        <option value="">{t('বিষয়', 'Subject')}</option>
        {subjects.map((c) => <option key={c.id}>{c.name}</option>)}
        {meta.subject && !subjects.some((c) => c.name === meta.subject) && <option>{meta.subject}</option>}
      </Select>
      <Input aria-label={t('অধ্যায়', 'Chapter')} placeholder={t('অধ্যায়', 'Chapter')} list={listId} value={meta.chapter} onChange={(e) => onChange({ ...meta, chapter: e.target.value })} />
      <datalist id={listId}>{chapters.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <Select aria-label={t('কাঠিন্য', 'Difficulty')} value={meta.difficulty} onChange={(e) => onChange({ ...meta, difficulty: e.target.value as Difficulty })}>
        {(['', 'easy', 'medium', 'hard'] as Difficulty[]).map((d) => <option key={d} value={d}>{d ? diffLabel(d, lang) : t('কাঠিন্য', 'Difficulty')}</option>)}
      </Select>
    </div>
  )
}

export function QuestionEditor({ q, index, onChange, actions, aiBadge }: { q: Question; index: number; onChange: (q: Question) => void; actions?: EditorActions; aiBadge?: boolean }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [preview, setPreview] = useState(false)
  const set = (patch: Partial<Question>) => onChange({ ...q, ...patch, updatedAt: Date.now() })
  const setItem = (id: string, patch: Partial<QItem>) => {
    const items = q.items.map((i) => (i.id === id ? { ...i, ...patch } : i))
    const partSum = q.type === 'cq' ? items.reduce((s, i) => s + (i.marks ?? 0), 0) : 0
    set({ items, ...(partSum ? { marks: partSum } : {}) })
  }
  const hasItems = q.type === 'mcq' || q.type === 'cq'
  const mixed = q.mixed ?? isMixedSubject(q.meta.subject)

  return (
    <article className="rounded-xl border border-slate-200 bg-white shadow-sm animate-pop dark:border-slate-800 dark:bg-slate-900">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
        <span className="grid size-7 place-items-center rounded-md bg-slate-100 text-sm font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{index + 1}</span>
        <Select aria-label={t('প্রশ্নের ধরন', 'Question type')} className="!h-8 !w-auto text-sm" value={q.type} onChange={(e) => onChange(changeType(q, e.target.value as QType))}>
          {Q_TYPES.map((ty) => <option key={ty} value={ty}>{typeLabel(ty, lang)}</option>)}
        </Select>
        {q.style && <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-100">{qLabel(q, lang)}</span>}
        <label className="flex items-center gap-1 text-sm text-slate-500">
          {t('নম্বর', 'Marks')}
          <Input type="number" min={0} step={0.5} className="!h-8 w-16 text-sm" value={q.marks} onChange={(e) => set({ marks: Number(e.target.value) })} disabled={q.type === 'cq' && q.items.some((i) => i.marks)} />
        </label>
        {q.meta.difficulty && <Badge color={DIFF_COLOR[q.meta.difficulty]}>{diffLabel(q.meta.difficulty, lang)}</Badge>}
        {aiBadge && <Badge color="brand">AI</Badge>}
        <button type="button" aria-pressed={mixed} onClick={() => set({ mixed: !mixed })} title={t('মিশ্র ফরমেট: সমীকরণে ইংরেজি সংখ্যা', 'Mixed format: English digits in equations')}
          className={cx('flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium sm:px-1.5 sm:py-0.5', mixed ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'text-slate-400 hover:text-slate-600')}>
          <Sigma className="size-3.5" />{t('মিশ্র', 'Mixed')}
        </button>
        <div className="ml-auto flex items-center">
          <button type="button" onClick={() => setPreview(!preview)} className="mr-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            {preview ? t('এডিট', 'Edit') : t('প্রিভিউ', 'Preview')}
          </button>
          {actions?.onImprove && <IconButton label={t('AI দিয়ে উন্নত করুন', 'Improve with AI')} onClick={actions.onImprove}><Wand2 className="size-4" /></IconButton>}
          {actions?.onUp && <IconButton label={t('উপরে', 'Move up')} onClick={actions.onUp}><ArrowUp className="size-4" /></IconButton>}
          {actions?.onDown && <IconButton label={t('নিচে', 'Move down')} onClick={actions.onDown}><ArrowDown className="size-4" /></IconButton>}
          {actions?.onMergeNext && <IconButton label={t('পরের প্রশ্নের সাথে যুক্ত করুন', 'Merge with next')} onClick={actions.onMergeNext}><Merge className="size-4" /></IconButton>}
          {actions?.onDuplicate && <IconButton label={t('কপি', 'Duplicate')} onClick={actions.onDuplicate}><Copy className="size-4" /></IconButton>}
          {actions?.onDelete && <IconButton label={t('মুছুন', 'Delete')} onClick={actions.onDelete} className="hover:!text-red-600"><Trash2 className="size-4" /></IconButton>}
        </div>
      </header>

      <div className="space-y-3 p-3">
        {preview ? (
          <div className="space-y-1 rounded-lg bg-slate-50 p-3 font-[Noto_Serif_Bengali] dark:bg-slate-950">
            <MathText text={q.stem} mixed={mixed} block />
            {q.figure && <Figure svg={q.figure} />}
            {q.items.map((it, k) => (
              <div key={it.id} className="flex gap-2">
                <span>{BN_LETTERS[k]}.</span><MathText text={it.text} mixed={mixed} />
                {q.type === 'cq' && it.marks ? <span className="ml-auto">{it.marks}</span> : null}
              </div>
            ))}
          </div>
        ) : (
          <>
            <Textarea aria-label={q.type === 'cq' ? t('উদ্দীপক', 'Stimulus') : t('প্রশ্ন', 'Question')}
              placeholder={q.type === 'cq' ? t('উদ্দীপক লিখুন…', 'Write the stimulus…') : t('প্রশ্ন লিখুন…', 'Write the question…')}
              value={q.stem} onChange={(e) => set({ stem: e.target.value })} />
            {q.figure && (
              <div className="flex items-start gap-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                <Figure svg={q.figure} className="!mx-0 max-w-[60mm] bg-white" />
                <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" />} onClick={() => set({ figure: undefined })}>{t('চিত্র সরান', 'Remove figure')}</Button>
              </div>
            )}
            {hasItems && (
              <div className="space-y-2">
                {q.items.map((it, k) => (
                  <div key={it.id} className="flex items-start gap-2">
                    {q.type === 'mcq' ? (
                      <button type="button" onClick={() => set({ answer: q.answer === it.id ? '' : it.id })} aria-pressed={q.answer === it.id}
                        title={t('সঠিক উত্তর হিসেবে চিহ্নিত করুন', 'Mark as correct answer')}
                        className={cx('mt-2 flex shrink-0 items-center gap-1 text-sm font-medium', q.answer === it.id ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-600')}>
                        {q.answer === it.id ? <CheckCircle2 className="size-5" /> : <Circle className="size-5" />}
                        <span className="w-4 text-slate-700 dark:text-slate-300">{BN_LETTERS[k]}</span>
                      </button>
                    ) : <span className="mt-2 w-5 shrink-0 text-sm font-medium text-slate-600">{BN_LETTERS[k]}.</span>}
                    <Textarea aria-label={`${BN_LETTERS[k]}`} value={it.text} onChange={(e) => setItem(it.id, { text: e.target.value })} className="min-w-0 flex-1" />
                    {q.type === 'cq' && (
                      <Input type="number" min={0} aria-label={t('অংশের নম্বর', 'Part marks')} className="!w-16 shrink-0" value={it.marks ?? ''}
                        onChange={(e) => setItem(it.id, { marks: e.target.value === '' ? undefined : Number(e.target.value) })} />
                    )}
                    <IconButton label={t('অপশন মুছুন', 'Remove')} className="mt-1" onClick={() => set({ items: q.items.filter((x) => x.id !== it.id), answer: q.answer === it.id ? '' : q.answer })}><X className="size-4" /></IconButton>
                  </div>
                ))}
                {q.items.length < 6 && (
                  <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => set({ items: [...q.items, { id: uid(), text: '', ...(q.type === 'cq' ? { marks: 1 } : {}) }] })}>
                    {q.type === 'mcq' ? t('অপশন যোগ', 'Add option') : t('অংশ যোগ', 'Add part')}
                  </Button>
                )}
              </div>
            )}
            {q.type !== 'mcq' && (
              <Textarea aria-label={t('উত্তর', 'Answer')} placeholder={t('উত্তর (ঐচ্ছিক)', 'Answer (optional)')} value={q.answer} onChange={(e) => set({ answer: e.target.value })} className="text-sm" />
            )}
          </>
        )}
        <MetaFields meta={q.meta} onChange={(meta) => set({ meta })} compact />
      </div>
    </article>
  )
}

export function newQuestion(type: QType = 'short', meta?: Partial<Question['meta']>): Question {
  const now = Date.now()
  return changeType({
    id: uid(), type, stem: '', items: [], answer: '', marks: DEFAULT_MARKS[type],
    meta: { className: '', subject: '', chapter: '', difficulty: '', tags: [], ...meta }, createdAt: now, updatedAt: now,
  }, type)
}

/** Merge question b into a (used by "merge with next"). */
export function mergeQuestions(a: Question, b: Question): Question {
  return { ...a, stem: [a.stem, b.stem].filter(Boolean).join('\n'), items: [...a.items, ...b.items], updatedAt: Date.now() }
}
