import { useEffect, useRef, useState } from 'react'
import { Plus, Save, Tags, FileText } from 'lucide-react'
import type { Question } from '../../../shared/types.ts'
import { QuestionEditor, MetaFields, newQuestion, mergeQuestions } from './QuestionEditor.tsx'
import { ImproveModal } from './ImproveModal.tsx'
import { Button, Card, toast } from './ui.tsx'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { addToPaper } from '../store/paper.ts'
import { uid } from '../lib/util.ts'

/** Saves to the bank. Sharing follows the teacher's account setting (on unless they turned it off). */
export async function saveToBank(qs: Question[], opts: { auto?: boolean } = {}) {
  const r = await api<{ rewarded?: number }>('/questions', { body: { questions: qs, ...opts } })
  noteReward(r?.rewarded)
}

/** Shared AI questions earned credits (5 AI uses = 1): say so and let the shown credit count reload. */
export function noteReward(n: number | undefined) {
  if (!n || n <= 0) return
  toast(useUi.getState().lang === 'bn' ? `প্রশ্ন শেয়ার করায় ${uiNum(n)} ক্রেডিট পেয়েছেন` : `You earned ${n} credit${n > 1 ? 's' : ''} for sharing questions`)
  window.dispatchEvent(new Event('ql-credits'))
}

