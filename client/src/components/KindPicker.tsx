// Choose one or more kinds of question, each with its own easy / medium / hard counts. "Add a type"
// opens a searchable list: the kinds for the chosen subject first, then the rest.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Search, X, Check } from 'lucide-react'
import { Q_STYLES, STYLE_BY_ID, subjectGroup, type QStyleGroup } from '../../../shared/qstyles.ts'
import type { GenerateRequest } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { diffLabel } from '../lib/labels.ts'
import { cx } from './ui.tsx'

type Part = NonNullable<GenerateRequest['parts']>[number]
const LEVELS = ['easy', 'medium', 'hard'] as const
const LEVEL_CLS = {
  easy: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/5',
  medium: 'border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/5',
  hard: 'border-red-200 bg-red-50/70 dark:border-red-500/30 dark:bg-red-500/5',
}

export function KindPicker({ parts, subject, onChange }: { parts: Part[]; subject: string; onChange: (p: Part[]) => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [open, setOpen] = useState(false)
  const total = parts.reduce((a, p) => a + p.counts.easy + p.counts.medium + p.counts.hard, 0)
  const setCount = (i: number, k: (typeof LEVELS)[number], v: number) => onChange(parts.map((p, j) => (j === i ? { ...p, counts: { ...p.counts, [k]: Math.max(0, Math.min(40, v)) } } : p)))
  const add = (style: string) => { if (!parts.some((p) => p.style === style)) onChange([...parts, { style, counts: { easy: 1, medium: 1, hard: 0 } }]) }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium">{t('প্রশ্নের ধরন ও সংখ্যা', 'Question types and counts')}</p>
        <p className={cx('text-xs', total > 40 ? 'font-semibold text-red-600' : 'text-slate-500')}>{t(`মোট ${uiNum(total)}টি`, `${total} in total`)}{total > 40 && t(' — সর্বোচ্চ ৪০', ' — at most 40')}</p>
      </div>
      {parts.map((p, i) => {
        const st = STYLE_BY_ID.get(p.style)
        return (
          <div key={p.style} className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
            <div className="mb-2 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{st ? (lang === 'bn' ? st.bn : st.en) : p.style}</span>
              <button type="button" onClick={() => onChange(parts.filter((_, j) => j !== i))} aria-label={t('এই ধরন বাদ দিন', 'Remove this type')} title={t('বাদ দিন', 'Remove')}
                className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"><X className="size-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {LEVELS.map((k) => (
                <label key={k} className={cx('flex items-center justify-between gap-1 rounded-lg border px-2 py-1', LEVEL_CLS[k])}>
                  <span className="text-xs font-medium">{diffLabel(k, lang)}</span>
                  <input type="number" min={0} max={40} value={p.counts[k]} onChange={(e) => setCount(i, k, Number(e.target.value) || 0)}
                    aria-label={`${st?.bn ?? p.style} — ${diffLabel(k, lang)}`} className="h-7 w-11 rounded-md border border-slate-300 bg-white px-1 text-center text-sm tabular-nums dark:border-slate-600 dark:bg-slate-900" />
                </label>
              ))}
            </div>
          </div>
        )
      })}
      <div className="relative">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-brand-300 text-sm font-semibold text-brand-700 hover:border-brand-500 hover:bg-brand-50 dark:border-brand-500/40 dark:text-brand-200 dark:hover:bg-brand-500/10">
          <Plus className="size-4" />{parts.length ? t('আরেকটি ধরন যোগ করুন', 'Add another type') : t('প্রশ্নের ধরন বাছুন', 'Choose a question type')}
        </button>
        {open && <KindSearch subject={subject} chosen={parts.map((p) => p.style)} onPick={(id) => { add(id); setOpen(false) }} onClose={() => setOpen(false)} />}
      </div>
    </div>
  )
}

function KindSearch({ subject, chosen, onPick, onClose }: { subject: string; chosen: string[]; onPick: (id: string) => void; onClose: () => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) }
  }, [onClose])
  const NAMES: Record<QStyleGroup, string> = { common: t('সব বিষয়ে', 'All subjects'), bangla: t('বাংলা', 'Bangla'), english1: 'English 1st Paper', english2: 'English 2nd Paper', science: t('গণিত ও বিজ্ঞান', 'Maths and science') }
  const groups = useMemo(() => {
    const first = subjectGroup(subject)
    const order: QStyleGroup[] = first ? [first, ...(first === 'english1' ? ['english2'] as QStyleGroup[] : first === 'english2' ? ['english1'] as QStyleGroup[] : []), ...(['common', 'bangla', 'english1', 'english2', 'science'] as QStyleGroup[]).filter((g) => g !== first && !(first.startsWith('english') && g.startsWith('english')))] : ['common', 'bangla', 'english1', 'english2', 'science']
    const needle = q.trim().toLowerCase()
    return order.map((g) => ({
      g, title: g === first ? `${NAMES[g]} — ${t('এই বিষয়ের জন্য', 'for this subject')}` : NAMES[g],
      list: Q_STYLES.filter((x) => x.group === g && (!needle || x.bn.toLowerCase().includes(needle) || x.en.toLowerCase().includes(needle) || x.id.includes(needle))),
    })).filter((x) => x.list.length)
  }, [q, subject, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={box} className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
      <div className="relative border-b border-slate-100 p-2 dark:border-slate-800">
        <Search className="pointer-events-none absolute left-4.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ধরন খুঁজুন — যেমন: সৃজনশীল, Cloze, সমাস', 'Search — e.g. creative, cloze, samas')}
          aria-label={t('প্রশ্নের ধরন খুঁজুন', 'Search question types')}
          onKeyDown={(e) => { if (e.key === 'Enter') { const f = groups[0]?.list.find((x) => !chosen.includes(x.id)); if (f) onPick(f.id) } }}
          className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-slate-600 dark:bg-slate-950" />
      </div>
      <div className="max-h-80 overflow-y-auto p-1.5">
        {groups.length === 0 && <p className="px-3 py-6 text-center text-sm text-slate-500">{t('এই নামে কোনো ধরন নেই', 'No type with that name')}</p>}
        {groups.map(({ g, title, list }) => (
          <div key={g} className="mb-1">
            <p className="sticky top-0 bg-white px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900">{title}</p>
            {list.map((x) => {
              const on = chosen.includes(x.id)
              return (
                <button key={x.id} type="button" disabled={on} onClick={() => onPick(x.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-brand-50 disabled:opacity-50 disabled:hover:bg-transparent dark:hover:bg-brand-500/10">
                  <span className="min-w-0 flex-1">{lang === 'bn' ? x.bn : x.en}</span>
                  {on ? <Check className="size-4 text-brand-600" /> : <span className="text-xs text-slate-400">{t(`${uiNum(x.marks)} নম্বর`, `${x.marks} marks`)}</span>}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
