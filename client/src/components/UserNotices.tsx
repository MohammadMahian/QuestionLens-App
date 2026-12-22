// One-time notices from the site (e.g. "your payment is approved", "the admin replied to your message"):
// shown once after login, closed with "ঠিক আছে".
import { useEffect, useState } from 'react'
import { BadgeCheck, MessageSquareReply } from 'lucide-react'
import { api } from '../lib/api.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { Modal, Button } from './ui.tsx'

type Approved =
  | { kind: 'package'; name: string; until: number | null; trx: string }
  | { kind: 'credits'; added: number; balance: number; trx: string }
  | { kind: 'unlimited'; until: number | null; trx: string }
interface FeedbackReply { id: number; title: string; status: string; reply: string }
type Notice = { id: number; createdAt: number } & ({ kind: 'payment_approved'; data: Approved } | { kind: 'feedback_reply'; data: FeedbackReply })

const date = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function UserNotices() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [list, setList] = useState<Notice[]>([])
  const [busy, setBusy] = useState(false)
  // a failed check is not worth an error message: the notice shows on the next page load
  useEffect(() => { api<Notice[]>('/me/notices').then(setList).catch(() => {}) }, [])
  const n = list.find((x) => x.kind === 'payment_approved' || x.kind === 'feedback_reply')
  if (!n) return null

  const seen = async () => {
    setBusy(true)
    await api(`/me/notices/${n.id}/seen`, { method: 'POST' }).catch(() => {})
    setBusy(false)
    setList((l) => l.filter((x) => x.id !== n.id))
  }

  if (n.kind === 'feedback_reply') {
    const f = n.data
    return (
      <Modal open onClose={seen} title={f.reply.trim() ? t('আপনার বার্তার উত্তর এসেছে', 'You have a reply') : t('আপনার বার্তার কাজ শেষ হয়েছে', 'Your message is done')}
        footer={<>
          <Button onClick={async () => { await seen(); location.hash = '#/feedback' }}>{t('মতামত পাতায় দেখুন', 'Open the feedback page')}</Button>
          <Button variant="primary" loading={busy} onClick={seen}>{t('ঠিক আছে', 'OK')}</Button>
        </>}>
        <div className="flex gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"><MessageSquareReply className="size-6" /></span>
          <div className="min-w-0 space-y-2 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">“{f.title}”</p>
            {f.reply.trim() && <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/60"><span className="font-semibold">{t('এডমিনের উত্তর:', 'Admin reply:')} </span>{f.reply}</p>}
            {f.status === 'done' && <p className="text-sm text-slate-500 dark:text-slate-400">{t('এডমিন এটিকে "সমাধান হয়েছে" হিসেবে চিহ্নিত করেছেন।', 'The admin marked it as done.')}</p>}
          </div>
        </div>
      </Modal>
    )
  }

  const a = n.data
  const until = (ms: number | null) => ms ? t(`, মেয়াদ ${date(ms, lang)} পর্যন্ত`, `, valid until ${date(ms, lang)}`) : ''
  const what = a.kind === 'package' ? t(`"${a.name}" প্যাকেজ চালু হয়েছে${until(a.until)}।`, `The "${a.name}" package is active${until(a.until)}.`)
    : a.kind === 'credits' ? t(`${uiNum(a.added)} ক্রেডিট যোগ হয়েছে। এখন আপনার মোট ক্রেডিট ${uiNum(a.balance)}।`, `${a.added} credits were added. Your balance is now ${a.balance} credits.`)
    : t(`আনলিমিটেড প্ল্যান চালু হয়েছে${until(a.until)}।`, `The unlimited plan is active${until(a.until)}.`)

  return (
    <Modal open onClose={seen} title={t('পেমেন্ট অনুমোদিত হয়েছে', 'Payment approved')}
      footer={<Button variant="primary" loading={busy} onClick={seen}>{t('ঠিক আছে', 'OK')}</Button>}>
      <div className="flex gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"><BadgeCheck className="size-6" /></span>
        <div className="min-w-0 space-y-2 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white">{t('ধন্যবাদ! আপনার পেমেন্ট যাচাই করে অনুমোদন করা হয়েছে।', 'Thank you! Your payment has been checked and approved.')}</p>
          <p>{what}</p>
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
            {t('ট্রানজেকশন আইডি', 'Transaction ID')}: <span className="font-mono text-slate-900 dark:text-white">{a.trx}</span>
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('শুরু করতে "প্রশ্ন তৈরি" পাতায় যান — সবকিছু এখনই ব্যবহার করতে পারবেন।', 'To start, open "Create Question" — everything is ready to use now.')}</p>
        </div>
      </div>
    </Modal>
  )
}
