// Admin two-factor sign-in (authenticator app): the dashboard banner, the Security card, and the code box that
// sensitive actions open when the server asks for a fresh code (2fa_step_up).
import { useCallback, useEffect, useRef, useState } from 'react'
import { ShieldAlert, ShieldCheck, KeyRound, Copy, Download, RefreshCw } from 'lucide-react'
import type { TwoFaStatus } from '../../../shared/types.ts'
import { api, errorText, setStepUpHandler } from '../lib/api.ts'
import { download } from '../lib/util.ts'
import { secondFactor, submitWhenFull } from '../lib/otp.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { Badge, Button, Card, Field, Input, Modal, PasswordInput, Switch, toast } from './ui.tsx'

const CHANGED = 'ql-2fa-changed'
const changed = () => window.dispatchEvent(new Event(CHANGED))

function useTwoFa() {
  const [s, setS] = useState<TwoFaStatus | null>(null)
  const load = useCallback(() => { api<TwoFaStatus>('/admin/2fa').then(setS, () => {}) }, [])
  useEffect(() => {
    load()
    window.addEventListener(CHANGED, load)
    return () => window.removeEventListener(CHANGED, load)
  }, [load])
  return s
}

/** Red until the admin turns two-step verification on. */
export function TwoFaBanner() {
  const t = useT()
  const s = useTwoFa()
  if (!s || s.enabled) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100">
      <ShieldAlert className="size-6 shrink-0 text-red-600" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{t('অ্যাডমিন অ্যাকাউন্টে দুই-ধাপের যাচাই চালু নেই', 'Two-step verification is off for this admin account')}</p>
        <p>{s.required
          ? t('চালু না করা পর্যন্ত AI key, পেমেন্ট, মেইল ও অ্যাডমিন অ্যাকাউন্টের কাজ বন্ধ থাকবে। কেউ পাসওয়ার্ড জেনে গেলেও ফোনের কোড ছাড়া ঢুকতে পারবে না।', 'AI keys, payments, mail and admin accounts stay locked until it is on. Even with your password nobody can get in without the code on your phone.')
          : t('কেউ পাসওয়ার্ড জেনে গেলেও ফোনের কোড ছাড়া ঢুকতে পারবে না — এখনই চালু করুন।', 'Even with your password nobody can get in without the code on your phone — turn it on now.')}</p>
      </div>
      <Button variant="danger" onClick={() => document.getElementById('security')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{t('চালু করুন', 'Turn on')}</Button>
    </div>
  )
}

/** Recovery codes, shown once: copy or download them. */
function RecoveryCodes({ codes }: { codes: string[] }) {
  const t = useT()
  const text = codes.join('\n')
  const copy = () => navigator.clipboard?.writeText(text).then(() => toast(t('কপি হয়েছে', 'Copied')), () => {})
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
        {t('এই কোডগুলো এখনই কোথাও নিরাপদে রাখুন (কাগজে লিখে বা ফাইল নামিয়ে)। ফোন হারালে প্রতিটি কোড দিয়ে একবার লগইন করা যাবে। এগুলো আর দেখানো হবে না।',
          'Keep these codes somewhere safe now (on paper or as a file). If the phone is lost each code logs you in once. They will not be shown again.')}
      </p>
      <ol className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-3 font-mono text-sm dark:bg-slate-800">{codes.map((c) => <li key={c}>{c}</li>)}</ol>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Copy className="size-4" />} onClick={copy}>{t('কপি', 'Copy')}</Button>
        <Button icon={<Download className="size-4" />} onClick={() => download('questionlens-recovery-codes.txt', `QuestionLens recovery codes\n\n${text}\n`, 'text/plain')}>{t('ডাউনলোড', 'Download')}</Button>
      </div>
    </div>
  )
}

type Step =
  | { kind: 'password'; password: string }
  | { kind: 'scan'; secret: string; uri: string; qr: string; code: string }
  | { kind: 'codes'; codes: string[] }
  | { kind: 'disable'; password: string; code: string }
  | { kind: 'regen'; code: string }

