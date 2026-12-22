import { useEffect, useState } from 'react'
import { ScanLine, ShieldCheck, Languages, ArrowLeft, MailCheck } from 'lucide-react'
import { useAuth } from '../store/auth.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { Button, Field, Input, PasswordInput } from '../components/ui.tsx'
import { api, errorText, ApiError } from '../lib/api.ts'
import { submitWhenFull } from '../lib/otp.ts'

type Mode = 'login' | 'signup' | 'forgot' | 'reset'

/** The token in a password-reset link: #/reset/<token> */
export const resetToken = () => /^#\/reset\/([\w-]{20,})/.exec(location.hash)?.[1] ?? ''

export function LoginPage({ setup, admin = false }: { setup: boolean; admin?: boolean }) {
  const t = useT()
  const { lang, setLang } = useUi()
  const [mode, setMode] = useState<Mode>(!admin && !setup && resetToken() ? 'reset' : 'login')
  const [f, setF] = useState({ username: '', password: '', password2: '', name: '', phone: '', email: '', institution: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const [signup, setSignup] = useState<{ open: boolean; mail: boolean; free?: { aiPerDay: number; imagesPerDay: number; papers: number } } | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }))
  // the code step of an admin login (authenticator app or a recovery code)
  const [twoFa, setTwoFa] = useState<{ token: string; code: string; recovery: boolean } | null>(null)
  const submit2fa = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!twoFa || busy) return
    setErr(''); setBusy(true)
    try {
      await useAuth.getState().login2fa(twoFa.token, twoFa.recovery ? { recoveryCode: twoFa.code.trim() } : { code: twoFa.code.replace(/\s+/g, '') })
    } catch (e) {
      // the step ran out (time or tries): back to the password
      if (e instanceof ApiError && e.code === '2fa_expired') setTwoFa(null)
      else setTwoFa((s) => (s ? { ...s, code: '' } : s))
      setErr(errorText(e, lang))
    } finally { setBusy(false) }
  }

  useEffect(() => { if (!admin && !setup) api<NonNullable<typeof signup>>('/signup').then(setSignup, () => {}) }, [admin, setup])
  const go = (m: Mode) => {
    setMode(m); setErr(''); setDone('')
    // a typed (maybe wrong) login password must not become the new account's password
    setF((s) => ({ ...s, password: '', password2: '' }))
    // leaving the reset form drops the reset address, so a login afterwards opens the app
    if (m !== 'reset' && resetToken()) history.replaceState(null, '', location.pathname)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    const needRepeat = setup || mode === 'signup' || mode === 'reset'
    if (needRepeat && f.password.length < 6) return setErr(t('পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে', 'Password must be at least 6 characters'))
    if (needRepeat && f.password !== f.password2) return setErr(t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'))
    setBusy(true)
    try {
      if (setup) await useAuth.getState().setup(f.username.trim(), f.password, f.name.trim())
      else if (mode === 'login') {
        const step = await useAuth.getState().login(f.username.trim(), f.password)
        // admin with an authenticator app: ask for the code (the password is no longer kept in the form)
        if (step) { setF((s) => ({ ...s, password: '' })); setTwoFa({ token: step.token, code: '', recovery: false }) }
      }
      else if (mode === 'signup') await useAuth.getState().signup({ name: f.name.trim(), username: f.username.trim(), password: f.password, phone: f.phone, email: f.email.trim(), institution: f.institution.trim() })
      else if (mode === 'forgot') {
        const r = await api<{ mail: boolean }>('/password/forgot', { body: { email: f.email.trim() } })
        setDone(r.mail
          ? t('এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক পাঠানো হয়েছে। ইনবক্স (আর স্প্যাম ফোল্ডার) দেখুন — লিংকটি ১ ঘণ্টা কাজ করবে।', 'If this email has an account, a reset link has been sent. Check your inbox (and spam) — the link works for 1 hour.')
          : t('ইমেইল পাঠানো এখনো চালু হয়নি — পাসওয়ার্ড বদলাতে অ্যাডমিনের সাথে যোগাযোগ করুন।', 'Email is not set up yet — contact the admin to reset your password.'))
      } else if (mode === 'reset') {
        await api('/password/reset', { body: { token: resetToken(), password: f.password } })
        history.replaceState(null, '', location.pathname + '#/create')
        setF((s) => ({ ...s, password: '', password2: '' }))
        useAuth.setState({ user: null, status: 'login' })
        setMode('login')
        setDone(t('পাসওয়ার্ড বদলানো হয়েছে — নতুন পাসওয়ার্ড দিয়ে লগইন করুন।', 'Password changed — log in with the new password.'))
      }
    } catch (e) { setErr(errorText(e, lang)) } finally { setBusy(false) }
  }

  const title = setup ? t('প্রথমবার সেটআপ', 'First-time setup') : admin ? t('অ্যাডমিন লগইন', 'Admin log in')
    : { login: t('লগইন', 'Log in'), signup: t('নতুন অ্যাকাউন্ট খুলুন', 'Create an account'), forgot: t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot your password?'), reset: t('নতুন পাসওয়ার্ড দিন', 'Set a new password') }[mode]
  const submitLabel = setup ? t('অ্যাকাউন্ট তৈরি করুন', 'Create account')
    : { login: t('লগইন', 'Log in'), signup: t('অ্যাকাউন্ট খুলুন', 'Create account'), forgot: t('লিংক পাঠান', 'Send link'), reset: t('পাসওয়ার্ড বদলান', 'Change password') }[mode]
  const newPw = setup || mode === 'signup' || mode === 'reset'
  const back = <button type="button" onClick={() => go('login')} className="flex items-center gap-1 text-sm text-brand-600 hover:underline dark:text-brand-100"><ArrowLeft className="size-4" />{t('লগইনে ফিরুন', 'Back to log in')}</button>

  return (
    <div className={admin ? 'flex min-h-screen items-center justify-center bg-slate-900 px-4 py-8' : 'flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-8 dark:from-slate-900 dark:to-slate-950'}>
      <div className={mode === 'signup' ? 'w-full max-w-md animate-pop' : 'w-full max-w-sm animate-pop'}>
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          {admin
            ? <span className="grid size-12 place-items-center rounded-xl bg-amber-500 text-slate-900 shadow"><ShieldCheck className="size-6" /></span>
            : <span className="grid size-12 place-items-center rounded-xl bg-brand-600 text-white shadow"><ScanLine className="size-6" /></span>}
          <h1 className={admin ? 'text-2xl font-bold text-white' : 'text-2xl font-bold'}>QuestionLens</h1>
          <p className={admin ? 'text-sm text-slate-400' : 'text-sm text-slate-500'}>{admin ? t('অ্যাডমিন প্যানেল', 'Admin panel') : t('ছবি থেকে প্রশ্ন, প্রশ্ন ব্যাংক ও প্রশ্নপত্র', 'Questions from photos, a question bank and papers')}</p>
        </div>
        {twoFa ? (
          <form onSubmit={submit2fa} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-lg font-semibold">{t('দুই-ধাপের যাচাই', 'Two-step verification')}</h2>
              <p className="mt-1 text-sm text-slate-500">{twoFa.recovery
                ? t('সংরক্ষণ করে রাখা রিকভারি কোডগুলোর একটি দিন (প্রতিটি একবারই কাজ করে)।', 'Enter one of your saved recovery codes (each works once).')
                : t('ফোনের Authenticator অ্যাপে QuestionLens-এর ৬ অঙ্কের কোডটি দিন।', 'Enter the 6-digit QuestionLens code from the authenticator app on your phone.')}</p>
            </div>
            <Field label={twoFa.recovery ? t('রিকভারি কোড', 'Recovery code') : t('৬ অঙ্কের কোড', '6-digit code')}>
              {(id) => <Input id={id} value={twoFa.code} onChange={(e) => { setTwoFa({ ...twoFa, code: e.target.value }); if (!twoFa.recovery) submitWhenFull(e, twoFa.code) }} required autoFocus autoComplete="one-time-code"
                inputMode={twoFa.recovery ? 'text' : 'numeric'} pattern={twoFa.recovery ? undefined : '[0-9০-৯ ]{6,7}'} maxLength={twoFa.recovery ? 11 : 7} autoCapitalize="characters" spellCheck={false}
                className="text-center font-mono text-lg tracking-[0.3em]" placeholder={twoFa.recovery ? 'XXXXX-XXXXX' : '123456'} />}
            </Field>
            {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{err}</p>}
            <Button type="submit" variant="primary" className="w-full" loading={busy}>{t('যাচাই করে লগইন', 'Verify and log in')}</Button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button type="button" onClick={() => { setTwoFa({ ...twoFa, code: '', recovery: !twoFa.recovery }); setErr('') }} className="text-brand-600 hover:underline dark:text-brand-100">
                {twoFa.recovery ? t('অ্যাপের কোড দেব', 'Use the app code') : t('ফোন নেই? রিকভারি কোড দিন', 'No phone? Use a recovery code')}</button>
              <button type="button" onClick={() => { setTwoFa(null); setErr('') }} className="flex items-center gap-1 text-brand-600 hover:underline dark:text-brand-100"><ArrowLeft className="size-4" />{t('ফিরে যান', 'Back')}</button>
            </div>
          </form>
        ) : (
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {setup && <p className="mt-1 text-sm text-slate-500">{t('অ্যাডমিন অ্যাকাউন্ট তৈরি করুন। পরে অ্যাডমিন প্যানেল থেকে শিক্ষকদের যোগ করতে পারবেন।', 'Create the admin account. You can add teachers later from the admin panel.')}</p>}
            {mode === 'signup' && <p className="mt-1 text-sm text-slate-500">{(() => { const f = signup?.free ?? { aiPerDay: 3, imagesPerDay: 5, papers: 1 }; return t(`ফ্রি অ্যাকাউন্টে দিনে ${uiNum(f.aiPerDay)} বার AI, ${uiNum(f.imagesPerDay)}টি ছবি আর মোট ${uiNum(f.papers)}টি প্রশ্নপত্র। আনলিমিটেড ব্যবহারের জন্য পরে সাবস্ক্রিপশন নিতে পারবেন।`, `A free account gets ${f.aiPerDay} AI uses and ${f.imagesPerDay} pictures a day, and ${f.papers} saved paper(s). Subscribe later for unlimited use.`) })()}</p>}
            {mode === 'forgot' && !done && <p className="mt-1 text-sm text-slate-500">{t('অ্যাকাউন্টের ইমেইল দিন — পাসওয়ার্ড বদলানোর লিংক পাঠানো হবে।', 'Enter your account email — we will send a reset link.')}</p>}
          </div>

          {done && <p role="status" className="flex gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"><MailCheck className="mt-0.5 size-4 shrink-0" />{done}</p>}

          {(setup || mode === 'signup') && <Field label={t('নাম', 'Name')}>{(id) => <Input id={id} value={f.name} onChange={set('name')} autoComplete="name" required autoFocus />}</Field>}
          {(setup || mode === 'login' || mode === 'signup') && (
            <Field label={mode === 'login' && !setup ? t('ইউজারনেম বা ইমেইল', 'Username or email') : t('ইউজারনেম', 'Username')}
              hint={mode === 'signup' ? t('ইংরেজি অক্ষর, সংখ্যা, _ বা . (৩–৩০ অক্ষর)', 'Letters, numbers, _ or . (3–30)') : undefined}>
              {(id) => <Input id={id} value={f.username} onChange={set('username')} autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus={mode === 'login'}
                pattern={mode === 'signup' ? '[A-Za-z0-9_.]{3,30}' : undefined} />}
            </Field>
          )}
          {mode === 'signup' && <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('মোবাইল নম্বর', 'Mobile number')}>{(id) => <Input id={id} type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="01XXXXXXXXX" required />}</Field>
              <Field label={t('ইমেইল', 'Email')}>{(id) => <Input id={id} type="email" value={f.email} onChange={set('email')} autoComplete="email" required />}</Field>
            </div>
            <Field label={t('প্রতিষ্ঠানের নাম', 'Institution name')}>{(id) => <Input id={id} value={f.institution} onChange={set('institution')} autoComplete="organization" required />}</Field>
          </>}
          {mode === 'forgot' && !done && <Field label={t('ইমেইল', 'Email')}>{(id) => <Input id={id} type="email" value={f.email} onChange={set('email')} autoComplete="email" required autoFocus />}</Field>}
          {mode !== 'forgot' && (
            <Field label={mode === 'reset' ? t('নতুন পাসওয়ার্ড', 'New password') : t('পাসওয়ার্ড', 'Password')}>
              {(id) => <PasswordInput id={id} value={f.password} onChange={set('password')} autoComplete={newPw ? 'new-password' : 'current-password'} required autoFocus={mode === 'reset'} />}
            </Field>
          )}
          {newPw && <Field label={t('পাসওয়ার্ড আবার', 'Repeat password')}>{(id) => <PasswordInput id={id} value={f.password2} onChange={set('password2')} autoComplete="new-password" required />}</Field>}

          {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{err}</p>}
          {!(mode === 'forgot' && done) && <Button type="submit" variant="primary" className="w-full" loading={busy}>{submitLabel}</Button>}

          {!setup && mode === 'login' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button type="button" onClick={() => go('forgot')} className="text-brand-600 hover:underline dark:text-brand-100">{t('পাসওয়ার্ড ভুলে গেছি', 'Forgot password')}</button>
              {!admin && signup?.open !== false && <button type="button" onClick={() => go('signup')} className="font-medium text-brand-600 hover:underline dark:text-brand-100">{t('নতুন অ্যাকাউন্ট খুলুন', 'Create an account')}</button>}
            </div>
          )}
          {!setup && mode !== 'login' && back}
        </form>
        )}
        <button onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')} className="mx-auto mt-4 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
          <Languages className="size-4" />{lang === 'bn' ? 'English' : 'বাংলা'}
        </button>
      </div>
    </div>
  )
}
