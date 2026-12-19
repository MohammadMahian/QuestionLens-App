import { useState } from 'react'
import { Wand2, Copy, CheckCheck, SpellCheck } from 'lucide-react'
import type { ImproveAction, Question } from '../../../shared/types.ts'
import { Modal, Button, Textarea, toast, cx } from './ui.tsx'
import { useT, useUi } from '../store/ui.ts'
import { runAi, aiToQuestions } from '../lib/ai.ts'
import { errorText } from '../lib/api.ts'
import { MathText } from './MathText.tsx'
import { isMixedSubject } from '../store/auth.ts'
import { BN_LETTERS } from '../lib/util.ts'
import { AiProgressCard, useAiProgress } from './AiProgress.tsx'

/** AI: make similar questions, answer it, or fix mistakes. */
export function ImproveModal({ q, onClose, onReplace, onAdd }: { q: Question; onClose: () => void; onReplace: (q: Question) => void; onAdd: (qs: Question[]) => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [action, setAction] = useState<ImproveAction>('similar')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<Question[] | null>(null)
  const [prog, pc] = useAiProgress()

  const run = async () => {
    setBusy(true); setOut(null)
    pc.start([{ id: 'ai', label: t('AI কাজ করছে', 'The AI is working') }, { id: 'arrange', label: t('ফলাফল সাজানো', 'Arranging the result') }])
    try {
      const { result } = await runAi({ task: 'improve', question: q, action, note }, undefined, pc.onAi)
      const qs = aiToQuestions(result, q.meta, { markAi: true })
      if (!qs.length) throw new Error(t('AI কোনো প্রশ্ন দেয়নি', 'AI returned no question'))
      setOut(qs)
      pc.end()
    } catch (e) { toast(errorText(e, lang), 'error'); pc.log(errorText(e, lang), 'warn') } finally { setBusy(false) }
  }

  const accept = () => {
    if (!out) return
    if (action === 'similar') onAdd(out)
    else {
      const a = out[0]
      // keep ids so the question stays in place; answer: only copy the answer
      const items = a.items.map((it, k) => ({ ...it, id: q.items[k]?.id ?? it.id }))
      const answerId = a.type === 'mcq' && a.answer ? items[a.items.findIndex((i) => i.id === a.answer)]?.id ?? '' : a.answer
      onReplace(action === 'answer' ? { ...q, answer: q.type === 'mcq' ? (answerId || q.answer) : a.answer || q.answer } : { ...q, stem: a.stem, items, answer: answerId || q.answer, aiOriginal: q.aiOriginal })
    }
    onClose()
  }

  const opts: { id: ImproveAction; icon: React.ReactNode; title: string; text: string }[] = [
    { id: 'similar', icon: <Copy className="size-5" />, title: t('অনুরূপ প্রশ্ন', 'Similar questions'), text: t('একই মানের ৩টি নতুন প্রশ্ন', '3 new questions of the same level') },
    { id: 'answer', icon: <CheckCheck className="size-5" />, title: t('উত্তর দাও', 'Answer it'), text: t('সঠিক উত্তর যোগ করবে', 'Adds the correct answer') },
    { id: 'fix', icon: <SpellCheck className="size-5" />, title: t('ভুল ঠিক করো', 'Fix mistakes'), text: t('বানান, তথ্য ও ফরমেট ঠিক করবে', 'Fixes spelling, facts and format') },
  ]
  const mixed = q.mixed ?? isMixedSubject(q.meta.subject)
  return (
    <Modal open onClose={onClose} title={t('AI দিয়ে উন্নত করুন', 'Improve with AI')} wide
      footer={<>
        <Button onClick={onClose}>{t('বাতিল', 'Cancel')}</Button>
        {out ? <Button variant="primary" onClick={accept}>{action === 'similar' ? t('তালিকায় যোগ করুন', 'Add to list') : t('প্রয়োগ করুন', 'Apply')}</Button>
          : <Button variant="primary" icon={<Wand2 className="size-4" />} loading={busy} onClick={run}>{t('চালান', 'Run')}</Button>}
      </>}>
      <div className="grid gap-2 sm:grid-cols-3">
        {opts.map((o) => (
          <button key={o.id} type="button" onClick={() => { setAction(o.id); setOut(null) }} aria-pressed={action === o.id}
            className={cx('flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors', action === o.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700')}>
            <span className="text-brand-600">{o.icon}</span>
            <span className="font-medium">{o.title}</span>
            <span className="text-xs text-slate-500">{o.text}</span>
          </button>
        ))}
      </div>
      <Textarea className="mt-3" placeholder={t('অতিরিক্ত নির্দেশনা (ঐচ্ছিক)', 'Extra instructions (optional)')} value={note} onChange={(e) => setNote(e.target.value)} />
      {prog && <AiProgressCard p={prog} className="mt-4" onClose={busy ? undefined : pc.end} />}
      {out && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium text-slate-500">{t('ফলাফল', 'Result')}</p>
          {out.map((x) => (
            <div key={x.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <MathText text={x.stem} mixed={mixed} block />
              {x.items.map((it, k) => <div key={it.id} className={cx('ml-2', x.answer === it.id && 'font-semibold text-emerald-700 dark:text-emerald-400')}>{BN_LETTERS[k]}. <MathText text={it.text} mixed={mixed} /></div>)}
              {x.type !== 'mcq' && x.answer && <p className="mt-1 text-sm text-slate-500">{t('উত্তর', 'Answer')}: {x.answer}</p>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
