// Admin: subscription requests (approve / reject) and the sign-up, free plan, payment and email settings.
import { useCallback, useEffect, useState } from 'react'
import { Check, X, Mail, Send, Plus, Trash2 } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { Badge, Button, Card, Field, Input, PasswordInput, Modal, Segmented, Spinner, Switch, Textarea, toast, cx } from '../components/ui.tsx'
import { PAY_NAME, type PayMethod } from '../components/PayLogo.tsx'
import { fmtDate } from '../lib/util.ts'
import { planFeatures } from '../lib/planFeatures.ts'
import { CUSTOM_MAX_TAKA } from '../../../shared/credits.ts'

interface Sub { id: number; user_id: number; kind: string; item_name: string; credits: number; months: number; amount: string; method: string; sender: string; trx_id: string; status: string; note: string; created_at: number; decided_at: number | null; user_name: string; username: string; user_phone: string; plan_kind: string; plan_until: number | null }
interface Settings {
  signupOpen: boolean; free_ai_per_day: string; free_images_per_day: string; free_papers: string
  price_1: string; price_6: string; price_12: string; pay_bkash: string; pay_nagad: string; pay_upay: string; pay_note: string
  site_url: string; mail_from: string; mail_user: string; mailPassSet: boolean; mailReady: boolean
  packages: Pkg[]; credit_packs: Pack[]; credit_rate: string; credit_min_taka: string; share_runs_per_credit: string
}
interface Pkg { id: string; name: string; ai: number; images: number; papers: number; prices: Record<string, string> }
interface Pack { id: string; credits: number; price: string }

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
  const method = (m: string) => PAY_NAME[m as PayMethod] ?? m
  const what = (s: Sub) => s.kind === 'credits' ? t(`${uiNum(s.credits)} ক্রেডিট${s.item_name ? ` (${s.item_name})` : ''}`, `${s.credits} credits${s.item_name ? ' (own amount)' : ''}`)
    : `${s.kind === 'package' ? t(`প্যাকেজ ${s.item_name}`, `Package ${s.item_name}`) : t('আনলিমিটেড', 'Unlimited')} · ${t(`${uiNum(s.months)} মাস`, `${s.months} month(s)`)}`

  const run = async () => {
    if (!decide) return
    setBusy(true)
    try {
      await api(`/admin/subscriptions/${decide.sub.id}`, { body: { action: decide.action, note } })
      toast(decide.action === 'approve' ? t('অনুমোদিত — শিক্ষকের জন্য চালু হয়েছে', 'Approved — it is on for the teacher') : t('বাতিল করা হয়েছে', 'Rejected'))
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
                <p className="text-sm">{what(s)}{s.amount && <> · ৳{uiNum(s.amount)}</>} · {method(s.method)}</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">{t('নম্বরের শেষ ৪ সংখ্যা', 'Number ending')} <span className="font-mono font-semibold">{s.sender.length > 4 ? s.sender : `…${s.sender}`}</span> · TrxID <span className="select-all font-mono font-semibold">{s.trx_id}</span></p>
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
              ? t(`${decide.sub.user_name} পাবেন: ${what(decide.sub)}। আগে ${method(decide.sub.method)}-এ TrxID ${decide.sub.trx_id} দিয়ে টাকা এসেছে কিনা মিলিয়ে নিন।`, `${decide.sub.user_name} gets: ${what(decide.sub)}. First check that ${method(decide.sub.method)} shows money with TrxID ${decide.sub.trx_id}.`)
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

      <Card title={t('আনলিমিটেডের দাম ও পেমেন্ট', 'Unlimited prices & payment')}>
        <div className="space-y-4 p-4">
          <div className="grid grid-cols-3 gap-3">
            {(['1', '6', '12'] as const).map((m) => (
              <Field key={m} label={t(`${uiNum(m)} মাস (৳)`, `${m} mo (৳)`)}>{(id) => <Input id={id} inputMode="numeric" value={s[`price_${m}`]} onChange={set(`price_${m}`)} placeholder={t('খালি', 'empty')} />}</Field>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('bKash নম্বর', 'bKash number')} hint={t('খালি রাখলে bKash দেখাবে না', 'Empty = not offered')}>{(id) => <Input id={id} type="tel" value={s.pay_bkash} onChange={set('pay_bkash')} placeholder="01XXXXXXXXX" />}</Field>
            <Field label={t('Nagad নম্বর', 'Nagad number')} hint={t('খালি রাখলে Nagad দেখাবে না', 'Empty = not offered')}>{(id) => <Input id={id} type="tel" value={s.pay_nagad} onChange={set('pay_nagad')} placeholder="01XXXXXXXXX" />}</Field>
            <Field label={t('Upay নম্বর', 'Upay number')} hint={t('খালি রাখলে Upay দেখাবে না', 'Empty = not offered')}>{(id) => <Input id={id} type="tel" value={s.pay_upay} onChange={set('pay_upay')} placeholder="01XXXXXXXXX" />}</Field>
          </div>
          <Field label={t('শিক্ষকদের জন্য নির্দেশনা (ঐচ্ছিক)', 'Note for teachers (optional)')}>{(id) => <Textarea id={id} rows={2} value={s.pay_note} onChange={set('pay_note')} placeholder={t('যেমন: পার্সোনাল নম্বর, শুধু Send Money করুন', 'e.g. Personal number, use Send Money only')} />}</Field>
          <Button variant="primary" loading={busy === 'pay'} onClick={() => save('pay', { price_1: s.price_1, price_6: s.price_6, price_12: s.price_12, pay_bkash: s.pay_bkash, pay_nagad: s.pay_nagad, pay_upay: s.pay_upay, pay_note: s.pay_note })}>{t('সংরক্ষণ', 'Save')}</Button>
        </div>
      </Card>

      <OffersCard s={s} setS={setS} busy={busy === 'offers'} onSave={() => save('offers', { packages: s.packages, credit_packs: s.credit_packs, credit_rate: s.credit_rate, credit_min_taka: s.credit_min_taka, share_runs_per_credit: s.share_runs_per_credit })} />

      <TeacherPreview s={s} />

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
              {(id) => <PasswordInput id={id} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" placeholder={s.mailPassSet ? '••••••••••••••••' : ''} />}</Field>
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

/** Limit packages (limits for a price and time) and credit packs (pay once, used past the daily limit). */
function OffersCard({ s, setS, busy, onSave }: { s: Settings; setS: (v: Settings) => void; busy: boolean; onSave: () => void }) {
  const t = useT()
  const setPkg = (i: number, p: Partial<Pkg>) => setS({ ...s, packages: s.packages.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  const setPack = (i: number, p: Partial<Pack>) => setS({ ...s, credit_packs: s.credit_packs.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  const n = (v: string) => Math.max(0, Math.floor(Number(v)) || 0)
  const bad = creditError(s, t)
  return (
    <Card title={t('লিমিট প্যাকেজ ও ক্রেডিট', 'Limit packages & credits')} className="xl:col-span-2">
      <div className="space-y-5 p-4">
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('প্যাকেজ: নির্দিষ্ট মেয়াদে বেশি দৈনিক লিমিট। দাম খালি রাখলে শিক্ষকরা কিনতে পারবেন না ("দাম শীঘ্রই" দেখাবে)।', 'Packages: higher daily limits for a time. Empty price = not for sale yet ("Price soon").')}</p>
          {s.packages.map((p, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-4 lg:grid-cols-8 dark:border-slate-700">
              <Field label={t('নাম', 'Name')}>{(id) => <Input id={id} value={p.name} onChange={(e) => setPkg(i, { name: e.target.value })} maxLength={40} />}</Field>
              <Field label={t('দিনে AI', 'AI a day')}>{(id) => <Input id={id} type="number" min={0} value={p.ai} onChange={(e) => setPkg(i, { ai: n(e.target.value) })} />}</Field>
              <Field label={t('দিনে ছবি', 'Pictures a day')}>{(id) => <Input id={id} type="number" min={0} value={p.images} onChange={(e) => setPkg(i, { images: n(e.target.value) })} />}</Field>
              <Field label={t('প্রশ্নপত্র', 'Papers')}>{(id) => <Input id={id} type="number" min={0} value={p.papers} onChange={(e) => setPkg(i, { papers: n(e.target.value) })} />}</Field>
              {(['1', '6', '12'] as const).map((m) => (
                <Field key={m} label={t(`${uiNum(m)} মাস (৳)`, `${m} mo (৳)`)}>{(id) => <Input id={id} inputMode="numeric" value={p.prices[m] ?? ''} placeholder={t('খালি', 'empty')} onChange={(e) => setPkg(i, { prices: { ...p.prices, [m]: e.target.value.replace(/[^\d]/g, '') } })} />}</Field>
              ))}
              <div className="flex items-end"><Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setS({ ...s, packages: s.packages.filter((_, j) => j !== i) })}>{t('মুছুন', 'Remove')}</Button></div>
            </div>
          ))}
          {s.packages.length < 6 && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setS({ ...s, packages: [...s.packages, { id: '', name: '', ai: 10, images: 20, papers: 10, prices: { '1': '', '6': '', '12': '' } }] })}>{t('প্যাকেজ যোগ করুন', 'Add package')}</Button>}
        </div>
        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('ক্রেডিট: দৈনিক লিমিট শেষ হলে খরচ হয় — ১ বার AI = ১, ১টি ছবি/পাতা = ১। মেয়াদ নেই।', 'Credits: spent once the daily limit is used up — 1 AI use = 1, 1 picture/page = 1. They never expire.')}</p>
          {/* teachers can also type their own amount; the server works out the credits from these two numbers */}
          <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3 dark:bg-slate-800/50">
            <Field label={t('১ টাকায় কত বার AI', 'AI uses per taka')} hint={t('০.০১ থেকে ১০০', '0.01 to 100')}>{(id) => <Input id={id} inputMode="decimal" value={s.credit_rate} onChange={(e) => setS({ ...s, credit_rate: e.target.value.replace(/[^\d.০-৯]/g, '') })} />}</Field>
            <Field label={t('নিজের মতো কিনতে সর্বনিম্ন (৳)', 'Own amount, at least (৳)')} hint={t(`১ থেকে ${uiNum(CUSTOM_MAX_TAKA)}`, `1 to ${CUSTOM_MAX_TAKA}`)}>{(id) => <Input id={id} inputMode="numeric" value={s.credit_min_taka} onChange={(e) => setS({ ...s, credit_min_taka: e.target.value.replace(/[^\d০-৯]/g, '') })} />}</Field>
            <Field label={t('শেয়ার পুরস্কার: কয়টি AI ব্যবহারে ১ ক্রেডিট', 'Share reward: AI uses per credit')} hint={t('০ = বন্ধ, সর্বোচ্চ ১০০', '0 = off, at most 100')}>{(id) => <Input id={id} inputMode="numeric" value={s.share_runs_per_credit} onChange={(e) => setS({ ...s, share_runs_per_credit: e.target.value.replace(/[^\d০-৯]/g, '') })} />}</Field>
            <p className="text-xs text-slate-500 sm:col-span-3">{t(`শিক্ষক নিজে টাকার পরিমাণ লিখে ক্রেডিট কিনতে পারেন (সর্বোচ্চ ৳${uiNum(CUSTOM_MAX_TAKA)})। ক্রেডিট = টাকা × হার।`, `Teachers can type their own amount (up to ৳${CUSTOM_MAX_TAKA}). Credits = taka × rate.`)}{' '}
              {Number(digits(s.share_runs_per_credit)) > 0
                ? t(`প্রশ্ন ব্যাংকে ${uiNum(digits(s.share_runs_per_credit))}টি আলাদা AI ব্যবহারের প্রশ্ন শেয়ার করলে শিক্ষক ১ ক্রেডিট পান।`, `Sharing the questions of ${digits(s.share_runs_per_credit)} different AI uses earns a teacher 1 credit.`)
                : t('শেয়ার পুরস্কার এখন বন্ধ — বন্ধ থাকার সময়ের শেয়ারে পরে ক্রেডিট হবে না।', 'The share reward is off — shares made while it is off never earn credits later.')}</p>
            {bad && <p role="alert" className="text-sm font-medium text-red-600 sm:col-span-3">{bad}</p>}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {s.credit_packs.map((c, i) => (
              <div key={i} className="flex items-end gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <Field label={t('ক্রেডিট', 'Credits')}>{(id) => <Input id={id} type="number" min={1} value={c.credits} onChange={(e) => setPack(i, { credits: n(e.target.value) })} />}</Field>
                <Field label={t('দাম (৳)', 'Price (৳)')}>{(id) => <Input id={id} inputMode="numeric" value={c.price} placeholder={t('খালি', 'empty')} onChange={(e) => setPack(i, { price: e.target.value.replace(/[^\d]/g, '') })} />}</Field>
                <IconBtn label={t('মুছুন', 'Remove')} onClick={() => setS({ ...s, credit_packs: s.credit_packs.filter((_, j) => j !== i) })} />
              </div>
            ))}
          </div>
          {s.credit_packs.length < 6 && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setS({ ...s, credit_packs: [...s.credit_packs, { id: '', credits: 100, price: '' }] })}>{t('ক্রেডিট প্যাক যোগ করুন', 'Add credit pack')}</Button>}
        </div>
        <Button variant="primary" loading={busy} disabled={!!bad} onClick={onSave}>{t('সংরক্ষণ', 'Save')}</Button>
      </div>
    </Card>
  )
}

/** Bangla digits count the same as 0-9. */
const digits = (v: string) => String(v ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).trim()
/** The same checks the server makes on the credit numbers, so a bad one is seen before saving. */
function creditError(s: Settings, t: (bn: string, en: string) => string): string | null {
  const rate = Number(digits(s.credit_rate)), min = Number(digits(s.credit_min_taka)), share = Number(digits(s.share_runs_per_credit))
  if (!digits(s.credit_rate) || !(rate >= 0.01 && rate <= 100)) return t('১ টাকায় কত বার AI — ০.০১ থেকে ১০০ এর মধ্যে দিন', 'AI uses per taka must be 0.01 to 100')
  if (!digits(s.credit_min_taka) || !Number.isInteger(min) || min < 1 || min > CUSTOM_MAX_TAKA) return t(`সর্বনিম্ন টাকা ১ থেকে ${uiNum(CUSTOM_MAX_TAKA)} এর মধ্যে পূর্ণ সংখ্যা দিন`, `The least amount must be a whole number from 1 to ${CUSTOM_MAX_TAKA}`)
  if (!digits(s.share_runs_per_credit) || !Number.isInteger(share) || share < 0 || share > 100) return t('শেয়ার পুরস্কার ০ থেকে ১০০ এর মধ্যে পূর্ণ সংখ্যা দিন (০ = বন্ধ)', 'Share reward must be a whole number from 0 to 100 (0 = off)')
  if (Math.floor(min * rate + 1e-9) < 1) return t('সর্বনিম্ন টাকায় অন্তত ১ ক্রেডিট হতে হবে — হার বা সর্বনিম্ন টাকা বাড়ান', 'The least amount must buy at least 1 credit — raise the rate or the amount')
  return null
}

/** What teachers see on the subscription page, from the numbers in the form (before or after saving). */
function TeacherPreview({ s }: { s: Settings }) {
  const t = useT()
  const price = (p: Record<string, string>) => (['1', '6', '12'] as const).filter((m) => p[m]).map((m) => t(`${uiNum(m)} মাস ৳${uiNum(p[m])}`, `${m} mo ৳${p[m]}`)).join(' · ') || t('দাম দেওয়া নেই — কেনা যাবে না', 'No price — not for sale')
  const limits = (ai: number | string, img: number | string, papers: number | string) => t(`দিনে ${uiNum(ai)} বার AI · ${uiNum(img)}টি ছবি/পাতা · ${uiNum(papers)}টি প্রশ্নপত্র`, `${ai} AI uses · ${img} pictures/pages a day · ${papers} papers`)
  const sharePer = Math.max(0, Math.floor(Number(digits(s.share_runs_per_credit))) || 0)
  const groups = planFeatures(t, { rate: Number(digits(s.credit_rate)) || 1, minTaka: Number(digits(s.credit_min_taka)) || 1, sharePer })
  const packs = s.credit_packs.filter((c) => c.price)
  return (
    <Card title={t('শিক্ষকরা যা দেখেন (সাবস্ক্রিপশন পাতা)', 'What teachers see (subscription page)')} className="xl:col-span-2"
      actions={<a href="/#/plans" target="_blank" rel="noopener" className="text-sm font-medium text-brand-600 hover:underline">{t('পাতাটি খুলুন', 'Open the page')}</a>}>
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div className="space-y-2 text-sm">
          <p className="text-xs text-slate-500">{t('ফর্মে লেখা সংখ্যা থেকে দেখানো হচ্ছে — সংরক্ষণ না করা পর্যন্ত শিক্ষকরা পুরনোটাই দেখবেন।', 'Built from the numbers in the form — teachers see the saved ones until you save.')}</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
            <li className="px-3 py-2"><b>{t('ফ্রি', 'Free')}</b> — {limits(s.free_ai_per_day || 0, s.free_images_per_day || 0, s.free_papers || 0)}</li>
            {s.packages.map((p, i) => <li key={p.id || i} className="px-3 py-2"><b>{p.name || t('নামহীন প্যাকেজ', 'Unnamed package')}</b> — {limits(p.ai, p.images, p.papers)}<span className="block text-xs text-slate-500">{price(p.prices)}</span></li>)}
            <li className="px-3 py-2"><b>{t('আনলিমিটেড', 'Unlimited')}</b> — {t('দৈনিক সীমা নেই', 'No daily limits')}<span className="block text-xs text-slate-500">{price({ '1': s.price_1, '6': s.price_6, '12': s.price_12 })}</span></li>
            <li className="px-3 py-2"><b>{t('ক্রেডিট', 'Credits')}</b> — {t(`১ টাকা = ${uiNum(digits(s.credit_rate) || '1')} বার AI; নিজের মতো সর্বনিম্ন ৳${uiNum(digits(s.credit_min_taka) || '1')}`, `1 taka = ${digits(s.credit_rate) || 1} AI uses; own amount from ৳${digits(s.credit_min_taka) || 1}`)}
              <span className="block text-xs text-slate-500">{packs.length ? t(`তৈরি প্যাক: ${packs.map((c) => `${uiNum(c.credits)} = ৳${uiNum(c.price)}`).join(', ')}`, `Ready packs: ${packs.map((c) => `${c.credits} = ৳${c.price}`).join(', ')}`) : t('কোনো তৈরি প্যাক বিক্রিতে নেই', 'No ready pack on sale')}</span></li>
            <li className="px-3 py-2"><b>{t('শেয়ার পুরস্কার', 'Share reward')}</b> — {sharePer ? t(`${uiNum(sharePer)}টি আলাদা AI ব্যবহারের প্রশ্ন শেয়ার = ১ ক্রেডিট`, `${sharePer} AI uses shared = 1 credit`) : t('বন্ধ', 'Off')}</li>
          </ul>
        </div>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-slate-500">{t('সব প্ল্যানে এই সব সুবিধা আছে; তফাত শুধু দৈনিক সীমায়।', 'Every plan has all of these; only the daily limits differ.')}</p>
          {groups.map((g) => (
            <div key={g.title}>
              <p className="font-semibold text-slate-600 dark:text-slate-300">{g.title}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600 dark:text-slate-400">{g.items.map((f) => <li key={f.name}>{f.name}{f.detail && <span className="text-xs text-slate-500"> — {f.detail}</span>}</li>)}</ul>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}
const IconBtn = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" title={label} aria-label={label} onClick={onClick} className="mb-1 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"><Trash2 className="size-4" /></button>
)
