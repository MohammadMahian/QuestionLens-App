import { useEffect, useRef, useState } from 'react'
import { MailCheck, MailWarning, LogOut, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../store/auth.ts'
import { useT, useUi } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { Button, Input, PasswordInput, Spinner, toast, cx } from './ui.tsx'
import type { User } from '../../../shared/types.ts'
import { otpDigits, submitWhenFull } from '../lib/otp.ts'

/** While the code is awaited: check every few seconds (and when the tab comes back) whether the mail's button was pressed. */
function useVerifiedElsewhere(on = true) {
  useEffect(() => {
    if (!on) return
    const check = () => { if (document.visibilityState === 'visible') useAuth.getState().refresh().catch(() => {}) }
    const id = setInterval(check, 5000)
    window.addEventListener('focus', check)
    return () => { clearInterval(id); window.removeEventListener('focus', check) }
  }, [on])
}

/** Is the site able to send email? (asked once per page load) */
let mailOn: Promise<boolean> | null = null
export const siteMail = () => (mailOn ??= api<{ mail: boolean }>('/signup').then((r) => !!r.mail, () => false))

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
  const waiting = !!user?.email && !user.emailVerified && mail
  useVerifiedElsewhere(waiting)
  if (!waiting) return null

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
    if (busy) return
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
          : t(`ইমেইল (${user.email}) এখনো যাচাই হয়নি — ইমেইলের "ইমেইল যাচাই করুন" বোতাম চাপুন, বা ৬ সংখ্যার কোডটি নিচে লিখুন। যাচাই না করা পর্যন্ত AI ব্যবহার করা যাবে না।`, `Your email (${user.email}) is not confirmed yet — press "Verify email" in the mail, or type the 6-digit code below. AI stays off until it is.`)}</p>
      <form onSubmit={verify} className="mt-2.5 flex flex-wrap items-center gap-2">
        <Input aria-label={t('৬ সংখ্যার কোড', '6-digit code')} placeholder={t('৬ সংখ্যার কোড', '6-digit code')} inputMode="numeric" autoComplete="one-time-code"
          className="!w-40 tracking-widest" value={code} maxLength={7} onChange={(e) => { setCode(otpDigits(e.target.value).slice(0, 6)); submitWhenFull(e, code) }} />
        <Button type="submit" variant="primary" size="sm" disabled={busy || code.trim().length < 6} icon={<MailCheck className="size-4" />}>{t('যাচাই করুন', 'Confirm')}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={send}>{sent ? t('আবার কোড পাঠান', 'Send again') : t('কোড আসেনি? আবার পাঠান', 'No code? Send again')}</Button>
      </form>
    </div>
  )
}

/**
 * Full page a new teacher sees right after making an account (and at every login until done):
 * type the 6-digit code from the email. The site stays closed until the email is confirmed.
 */