/** Editable list of questions with bulk meta, save to bank and add to paper. */
export function QuestionList({ questions, onChange, aiIds, onSaved, emptyHint }: { questions: Question[]; onChange: (qs: Question[]) => void; aiIds?: Set<string>; onSaved?: () => void; emptyHint?: string }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [bulk, setBulk] = useState<Question['meta']>({ className: '', subject: '', chapter: '', difficulty: '', tags: [] })
  const [saving, setSaving] = useState(false)
  const [improve, setImprove] = useState<Question | null>(null)

  // Questions the teacher makes or changes go to the bank by themselves (shared unless turned off
  // in the account page): a short pause after the last change, only the ones that changed.
  const sent = useRef<Map<string, string> | null>(null)
  if (!sent.current) sent.current = new Map(questions.map((q) => [q.id, JSON.stringify(q)]))
  useEffect(() => {
    const id = setTimeout(() => {
      const changed = questions.filter((q) => (q.stem.trim() || q.items.some((i) => i.text.trim())) && sent.current!.get(q.id) !== JSON.stringify(q))
      if (!changed.length) return
      saveToBank(changed, { auto: true }).then(() => { for (const q of changed) sent.current!.set(q.id, JSON.stringify(q)) }, () => {})
    }, 2500)
    return () => clearTimeout(id)
  }, [questions])

  const update = (i: number, q: Question) => onChange(questions.map((x, k) => (k === i ? q : x)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= questions.length) return
    const list = [...questions]; [list[i], list[j]] = [list[j], list[i]]; onChange(list)
  }
  const applyBulk = () => {
    onChange(questions.map((q) => ({
      ...q,
      meta: {
        ...q.meta,
        ...(bulk.className ? { className: bulk.className } : {}),
        ...(bulk.subject ? { subject: bulk.subject } : {}),
        ...(bulk.chapter ? { chapter: bulk.chapter } : {}),
        ...(bulk.difficulty ? { difficulty: bulk.difficulty } : {}),
      },
    })))
    toast(t('সব প্রশ্নে প্রয়োগ হয়েছে', 'Applied to all questions'))
  }
  const save = async () => {
    const valid = questions.filter((q) => q.stem.trim() || q.items.some((i) => i.text.trim()))
    if (!valid.length) return toast(t('সংরক্ষণের মতো কোনো প্রশ্ন নেই', 'No questions to save'), 'error')
    setSaving(true)
    try {
      await saveToBank(valid)
      // saved once: a later save must not count as a new AI result again
      if (questions.some((q) => q.aiOriginal)) onChange(questions.map(({ aiOriginal: _a, ...q }) => q))
      const noAns = valid.filter((q) => q.type === 'mcq' && !q.items.some((i) => i.id === q.answer)).length
      toast(t(`${uiNum(valid.length)}টি প্রশ্ন ব্যাংকে সংরক্ষিত হয়েছে`, `${valid.length} questions saved to the bank`))
      if (noAns) toast(t(`${uiNum(noAns)}টি MCQ-তে সঠিক উত্তর বাছাই করা নেই — উত্তরমালায় ফাঁকা থাকবে`, `${noAns} MCQs have no correct answer chosen — the answer key will be blank`), 'info')
      onSaved?.()
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setSaving(false) }
  }

  return (
    <div className="space-y-4">
      <Card title={<span className="flex items-center gap-2"><Tags className="size-4.5 text-slate-400" />{t('সব প্রশ্নে একসাথে', 'For all questions')}</span>}>
        <div className="space-y-3 p-4">
          {(() => {
            const n = questions.filter((q) => !q.meta.className || !q.meta.subject).length
            return n > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t(`${uiNum(n)}টি প্রশ্নে শ্রেণি বা বিষয় নেই। নিচে বেছে "সবগুলোতে প্রয়োগ করুন" চাপুন, না হলে ব্যাংকের ফিল্টারে এগুলো পাওয়া যাবে না।`, `${n} questions have no class or subject. Pick them below and press "Apply to all", or the bank filters will not find them.`)}</p>
          })()}
          <MetaFields meta={bulk} onChange={setBulk} />
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={applyBulk}>{t('সবগুলোতে প্রয়োগ করুন', 'Apply to all')}</Button>
            <div className="ml-auto flex flex-wrap items-center gap-3">
              <Button size="sm" icon={<FileText className="size-4" />} onClick={() => { const n = addToPaper(questions); toast(n ? t(`${uiNum(n)}টি প্রশ্ন প্রশ্নপত্রে যোগ হয়েছে`, `${n} questions added to the paper`) : t('এগুলো আগে থেকেই প্রশ্নপত্রে আছে', 'These are already on the paper'), n ? 'success' : 'info') }}>{t('প্রশ্নপত্রে যোগ', 'Add to paper')}</Button>
              <Button size="sm" variant="primary" icon={<Save className="size-4" />} loading={saving} onClick={save}>{t('ব্যাংকে সংরক্ষণ', 'Save to bank')}</Button>
            </div>
          </div>
        </div>
      </Card>

      {questions.length === 0 && emptyHint && <p className="py-6 text-center text-slate-500">{emptyHint}</p>}
      {questions.map((q, i) => (
        <QuestionEditor key={q.id} q={q} index={i} onChange={(nq) => update(i, nq)} aiBadge={aiIds?.has(q.id) || !!q.aiOriginal}
          actions={{
            onUp: i > 0 ? () => move(i, -1) : undefined,
            onDown: i < questions.length - 1 ? () => move(i, 1) : undefined,
            onDuplicate: () => onChange([...questions.slice(0, i + 1), { ...q, id: uid(), items: q.items.map((it) => ({ ...it, id: uid() })), answer: '' }, ...questions.slice(i + 1)]),
            onDelete: () => { const before = questions; onChange(questions.filter((_, k) => k !== i)); toast(t('প্রশ্নটি মুছে ফেলা হয়েছে', 'Question deleted'), 'info', { label: t('ফেরান', 'Undo'), run: () => onChange(before) }) },
            onMergeNext: i < questions.length - 1 ? () => onChange([...questions.slice(0, i), mergeQuestions(q, questions[i + 1]), ...questions.slice(i + 2)]) : undefined,
            onImprove: () => setImprove(q),
          }} />
      ))}
      <Button icon={<Plus className="size-4" />} onClick={() => onChange([...questions, newQuestion('short', questions[questions.length - 1]?.meta)])} className="w-full border-dashed">
        {t('নতুন প্রশ্ন যোগ করুন', 'Add a question')}
      </Button>
      {improve && (
        <ImproveModal q={improve} onClose={() => setImprove(null)}
          onReplace={(nq) => onChange(questions.map((x) => (x.id === nq.id ? nq : x)))}
          onAdd={(qs) => { const i = questions.findIndex((x) => x.id === improve.id); onChange([...questions.slice(0, i + 1), ...qs, ...questions.slice(i + 1)]) }} />
      )}
    </div>
  )
}