/** Dashboard ▸ Security: status, set up, recovery codes, turn off, and the "required for admins" switch. */
export function SecurityCard() {
  const t = useT()
  const lang = useUi((st) => st.lang)
  const s = useTwoFa()
  const [step, setStep] = useState<Step | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f() } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy(false) } }
  const close = () => { setStep(null); changed() }

  const begin = () => run(async () => {
    if (step?.kind !== 'password') return
    const r = await api<{ secret: string; uri: string }>('/admin/2fa/setup', { body: { password: step.password } })
    // the QR picture is drawn here in the browser, so the secret never goes to another website
    const QRCode = (await import('qrcode')).default
    const qr = await QRCode.toDataURL(r.uri, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
    setStep({ kind: 'scan', secret: r.secret, uri: r.uri, qr, code: '' })
  })
  const confirm = () => run(async () => {
    if (step?.kind !== 'scan') return
    const r = await api<{ codes: string[] }>('/admin/2fa/enable', { body: { code: step.code.replace(/\s+/g, '') } })
    setStep({ kind: 'codes', codes: r.codes })
    toast(t('দুই-ধাপের যাচাই চালু হয়েছে', 'Two-step verification is on'))
  })
  const disable = () => run(async () => {
    if (step?.kind !== 'disable') return
    await api('/admin/2fa/disable', { body: { password: step.password, ...secondFactor(step.code) } })
    toast(t('দুই-ধাপের যাচাই বন্ধ হয়েছে', 'Two-step verification is off'), 'info')
    close()
  })
  const regen = () => run(async () => {
    if (step?.kind !== 'regen') return
    const r = await api<{ codes: string[] }>('/admin/2fa/recovery-codes', { body: { code: step.code.replace(/\s+/g, '') } })
    setStep({ kind: 'codes', codes: r.codes })
  })
  const setRequired = (v: boolean) => run(async () => { await api('/admin/settings', { method: 'PUT', body: { requireAdmin2fa: v } }); changed() })

  const codeInput = (value: string, on: (v: string) => void, label = t('অ্যাপের ৬ অঙ্কের কোড', '6-digit app code')) => (
    <Field label={label}>{(id) => <Input id={id} value={value} onChange={(e) => { on(e.target.value); submitWhenFull(e, value) }} inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className="text-center font-mono text-lg tracking-[0.3em]" placeholder="123456" />}</Field>
  )

  return (
    <div id="security" className="scroll-mt-20">
      <Card title={<span className="flex items-center gap-2"><ShieldCheck className="size-4.5" />{t('নিরাপত্তা', 'Security')}</span>}>
        <div className="space-y-4 p-4">
          {!s ? <p className="text-sm text-slate-500">…</p> : (<>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{t('দুই-ধাপের যাচাই (Authenticator অ্যাপ)', 'Two-step verification (authenticator app)')}</span>
              {s.enabled ? <Badge color="green">{t('চালু', 'On')}</Badge> : <Badge color="red">{t('বন্ধ', 'Off')}</Badge>}
              {s.enabled && <Badge color={s.recoveryLeft <= 2 ? 'amber' : 'slate'}>{t(`রিকভারি কোড বাকি ${uiNum(s.recoveryLeft)}টি`, `${s.recoveryLeft} recovery codes left`)}</Badge>}
            </div>
            <p className="text-sm text-slate-500">{t('লগইনে পাসওয়ার্ডের পর ফোনের Google Authenticator / Microsoft Authenticator অ্যাপের কোড লাগবে। AI key, পেমেন্ট, মেইল, দাম ও অ্যাডমিন অ্যাকাউন্টের কাজের আগে ১০ মিনিটে একবার কোড চাওয়া হবে।',
              'After the password, logging in needs the code from Google Authenticator / Microsoft Authenticator on your phone. Before AI keys, payments, mail, prices and admin accounts a code is asked once every 10 minutes.')}</p>
            <div className="flex flex-wrap gap-2">
              {!s.enabled
                ? <Button variant="primary" icon={<KeyRound className="size-4" />} onClick={() => setStep({ kind: 'password', password: '' })}>{t('চালু করুন', 'Set up')}</Button>
                : <>
                  <Button icon={<RefreshCw className="size-4" />} onClick={() => setStep({ kind: 'regen', code: '' })}>{t('নতুন রিকভারি কোড', 'New recovery codes')}</Button>
                  <Button variant="danger" onClick={() => setStep({ kind: 'disable', password: '', code: '' })}>{t('বন্ধ করুন', 'Turn off')}</Button>
                </>}
            </div>
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <Switch checked={s.required} onChange={setRequired} label={t('সব অ্যাডমিনের জন্য বাধ্যতামূলক', 'Required for every admin')}
                description={t('চালু থাকলে দুই-ধাপের যাচাই ছাড়া কোনো অ্যাডমিন key, পেমেন্ট বা মেইলের সেটিং বদলাতে পারবে না (সুপারিশ: চালু)।', 'When on, no admin can change keys, payments or mail without two-step verification (recommended: on).')} />
            </div>
            <p className="text-xs text-slate-500">{t('ফোন ও রিকভারি কোড দুটোই হারালে: সার্ভারে "npm run reset-admin" চালালে পাসওয়ার্ড নতুন হবে আর দুই-ধাপের যাচাই বন্ধ হবে।', 'Lost the phone and the recovery codes? Running "npm run reset-admin" on the server sets a new password and turns two-step verification off.')}</p>
          </>)}
        </div>
      </Card>

      {step && (
        <Modal open onClose={close} title={step.kind === 'codes' ? t('রিকভারি কোড', 'Recovery codes') : step.kind === 'disable' ? t('দুই-ধাপের যাচাই বন্ধ', 'Turn off two-step verification') : step.kind === 'regen' ? t('নতুন রিকভারি কোড', 'New recovery codes') : t('দুই-ধাপের যাচাই চালু', 'Set up two-step verification')}
          footer={step.kind === 'codes' ? <Button variant="primary" onClick={close}>{t('রেখে দিয়েছি', 'I have saved them')}</Button>
            : <>
              <Button onClick={close}>{t('বাতিল', 'Cancel')}</Button>
              <Button type="submit" form="twofa-form" variant={step.kind === 'disable' ? 'danger' : 'primary'} loading={busy}>
                {step.kind === 'password' ? t('পরের ধাপ', 'Next') : step.kind === 'scan' ? t('যাচাই করে চালু করুন', 'Verify and turn on') : step.kind === 'disable' ? t('বন্ধ করুন', 'Turn off') : t('নতুন কোড বানান', 'Make new codes')}
              </Button>
            </>}>
          {step.kind === 'codes' ? <RecoveryCodes codes={step.codes} /> : (
            <form id="twofa-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); ({ password: begin, scan: confirm, disable, regen } as Record<string, () => void>)[step.kind]() }}>
              {step.kind === 'password' && <>
                <p className="text-sm text-slate-500">{t('ফোনে Google Authenticator বা Microsoft Authenticator অ্যাপ নামিয়ে রাখুন। শুরু করতে আপনার বর্তমান পাসওয়ার্ড দিন।', 'Install Google Authenticator or Microsoft Authenticator on your phone. Enter your current password to begin.')}</p>
                <Field label={t('বর্তমান পাসওয়ার্ড', 'Current password')}>{(id) => <PasswordInput id={id} value={step.password} onChange={(e) => setStep({ ...step, password: e.target.value })} autoComplete="current-password" required autoFocus />}</Field>
              </>}
              {step.kind === 'scan' && <>
                <p className="text-sm text-slate-500">{t('১) অ্যাপে "+" চেপে QR কোডটি স্ক্যান করুন। ২) অ্যাপে যে ৬ অঙ্কের কোড আসে সেটি নিচে দিন।', '1) In the app press "+" and scan the QR code. 2) Type the 6-digit code the app shows below.')}</p>
                <img src={step.qr} alt={t('Authenticator অ্যাপের QR কোড', 'QR code for the authenticator app')} className="mx-auto size-56 rounded-lg bg-white p-2" />
                <div className="text-sm">
                  <p className="text-slate-500">{t('স্ক্যান না হলে এই key হাতে লিখুন (ধরন: সময়ভিত্তিক):', 'If scanning does not work, type this key (type: time based):')}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="min-w-0 flex-1 break-all rounded bg-slate-100 px-2 py-1 font-mono dark:bg-slate-800">{step.secret.match(/.{1,4}/g)!.join(' ')}</code>
                    <Button size="sm" type="button" icon={<Copy className="size-4" />} onClick={() => navigator.clipboard?.writeText(step.secret).then(() => toast(t('কপি হয়েছে', 'Copied')), () => {})}>{t('কপি', 'Copy')}</Button>
                  </div>
                </div>
                {codeInput(step.code, (v) => setStep({ ...step, code: v }))}
              </>}
              {step.kind === 'disable' && <>
                <p className="text-sm text-slate-500">{t('বন্ধ করলে লগইনে শুধু পাসওয়ার্ড লাগবে, আর অন্য সব ডিভাইস থেকে লগ আউট হবে।', 'When off, logging in needs only the password, and every other device is logged out.')}</p>
                <Field label={t('বর্তমান পাসওয়ার্ড', 'Current password')}>{(id) => <PasswordInput id={id} value={step.password} onChange={(e) => setStep({ ...step, password: e.target.value })} autoComplete="current-password" required autoFocus />}</Field>
                <Field label={t('অ্যাপের কোড বা রিকভারি কোড', 'App code or recovery code')}>{(id) => <Input id={id} value={step.code} onChange={(e) => { setStep({ ...step, code: e.target.value }); submitWhenFull(e, step.code) }} autoComplete="one-time-code" required className="font-mono" />}</Field>
              </>}
              {step.kind === 'regen' && <>
                <p className="text-sm text-slate-500">{t('নতুন ১০টি কোড বানালে আগের সব রিকভারি কোড বাতিল হবে।', 'Making 10 new codes cancels all the old recovery codes.')}</p>
                {codeInput(step.code, (v) => setStep({ ...step, code: v }))}
              </>}
            </form>
          )}
        </Modal>
      )}
    </div>
  )
}

