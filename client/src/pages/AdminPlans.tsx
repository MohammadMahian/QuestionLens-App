// Admin: subscription requests (approve / reject) and the sign-up, free plan, payment and email settings.
import { useCallback, useEffect, useState } from 'react'
import { Check, X, Mail, Send } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { Badge, Button, Card, Field, Input, Modal, Segmented, Spinner, Switch, Textarea, toast, cx } from '../components/ui.tsx'
import { fmtDate } from '../lib/util.ts'

interface Sub { id: number; user_id: number; months: number; amount: string; method: string; sender: string; trx_id: string; status: string; note: string; created_at: number; decided_at: number | null; user_name: string; username: string; user_phone: string; plan_kind: string; plan_until: number | null }
interface Settings {
  signupOpen: boolean; free_ai_per_day: string; free_images_per_day: string; free_papers: string
  price_1: string; price_6: string; price_12: string; pay_bkash: string; pay_nagad: string; pay_note: string
  site_url: string; mail_from: string; mail_user: string; mailPassSet: boolean; mailReady: boolean
}

export function PlansTab() {
  const t = useT()
  const [view, setView] = useState<'requests' | 'settings'>('requests')
  return (
    <div className="space-y-4">
      <Segmented label={t('দেখুন', 'View')} value={view} onChange={setView} options={[
        { value: 'requests', label: t('পেমেন্ট অনুরোধ', 'Payment requests') },
        { value: 'settings', label: t('প্ল্যান ও ইমেইল সেটিং', 'Plan & email settings') },
      ]} />
      {view === 'requests' ? <Requests /> : <SettingsForm />}
    </div>
  )
}

