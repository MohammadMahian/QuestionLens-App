import { useEffect, useState } from 'react'
import { MailCheck, MailWarning } from 'lucide-react'
import { useAuth } from '../store/auth.ts'
import { useT, useUi } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { Button, Input, toast, cx } from './ui.tsx'
import type { User } from '../../../shared/types.ts'

/** Is the site able to send email? (asked once per page load) */
let mailOn: Promise<boolean> | null = null
const siteMail = () => (mailOn ??= api<{ mail: boolean }>('/signup').then((r) => !!r.mail, () => false))

/**
 * Asks the signed-in user to confirm their email with a 6-digit code.
 * Shows nothing when the email is already confirmed, missing, or the site cannot send email.
 */
export function EmailVerify({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const user = useAuth((s) => s.user)
  const [mail, setMail] = useState(false)
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { siteMail().then(setMail) }, [])
  if (!user?.email || user.emailVerified || !mail) return null

  const send = async () => {
    setBusy(true)
    try {
      const r = await api<{ verified?: boolean }>('/me/email/send', { body: {} })
      if (r.verified) return void useAuth.getState().refresh()
      setSent(true); toast(t('কোড পাঠানো হয়েছে — ইনবক্স (আর স্প্যাম) দেখুন', 'Code sent — check your inbox (and spam)'))
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy(false) }
  }
  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { user: u } = await api<{ user: User }>('/me/email/verify', { body: { code } })
      useAuth.setState({ user: u }); toast(t('ইমেইল যাচাই হয়েছে', 'Email confirmed'))
    } catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }

  return (
    <div className={cx('no-print rounded-xl border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100', compact ? 'px-4 py-3' : 'p-4')}>
      <p className="flex gap-2 text-sm font-medium"><MailWarning className="mt-0.5 size-4 shrink-0" />
        {user.role === 'admin'
          ? t(`আপনার ইমেইল (${user.email}) এখনো যাচাই হয়নি। যাচাই করলে পাসওয়ার্ড ভুলে গেলে এই ইমেইলে লিংক আসবে।`, `Your email (${user.email}) is not confirmed yet. Confirm it so reset links can reach you.`)
          : t(`ইমেইল (${user.email}) এখনো যাচাই হয়নি — ইমেইলে আসা ৬ সংখ্যার কোডটি নিচে লিখুন। যাচাই না করা পর্যন্ত AI ব্যবহার করা যাবে না।`, `Your email (${user.email}) is not confirmed yet — type the 6-digit code from the email below. AI stays off until it is.`)}</p>
      <form onSubmit={verify} className="mt-2.5 flex flex-wrap items-center gap-2">
        <Input aria-label={t('৬ সংখ্যার কোড', '6-digit code')} placeholder={t('৬ সংখ্যার কোড', '6-digit code')} inputMode="numeric" autoComplete="one-time-code"
          className="!w-40 tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" variant="primary" size="sm" disabled={busy || code.trim().length < 6} icon={<MailCheck className="size-4" />}>{t('যাচাই করুন', 'Confirm')}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={send}>{sent ? t('আবার কোড পাঠান', 'Send again') : t('কোড আসেনি? আবার পাঠান', 'No code? Send again')}</Button>
      </form>
    </div>
  )
}