export function EmailGate() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const user = useAuth((s) => s.user)!
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(60)
  const [change, setChange] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(id) }, [wait])
  useVerifiedElsewhere()

  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const { user: u } = await api<{ user: User }>('/me/email/verify', { body: { code } })
      useAuth.setState({ user: u }); toast(t('ইমেইল যাচাই হয়েছে — স্বাগতম!', 'Email confirmed — welcome!'))
    } catch (err) { setCode(''); toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }
  const resend = async () => {
    setBusy(true)
    try {
      const r = await api<{ verified?: boolean }>('/me/email/send', { body: {} })
      if (r.verified) return void useAuth.getState().refresh()
      setWait(60); toast(t('নতুন কোড পাঠানো হয়েছে', 'New code sent'))
    } catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }
  const changeEmail = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const { user: u } = await api<{ user: User }>('/me', { method: 'PUT', body: { name: user.name, phone: user.phone, email: email.trim(), password } })
      useAuth.setState({ user: u }); setChange(false); setCode(''); setPassword(''); setWait(60)
      toast(t('নতুন ইমেইলে কোড পাঠানো হয়েছে', 'Code sent to the new email'))
    } catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-4 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/15"><MailCheck className="size-7" /></span>
        <h1 className="mt-4 text-center text-xl font-bold">{t('ইমেইল যাচাই করুন', 'Confirm your email')}</h1>
        <p className="mt-2 text-center text-sm text-slate-600 dark:text-slate-300">
          {t('এই ইমেইলে একটি মেইল পাঠানো হয়েছে:', 'We sent an email to:')}<br />
          <b className="break-all text-slate-900 dark:text-white">{user.email}</b><br />
          {t('মেইলের "ইমেইল যাচাই করুন" বোতাম চাপুন (যে কোনো ফোন বা কম্পিউটার থেকে), অথবা ৬ সংখ্যার কোডটি নিচে লিখুন — পুরো কোড লিখলেই নিজে যাচাই হবে।', 'Press "Verify email" in the mail (on any phone or computer), or type the 6-digit code below — it checks by itself once all 6 digits are in.')}<br />
          {t('ইনবক্সে না পেলে Spam বা Promotions ফোল্ডার দেখুন।', 'Not in your inbox? Check Spam or Promotions.')}
        </p>
        {!change ? <>
          <form onSubmit={verify} className="mt-5 space-y-3">
            <Input autoFocus aria-label={t('৬ সংখ্যার কোড', '6-digit code')} placeholder="______" inputMode="numeric" autoComplete="one-time-code" maxLength={7}
              className="!h-14 text-center !text-2xl font-semibold tracking-[0.5em]" value={code}
              onChange={(e) => { setCode(otpDigits(e.target.value).slice(0, 6)); submitWhenFull(e, code) }} />
            <Button type="submit" variant="primary" className="w-full" disabled={busy || code.length < 6}>{t('যাচাই করে শুরু করুন', 'Confirm and start')}</Button>
          </form>
          <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
            <button type="button" className="text-brand-600 hover:underline disabled:text-slate-400 disabled:no-underline" disabled={busy || wait > 0} onClick={resend}>
              {wait > 0 ? t(`আবার কোড পাঠান (${wait} সেকেন্ড)`, `Send again (${wait}s)`) : t('আবার কোড পাঠান', 'Send code again')}</button>
            <button type="button" className="text-slate-500 hover:underline" onClick={() => { setEmail(user.email ?? ''); setChange(true) }}>{t('ইমেইল ভুল? বদলান', 'Wrong email? Change it')}</button>
          </div>
        </> : (
          <form onSubmit={changeEmail} className="mt-5 space-y-3">
            <Input type="email" aria-label={t('সঠিক ইমেইল', 'Correct email')} placeholder={t('সঠিক ইমেইল', 'Correct email')} value={email} onChange={(e) => setEmail(e.target.value)} required />
            <PasswordInput aria-label={t('আপনার পাসওয়ার্ড', 'Your password')} placeholder={t('আপনার পাসওয়ার্ড', 'Your password')} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <div className="flex gap-2">
              <Button type="button" className="flex-1" onClick={() => setChange(false)}>{t('বাতিল', 'Cancel')}</Button>
              <Button type="submit" variant="primary" className="flex-1" disabled={busy || !email.trim() || !password}>{t('কোড পাঠান', 'Send code')}</Button>
            </div>
          </form>
        )}
        <button type="button" className="mx-auto mt-6 flex items-center gap-1.5 text-sm text-slate-500 hover:text-red-600" onClick={() => useAuth.getState().logout()}>
          <LogOut className="size-4" />{t('লগ আউট', 'Log out')}</button>
      </div>
    </div>
  )
}

/** The token in the "Verify email" button of the mail: #/verify-email/<token> */
export const verifyToken = () => /^#\/verify-email\/([\w-]{40,64})$/.exec(location.hash)?.[1] ?? ''

/**
 * Page the mail's button opens, on any device, logged in or not: it sends the token once and says how it
 * went. The token is taken out of the address bar straight away, so it is not left in history.
 */
export function VerifyEmailLink() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const status = useAuth((s) => s.status)
  const [state, setState] = useState<{ kind: 'busy' } | { kind: 'done'; email: string } | { kind: 'error'; text: string }>({ kind: 'busy' })
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    const token = verifyToken()
    history.replaceState(null, '', `${location.pathname}#/verify-email`)
    api<{ email: string }>('/email/verify-link', { body: { token } })
      .then((r) => { setState({ kind: 'done', email: r.email }); if (useAuth.getState().status === 'ready') void useAuth.getState().refresh() })
      .catch((e) => setState({ kind: 'error', text: errorText(e, lang) }))
  }, [lang])
  const open = () => { location.replace(`${location.pathname}#/create`); location.reload() }

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-4 dark:bg-slate-950">
      <div role="status" aria-live="polite" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {state.kind === 'busy' && <>
          <Spinner className="mx-auto size-8" />
          <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">{t('ইমেইল যাচাই হচ্ছে…', 'Confirming your email…')}</p>
        </>}
        {state.kind === 'done' && <>
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15"><CheckCircle2 className="size-7" /></span>
          <h1 className="mt-4 text-xl font-bold">{t('ইমেইল যাচাই হয়েছে', 'Email confirmed')}</h1>
          <p className="mt-2 break-all text-sm text-slate-600 dark:text-slate-300">{state.email}</p>
          <p className="mt-1 text-sm text-slate-500">{status === 'ready'
            ? t('এখন সব সুবিধা ব্যবহার করতে পারবেন।', 'You can now use every feature.')
            : t('অন্য ডিভাইসে কোড-এর পাতা খোলা থাকলে সেটা নিজে থেকেই খুলে যাবে। এখানে চালাতে লগইন করুন।', 'If the code page is open on another device, it opens by itself. To use the site here, log in.')}</p>
          <Button variant="primary" className="mt-5 w-full" onClick={open}>{status === 'ready' ? t('শুরু করুন', 'Start') : t('লগইন করুন', 'Log in')}</Button>
        </>}
        {state.kind === 'error' && <>
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/15"><MailWarning className="size-7" /></span>
          <h1 className="mt-4 text-xl font-bold">{t('যাচাই হয়নি', 'Not confirmed')}</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{state.text}</p>
          <Button className="mt-5 w-full" onClick={open}>{t('সাইটে যান', 'Go to the site')}</Button>
        </>}
      </div>
    </div>
  )
}