/**
 * The code box for sensitive actions: the api helper calls it on 2fa_step_up, and the action is sent again once
 * the code is accepted. Several actions waiting at once share one box.
 */
export function StepUpPrompt() {
  const t = useT()
  const lang = useUi((st) => st.lang)
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [busy, setBusy] = useState(false)
  const waiting = useRef<{ promise: Promise<boolean>; resolve: (ok: boolean) => void } | null>(null)

  useEffect(() => {
    setStepUpHandler(() => {
      if (!waiting.current) {
        let resolve!: (ok: boolean) => void
        const promise = new Promise<boolean>((r) => { resolve = r })
        waiting.current = { promise, resolve }
        setCode(''); setRecovery(false); setOpen(true)
      }
      return waiting.current.promise
    })
    return () => setStepUpHandler(null)
  }, [])

  const finish = (ok: boolean) => { waiting.current?.resolve(ok); waiting.current = null; setOpen(false) }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/admin/2fa/verify', { body: recovery ? { recoveryCode: code.trim() } : { code: code.replace(/\s+/g, '') } })
      changed()
      finish(true)
    } catch (err) { setCode(''); toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={() => finish(false)} title={t('নিরাপত্তা যাচাই', 'Security check')}
      footer={<><Button onClick={() => finish(false)}>{t('বাতিল', 'Cancel')}</Button><Button type="submit" form="stepup-form" variant="primary" loading={busy}>{t('যাচাই', 'Verify')}</Button></>}>
      <form id="stepup-form" onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-500">{recovery
          ? t('একটি রিকভারি কোড দিন (এটি আর কাজ করবে না)।', 'Enter a recovery code (it will not work again).')
          : t('এই কাজটি সংবেদনশীল। Authenticator অ্যাপের ৬ অঙ্কের কোড দিন — পরের ১০ মিনিট আর চাওয়া হবে না।', 'This is a sensitive action. Enter the 6-digit code from the authenticator app — it will not be asked again for 10 minutes.')}</p>
        <Field label={recovery ? t('রিকভারি কোড', 'Recovery code') : t('৬ অঙ্কের কোড', '6-digit code')}>
          {(id) => <Input id={id} value={code} onChange={(e) => { setCode(e.target.value); if (!recovery) submitWhenFull(e, code) }} required autoFocus autoComplete="one-time-code" inputMode={recovery ? 'text' : 'numeric'} maxLength={recovery ? 11 : 7}
            className="text-center font-mono text-lg tracking-[0.3em]" placeholder={recovery ? 'XXXXX-XXXXX' : '123456'} />}
        </Field>
        <button type="button" onClick={() => { setRecovery(!recovery); setCode('') }} className="text-sm text-brand-600 hover:underline dark:text-brand-100">
          {recovery ? t('অ্যাপের কোড দেব', 'Use the app code') : t('ফোন নেই? রিকভারি কোড দিন', 'No phone? Use a recovery code')}
        </button>
      </form>
    </Modal>
  )
}