function Requests() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [list, setList] = useState<Sub[] | null>(null)
  const [only, setOnly] = useState<'pending' | 'all'>('pending')
  const [decide, setDecide] = useState<{ sub: Sub; action: 'approve' | 'reject' } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api<Sub[]>('/admin/subscriptions').then(setList, (e) => toast(errorText(e, lang), 'error')), [lang])
  useEffect(() => { load() }, [load])
  const shown = (list ?? []).filter((s) => only === 'all' || s.status === 'pending')
  const method = (m: string) => (m === 'bkash' ? 'bKash' : 'Nagad')

  const run = async () => {
    if (!decide) return
    setBusy(true)
    try {
      await api(`/admin/subscriptions/${decide.sub.id}`, { body: { action: decide.action, note } })
      toast(decide.action === 'approve' ? t('অনুমোদিত — শিক্ষকের আনলিমিটেড চালু হয়েছে', 'Approved — unlimited is on for the teacher') : t('বাতিল করা হয়েছে', 'Rejected'))
      setDecide(null); setNote(''); load()
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy(false) }
  }

  return (
    <Card title={t('পেমেন্ট অনুরোধ', 'Payment requests')} actions={<Segmented size="sm" label={t('ফিল্টার', 'Filter')} value={only} onChange={setOnly} options={[{ value: 'pending', label: t('অপেক্ষমাণ', 'Pending') }, { value: 'all', label: t('সব', 'All') }]} />}>
      {!list ? <div className="grid place-items-center py-10"><Spinner /></div> : !shown.length ? (
        <p className="py-10 text-center text-sm text-slate-500">{only === 'pending' ? t('কোনো অপেক্ষমাণ অনুরোধ নেই', 'No pending requests') : t('এখনো কোনো অনুরোধ নেই', 'No requests yet')}</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {shown.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{s.user_name}</span><span className="text-sm text-slate-500">@{s.username}</span>
                  {s.status === 'pending' ? <Badge color="amber">{t('অপেক্ষমাণ', 'Pending')}</Badge> : s.status === 'approved' ? <Badge color="green">{t('অনুমোদিত', 'Approved')}</Badge> : <Badge color="red">{t('বাতিল', 'Rejected')}</Badge>}</p>
                <p className="text-sm">{t(`${uiNum(s.months)} মাস`, `${s.months} month(s)`)}{s.amount && <> · ৳{uiNum(s.amount)}</>} · {method(s.method)}</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">{t('পাঠিয়েছেন', 'From')} <span className="font-mono">{s.sender}</span> · TrxID <span className="select-all font-mono font-semibold">{s.trx_id}</span></p>
                <p className="text-xs text-slate-500">{fmtDate(s.created_at, lang)}{s.note && ` · ${s.note}`}</p>
              </div>
              {s.status === 'pending' && (
                <div className="flex gap-2">
                  <Button size="sm" icon={<X className="size-4" />} onClick={() => { setNote(''); setDecide({ sub: s, action: 'reject' }) }}>{t('বাতিল', 'Reject')}</Button>
                  <Button size="sm" variant="primary" icon={<Check className="size-4" />} onClick={() => { setNote(''); setDecide({ sub: s, action: 'approve' }) }}>{t('অনুমোদন', 'Approve')}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {decide && (
        <Modal open onClose={() => setDecide(null)} title={decide.action === 'approve' ? t('পেমেন্ট অনুমোদন', 'Approve payment') : t('অনুরোধ বাতিল', 'Reject request')}
          footer={<><Button onClick={() => setDecide(null)}>{t('ফিরে যান', 'Back')}</Button><Button variant={decide.action === 'approve' ? 'primary' : 'danger'} loading={busy} onClick={run}>{decide.action === 'approve' ? t('অনুমোদন দিন', 'Approve') : t('বাতিল করুন', 'Reject')}</Button></>}>
          <div className="space-y-3 text-sm">
            <p>{decide.action === 'approve'
              ? t(`${decide.sub.user_name}-এর ${uiNum(decide.sub.months)} মাসের আনলিমিটেড চালু হবে। আগে ${method(decide.sub.method)}-এ TrxID ${decide.sub.trx_id} দিয়ে টাকা এসেছে কিনা মিলিয়ে নিন।`, `${decide.sub.user_name} gets ${decide.sub.months} month(s) of unlimited use. First check that ${method(decide.sub.method)} shows money with TrxID ${decide.sub.trx_id}.`)
              : t('শিক্ষক তার অ্যাকাউন্ট পাতায় কারণটি দেখতে পাবেন।', 'The teacher sees the reason on their account page.')}</p>
            <Field label={t('নোট (ঐচ্ছিক)', 'Note (optional)')}>{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder={decide.action === 'reject' ? t('যেমন: এই TrxID-তে টাকা পাওয়া যায়নি', 'e.g. No money found for this TrxID') : ''} />}</Field>
          </div>
        </Modal>
      )}
    </Card>
  )
}

function SettingsForm() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [s, setS] = useState<Settings | null>(null)
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState('')
  const [to, setTo] = useState('')
  const load = useCallback(() => api<Settings>('/admin/plan-settings').then(setS, (e) => toast(errorText(e, lang), 'error')), [lang])
  useEffect(() => { load() }, [load])
  if (!s) return <div className="grid place-items-center py-10"><Spinner /></div>
  const set = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setS({ ...s, [k]: e.target.value })

  const save = async (part: string, body: Record<string, unknown>) => {
    setBusy(part)
    try { await api('/admin/settings', { method: 'PUT', body }); toast(t('সংরক্ষিত', 'Saved')); setPass(''); load() }
    catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }
  const test = async () => {
    setBusy('test')
    try { await api('/admin/mail-test', { body: { to } }); toast(t('পরীক্ষামূলক ইমেইল পাঠানো হয়েছে — ইনবক্স দেখুন', 'Test email sent — check the inbox')) }
    catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }
  const num = (k: 'free_ai_per_day' | 'free_images_per_day' | 'free_papers', label: string) => (
    <Field label={label}>{(id) => <Input id={id} type="number" min={0} value={s[k]} onChange={set(k)} />}</Field>
  )

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title={t('নতুন অ্যাকাউন্ট ও ফ্রি প্ল্যান', 'Sign-up & free plan')}>
        <div className="space-y-4 p-4">
          <Switch checked={s.signupOpen} onChange={(v) => setS({ ...s, signupOpen: v })} label={t('শিক্ষকরা নিজে অ্যাকাউন্ট খুলতে পারবেন', 'Teachers can create their own accounts')} description={t('বন্ধ করলে শুধু অ্যাডমিন অ্যাকাউন্ট বানাতে পারবেন।', 'When off, only the admin can add accounts.')} />
          <div className="grid gap-3 sm:grid-cols-3">
            {num('free_ai_per_day', t('দিনে AI ব্যবহার', 'AI uses a day'))}
            {num('free_images_per_day', t('দিনে ছবি/পাতা', 'Pictures a day'))}
            {num('free_papers', t('মোট প্রশ্নপত্র', 'Saved papers'))}
          </div>
          <p className="text-xs text-slate-500">{t('শুধু ফ্রি প্ল্যানের শিক্ষকদের জন্য। স্লাইড ও অ্যাসাইনমেন্টও AI ব্যবহার হিসেবে গোনা হয়।', 'Free plan only. Slides and assignments count as AI uses too.')}</p>
          <Button variant="primary" loading={busy === 'free'} onClick={() => save('free', { signupOpen: s.signupOpen, free_ai_per_day: s.free_ai_per_day, free_images_per_day: s.free_images_per_day, free_papers: s.free_papers })}>{t('সংরক্ষণ', 'Save')}</Button>
        </div>
      </Card>

      <Card title={t('সাবস্ক্রিপশনের দাম ও পেমেন্ট', 'Prices & payment')}>
        <div className="space-y-4 p-4">
          <div className="grid grid-cols-3 gap-3">
            {(['1', '6', '12'] as const).map((m) => (
              <Field key={m} label={t(`${uiNum(m)} মাস (৳)`, `${m} mo (৳)`)}>{(id) => <Input id={id} inputMode="numeric" value={s[`price_${m}`]} onChange={set(`price_${m}`)} placeholder={t('খালি', 'empty')} />}</Field>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('bKash নম্বর', 'bKash number')} hint={t('খালি রাখলে bKash দেখাবে না', 'Empty = not offered')}>{(id) => <Input id={id} type="tel" value={s.pay_bkash} onChange={set('pay_bkash')} placeholder="01XXXXXXXXX" />}</Field>
            <Field label={t('Nagad নম্বর', 'Nagad number')} hint={t('খালি রাখলে Nagad দেখাবে না', 'Empty = not offered')}>{(id) => <Input id={id} type="tel" value={s.pay_nagad} onChange={set('pay_nagad')} placeholder="01XXXXXXXXX" />}</Field>
          </div>
          <Field label={t('শিক্ষকদের জন্য নির্দেশনা (ঐচ্ছিক)', 'Note for teachers (optional)')}>{(id) => <Textarea id={id} rows={2} value={s.pay_note} onChange={set('pay_note')} placeholder={t('যেমন: পার্সোনাল নম্বর, শুধু Send Money করুন', 'e.g. Personal number, use Send Money only')} />}</Field>
          <Button variant="primary" loading={busy === 'pay'} onClick={() => save('pay', { price_1: s.price_1, price_6: s.price_6, price_12: s.price_12, pay_bkash: s.pay_bkash, pay_nagad: s.pay_nagad, pay_note: s.pay_note })}>{t('সংরক্ষণ', 'Save')}</Button>
        </div>
      </Card>

      <Card title={<span className="flex items-center gap-2"><Mail className="size-4.5 text-slate-400" />{t('ইমেইল (পাসওয়ার্ড রিসেটের জন্য)', 'Email (for password resets)')}</span>} className="xl:col-span-2">
        <div className="space-y-4 p-4">
          <p className={cx('rounded-lg px-3 py-2 text-sm', s.mailReady ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200')}>
            {s.mailReady ? t('ইমেইল চালু আছে। "পরীক্ষা করুন" দিয়ে যাচাই করে নিন।', 'Email is set up. Use "Test" to check it.')
              : t('ইমেইল চালু নেই — শিক্ষকরা "পাসওয়ার্ড ভুলে গেছি" ব্যবহার করতে পারবেন না।', 'Email is not set up — teachers cannot use "Forgot password".')}
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
            <li>{t('যে Gmail থেকে ইমেইল যাবে, তার Google অ্যাকাউন্টে 2-Step Verification চালু করুন।', 'Turn on 2-Step Verification in the Google account of the sending Gmail.')}</li>
            <li>{t('myaccount.google.com/apppasswords এ গিয়ে একটি App Password বানান (১৬ অক্ষর)।', 'At myaccount.google.com/apppasswords create an App Password (16 letters).')}</li>
            <li>{t('নিচে Gmail ঠিকানা আর App Password দিন — পাসওয়ার্ডটি এনক্রিপ্ট করে রাখা হয়, আর কখনো দেখানো হয় না।', 'Enter the Gmail address and App Password below — the password is stored encrypted and never shown again.')}</li>
          </ol>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Gmail ঠিকানা', 'Gmail address')}>{(id) => <Input id={id} type="email" value={s.mail_user} onChange={set('mail_user')} placeholder="name@gmail.com" autoComplete="off" />}</Field>
            <Field label="App Password" hint={s.mailPassSet ? t('দেওয়া আছে — বদলাতে চাইলে নতুনটি লিখুন', 'Set — type a new one to change it') : undefined}>
              {(id) => <Input id={id} type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" placeholder={s.mailPassSet ? '••••••••••••••••' : ''} />}</Field>
            <Field label={t('প্রেরকের নাম', 'Sender name')}>{(id) => <Input id={id} value={s.mail_from} onChange={set('mail_from')} placeholder="QuestionLens" />}</Field>
            <Field label={t('ওয়েবসাইটের ঠিকানা', 'Website address')} hint={t('রিসেট লিংক এই ঠিকানায় যাবে; খালি = যে ঠিকানা থেকে অনুরোধ এসেছে', 'Reset links point here; empty = the address the request came to')}>
              {(id) => <Input id={id} type="url" value={s.site_url} onChange={set('site_url')} placeholder="https://example.com" />}</Field>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button variant="primary" loading={busy === 'mail'} onClick={() => save('mail', { mail_user: s.mail_user, mail_from: s.mail_from, site_url: s.site_url, ...(pass ? { mail_pass: pass } : {}) })}>{t('সংরক্ষণ', 'Save')}</Button>
            <div className="ml-auto flex flex-wrap items-end gap-2">
              <Field label={t('পরীক্ষার ইমেইল যাবে', 'Send a test to')}>{(id) => <Input id={id} type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder={s.mail_user || 'name@gmail.com'} />}</Field>
              <Button icon={<Send className="size-4" />} loading={busy === 'test'} disabled={!s.mailReady} onClick={test}>{t('পরীক্ষা করুন', 'Test')}</Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
