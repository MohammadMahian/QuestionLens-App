import { useEffect, useState } from 'react'
import { KeyRound, LogOut, Crown, Share2, MonitorSmartphone, Trash2, Pencil, Check, Copy } from 'lucide-react'
import { useAuth } from '../store/auth.ts'
import { EmailVerify } from '../components/EmailVerify.tsx'
import { Avatar, squarePicture } from '../components/Avatar.tsx'
import { PayLogo, PAY_METHODS, PAY_NAME, type PayMethod } from '../components/PayLogo.tsx'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { Badge, Button, Card, Field, Input, PasswordInput, Modal, Switch, toast, cx } from '../components/ui.tsx'

export interface PlanInfo {
  plan: 'free' | 'paid' | 'unlimited'; planKind: string; until: number | null
  limits: { aiPerDay: number; imagesPerDay: number; papers: number }
  /** the free plan's limits for this teacher, without a package */
  free?: { aiPerDay: number; imagesPerDay: number; papers: number }
  used: { ai: number; images: number; papers: number }
  prices: Record<string, string>
  payment: { bkash: string; nagad: string; upay: string; note: string }
  limitRequest: { note: string; at: number } | null
  packages: { id: string; name: string; ai: number; images: number; papers: number; prices: Record<string, string> }[]
  creditPacks: { id: string; credits: number; price: string }[]
  credits: number
  package: { id: string; name: string; until: number } | null
  /** credits by the taka: AI uses for each taka, and the least and most for an amount of the teacher's own */
  creditRate?: number; creditMin?: number; creditMax?: number
  /** the admin's share reward: AI uses whose questions are shared for 1 credit (0 = off) */
  sharePerCredit?: number
  /** share reward: AI uses whose questions were shared, credits earned, and uses left to the next credit (null for admins or when off) */
  share?: { runs: number; earned: number; perCredit: number; toNext: number } | null
  requests: { id: number; kind: string; itemName: string; credits: number; months: number; amount: string; method: string; trxId: string; status: string; note: string; createdAt: number }[]
}

const date = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function AccountPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const user = useAuth((s) => s.user)!
  const [plan, setPlan] = useState<PlanInfo | null>(null)
  const loadPlan = () => api<PlanInfo>('/me/plan').then(setPlan, () => {})
  useEffect(() => { loadPlan() }, [])

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">{t('অ্যাকাউন্ট', 'Account')}</h1>
      <ProfileCard />
      <EmailVerify />
      {plan && <PlanCard plan={plan} reload={loadPlan} />}
      <Card title={<span className="flex items-center gap-2"><Share2 className="size-4.5 text-slate-400" />{t('প্রশ্ন শেয়ার', 'Sharing questions')}</span>}>
        <div className="p-5">
          <Switch checked={user.autoShare !== false} label={t('নতুন প্রশ্ন নিজে থেকেই প্রশ্নব্যাংকে শেয়ার হবে', 'New questions are shared to the question bank automatically')}
            description={t('চালু থাকলে আপনার বানানো প্রশ্ন অন্য শিক্ষকরাও প্রশ্নব্যাংকে দেখতে ও ব্যবহার করতে পারবেন। বন্ধ করলে শুধু আপনি দেখবেন।', 'When on, other teachers can see and use the questions you make. Turn off to keep them to yourself.')}
            onChange={async (on) => {
              try { await api('/me/auto-share', { method: 'PUT', body: { on } }); useAuth.setState({ user: { ...user, autoShare: on } }) }
              catch (e) { toast(errorText(e, lang), 'error') }
            }} />
        </div>
      </Card>
      <PasswordCard />
      <SessionsCard />
      {user.role !== 'admin' && <DeleteCard />}
    </div>
  )
}

function ProfileCard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const user = useAuth((s) => s.user)!
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ name: '', phone: '', email: '', institution: '', password: '' })
  const [profile, setProfile] = useState<Record<string, unknown>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { api<Record<string, unknown>>('/profile').then((p) => setProfile(p ?? {}), () => {}) }, [])
  const open = () => { setF({ name: user.name, phone: user.phone ?? '', email: user.email ?? '', institution: String(profile.institution ?? ''), password: '' }); setEdit(true) }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const emailChanged = f.email.trim().toLowerCase() !== String(user.email ?? '').toLowerCase()
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { user: u } = await api<{ user: typeof user }>('/me', { method: 'PUT', body: { name: f.name, phone: f.phone, email: f.email, ...(emailChanged ? { password: f.password } : {}) } })
      if (f.institution.trim() !== String(profile.institution ?? '')) {
        const next = { ...profile, institution: f.institution.trim() }
        await api('/profile', { method: 'PUT', body: next }); setProfile(next)
      }
      useAuth.setState({ user: u }); setEdit(false)
      toast(t('তথ্য সংরক্ষিত', 'Saved'))
    } catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }

  const [busyPic, setBusyPic] = useState(false)
  const setPicture = async (file: File | null) => {
    setBusyPic(true)
    try {
      const image = file ? await squarePicture(file) : ''
      const { user: u } = await api<{ user: typeof user }>('/me/avatar', { method: 'PUT', body: { image } })
      useAuth.setState({ user: u }); toast(file ? t('ছবি যোগ হয়েছে', 'Picture added') : t('ছবি সরানো হয়েছে', 'Picture removed'))
    } catch (e) { toast(e instanceof Error && e.message === 'not_image' ? t('একটি ছবি ফাইল বাছুন', 'Pick a picture file') : errorText(e, lang), 'error') } finally { setBusyPic(false) }
  }
  const row = (label: string, v: string) => (
    <div className="flex gap-3 py-1.5 text-sm"><span className="w-28 shrink-0 text-slate-500">{label}</span><span className="min-w-0 break-words">{v || <span className="text-slate-400">—</span>}</span></div>
  )
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4 p-5">
        {/* profile picture: tap to add or change */}
        <div className="flex flex-col items-center gap-1">
          <label title={t('ছবি যোগ বা বদলান', 'Add or change picture')} className="group relative grid size-16 cursor-pointer place-items-center overflow-hidden rounded-full bg-brand-50 text-brand-600 ring-1 ring-slate-200 dark:bg-brand-500/15 dark:ring-slate-700">
            <Avatar user={user} className="size-16" iconClass="size-8 !text-brand-600" />
            <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[10px] text-white opacity-0 transition group-hover:opacity-100 max-sm:opacity-100">{busyPic ? '…' : t('ছবি', 'Photo')}</span>
            <input type="file" accept="image/*" className="sr-only" disabled={busyPic} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPicture(f) }} />
          </label>
          {user.avatarAt && <button type="button" className="text-xs text-slate-500 hover:text-red-600" disabled={busyPic} onClick={() => setPicture(null)}>{t('ছবি সরান', 'Remove')}</button>}
        </div>
        <div className="min-w-0">
          <p className="text-lg font-semibold">{user.name}</p>
          <p className="text-sm text-slate-500">@{user.username}</p>
        </div>
        <div className="ml-auto flex gap-2">
          {!edit && <Button icon={<Pencil className="size-4" />} onClick={open}>{t('বদলান', 'Edit')}</Button>}
          <Button icon={<LogOut className="size-4" />} onClick={() => useAuth.getState().logout()}>{t('লগ আউট', 'Log out')}</Button>
        </div>
      </div>
      {!edit ? (
        <div className="border-t border-slate-100 px-5 py-3 dark:border-slate-800">
          {row(t('মোবাইল', 'Mobile'), user.phone ?? '')}
          {row(t('ইমেইল', 'Email'), user.email ?? '')}
          {row(t('প্রতিষ্ঠান', 'Institution'), String(profile.institution ?? ''))}
        </div>
      ) : (
        <form onSubmit={save} className="space-y-3 border-t border-slate-100 p-5 dark:border-slate-800">
          <Field label={t('নাম', 'Name')}>{(id) => <Input id={id} value={f.name} onChange={set('name')} required />}</Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('মোবাইল নম্বর', 'Mobile number')}>{(id) => <Input id={id} type="tel" value={f.phone} onChange={set('phone')} placeholder="01XXXXXXXXX" required={user.role !== 'admin'} />}</Field>
            <Field label={t('ইমেইল', 'Email')} hint={t('পাসওয়ার্ড ভুলে গেলে এই ইমেইলে লিংক যাবে', 'Password reset links go here')}>{(id) => <Input id={id} type="email" value={f.email} onChange={set('email')} required={user.role !== 'admin'} />}</Field>
          </div>
          {emailChanged && <Field label={t('বর্তমান পাসওয়ার্ড', 'Current password')} hint={t('ইমেইল বদলাতে পাসওয়ার্ড লাগবে', 'Needed to change the email')}>{(id) => <PasswordInput id={id} value={f.password} onChange={set('password')} autoComplete="current-password" required />}</Field>}
          <Field label={t('প্রতিষ্ঠানের নাম', 'Institution name')} hint={t('প্রশ্নপত্রের শিরোনামে বসবে', 'Used in the paper header')}>{(id) => <Input id={id} value={f.institution} onChange={set('institution')} />}</Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" loading={busy} icon={<Check className="size-4" />}>{t('সংরক্ষণ', 'Save')}</Button>
            <Button type="button" onClick={() => setEdit(false)}>{t('বাতিল', 'Cancel')}</Button>
          </div>
        </form>
      )}
    </Card>
  )
}

/** `noBuy`: the subscription page has its own buy button above, so it hides this one */
export function PlanCard({ plan, reload, noBuy = false }: { plan: PlanInfo; reload: () => void; noBuy?: boolean }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [buy, setBuy] = useState(false)
  const pending = plan.requests.find((r) => r.status === 'pending')
  const meter = (label: string, used: number, max: number) => (
    <div className="space-y-1">
      <div className="flex justify-between text-sm"><span>{label}</span><span className={cx('tabular-nums', used >= max && 'font-semibold text-red-600')}>{uiNum(Math.min(used, max))} / {uiNum(max)}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={cx('h-full rounded-full', used >= max ? 'bg-red-500' : 'bg-brand-500')} style={{ width: `${max ? Math.min(100, (used / max) * 100) : 100}%` }} /></div>
    </div>
  )
  const statusBadge = (s: string) => s === 'pending' ? <Badge color="amber">{t('যাচাই হচ্ছে', 'Pending')}</Badge> : s === 'approved' ? <Badge color="green">{t('অনুমোদিত', 'Approved')}</Badge> : <Badge color="red">{t('বাতিল', 'Rejected')}</Badge>

  return (
    <Card title={<span className="flex items-center gap-2"><Crown className="size-4.5 text-amber-500" />{t('প্ল্যান', 'Plan')}</span>}>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          {plan.plan === 'free' && !plan.package && <Badge>{t('ফ্রি', 'Free')}</Badge>}
          {plan.plan === 'free' && plan.package && <><Badge color="brand">{plan.package.name}</Badge><span className="text-sm text-slate-500">{t(`মেয়াদ ${date(plan.package.until, lang)} পর্যন্ত`, `Valid until ${date(plan.package.until, lang)}`)}</span></>}
          {plan.plan === 'free' && plan.credits > 0 && <Badge color="amber">{t(`${uiNum(plan.credits)} ক্রেডিট`, `${plan.credits} credits`)}</Badge>}
          {plan.plan === 'paid' && <Badge color="green">{t('আনলিমিটেড (সাবস্ক্রিপশন)', 'Unlimited (subscription)')}</Badge>}
          {plan.plan === 'unlimited' && <Badge color="green">{t('আনলিমিটেড', 'Unlimited')}</Badge>}
          {plan.plan === 'paid' && plan.until && <span className="text-sm text-slate-500">{t(`মেয়াদ ${date(plan.until, lang)} পর্যন্ত`, `Valid until ${date(plan.until, lang)}`)}</span>}
          {plan.plan === 'free' && plan.planKind === 'paid' && plan.until && <span className="text-sm text-red-600">{t(`সাবস্ক্রিপশনের মেয়াদ ${date(plan.until, lang)} এ শেষ হয়েছে`, `Subscription ended on ${date(plan.until, lang)}`)}</span>}
          {plan.plan !== 'unlimited' && !pending && !noBuy && <Button size="sm" variant="primary" className="ml-auto" icon={<Crown className="size-4" />} onClick={() => setBuy(true)}>{plan.plan === 'paid' ? t('মেয়াদ বাড়ান', 'Extend') : t('আনলিমিটেড নিন', 'Go unlimited')}</Button>}
        </div>
        {plan.plan === 'free' && (
          <div className="space-y-3">
            {meter(t('আজ AI ব্যবহার (প্রশ্ন, স্লাইড, অ্যাসাইনমেন্ট, নোট)', 'AI uses today (questions, slides, assignments, notes)'), plan.used.ai, plan.limits.aiPerDay)}
            {meter(t('আজ ছবি/পাতা', 'Pictures/pages today'), plan.used.images, plan.limits.imagesPerDay)}
            {meter(t('সংরক্ষিত প্রশ্নপত্র', 'Saved papers'), plan.used.papers, plan.limits.papers)}
            <p className="text-xs text-slate-500">{t('দৈনিক সীমা প্রতিদিন রাত ১২টায় আবার শুরু হয়।', 'Daily limits reset at midnight.')}{plan.credits > 0 && t(' সীমা শেষ হলে ক্রেডিট থেকে কাটা হবে।', ' Past the limit, credits are used.')}</p>
            <LimitRequest sent={plan.limitRequest} onSent={reload} />
          </div>
        )}
        {plan.share && <ShareReward share={plan.share} />}
        {pending && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{t('আপনার পেমেন্ট যাচাই হচ্ছে। অ্যাডমিন অনুমোদন দিলেই চালু হবে।', 'Your payment is being checked. It starts once the admin approves it.')}</p>}
        {plan.requests.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-slate-500">{t('পেমেন্টের ইতিহাস', 'Payment history')}</summary>
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {plan.requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span>{r.kind === 'credits' ? t(`${uiNum(r.credits)} ক্রেডিট`, `${r.credits} credits`) : <>{r.kind === 'package' ? `${r.itemName} · ` : t('আনলিমিটেড · ', 'Unlimited · ')}{t(`${uiNum(r.months)} মাস`, `${r.months} month${r.months > 1 ? 's' : ''}`)}</>}</span>
                  {r.amount && <span className="text-slate-500">৳{uiNum(r.amount)}</span>}
                  <span className="text-slate-500">{PAY_NAME[r.method as PayMethod] ?? r.method} · {r.trxId}</span>
                  <span className="ml-auto">{statusBadge(r.status)}</span>
                  {r.note && <span className="w-full text-xs text-slate-500">{r.note}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <BuyModal open={buy} onClose={() => setBuy(false)} plan={plan} onDone={() => { setBuy(false); reload() }} />
    </Card>
  )
}

/** Share reward: questions from the admin's number of different AI uses shared = 1 credit. One step per AI use counted so far. */
function ShareReward({ share }: { share: NonNullable<PlanInfo['share']> }) {
  const t = useT()
  const done = share.perCredit - share.toNext
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
      <Share2 className="size-4.5 shrink-0 text-brand-600" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{t(`আরও ${uiNum(share.toNext)} বার AI-এর প্রশ্ন শেয়ার করলে ১ ক্রেডিট`, `Share questions from ${share.toNext} more AI use${share.toNext > 1 ? 's' : ''} to earn 1 credit`)}</p>
        <p className="text-xs text-slate-500">{t(`প্রতি ${uiNum(share.perCredit)}টি আলাদা AI ব্যবহারের প্রশ্ন শেয়ার = ১ ক্রেডিট (১ বার AI)। একবারে বানানো সব প্রশ্ন মিলে ১ বার ধরা হয়।`, `Questions from ${share.perCredit} different AI uses shared = 1 credit (1 AI use). All questions from one AI use count once.`)}
          {share.earned > 0 && t(` এ পর্যন্ত পেয়েছেন ${uiNum(share.earned)} ক্রেডিট।`, ` Earned so far: ${share.earned}.`)}</p>
      </div>
      <div className="flex gap-1" aria-label={t(`${uiNum(done)} / ${uiNum(share.perCredit)}`, `${done} of ${share.perCredit}`)}>
        {Array.from({ length: share.perCredit }, (_, i) => <span key={i} className={cx('h-2 w-5 rounded-full', i < done ? 'bg-brand-500' : 'bg-slate-200 dark:bg-slate-700')} />)}
      </div>
    </div>
  )
}

/** A free teacher can ask the admin for a higher free limit. */
function LimitRequest({ sent, onSent }: { sent: PlanInfo['limitRequest']; onSent: () => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  if (sent) return <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">{t('বেশি লিমিটের অনুরোধ পাঠানো হয়েছে — অ্যাডমিন দেখে বাড়িয়ে দিতে পারেন।', 'Your request for a higher limit was sent — the admin may raise it.')}</p>
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-brand-600 hover:underline dark:text-brand-100">{t('আরো ফ্রি লিমিট দরকার? অ্যাডমিনকে অনুরোধ করুন', 'Need a higher free limit? Ask the admin')}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('বেশি ফ্রি লিমিটের অনুরোধ', 'Ask for a higher free limit')}>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true)
          try { await api('/me/limit-request', { body: { note } }); setOpen(false); toast(t('অনুরোধ পাঠানো হয়েছে', 'Request sent')); onSent() }
          catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
        }}>
          <Field label={t('কেন দরকার / কত চান', 'Why / how much')}>{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} required autoFocus placeholder={t('যেমন: পরীক্ষার সপ্তাহ, দিনে ১০ বার দরকার', 'e.g. Exam week, need 10 a day')} />}</Field>
          <div className="flex justify-end gap-2"><Button type="button" onClick={() => setOpen(false)}>{t('বাতিল', 'Cancel')}</Button><Button type="submit" variant="primary" loading={busy}>{t('পাঠান', 'Send')}</Button></div>
        </form>
      </Modal>
    </>
  )
}

/** What a teacher can buy: unlimited, a limit package (by months) or a credit pack (one price). */
export interface Offer { kind: 'unlimited' | 'package' | 'credits'; item?: string; /** taka for an amount of the teacher's own (item 'custom') */ amount?: string; title: string; options: { value: string; label: string; price: string }[]; /** the plan length picked on the page */ initial?: string }
export const unlimitedOffer = (plan: PlanInfo, t: (bn: string, en: string) => string): Offer => ({
  kind: 'unlimited', title: t('আনলিমিটেড সাবস্ক্রিপশন', 'Unlimited subscription'),
  options: (['1', '6', '12'] as const).map((m) => ({ value: m, label: t(`${uiNum(m)} মাস`, `${m} mo`), price: plan.prices[m] })),
})

export function BuyModal({ open, onClose, plan, offer: given, onDone }: { open: boolean; onClose: () => void; plan: PlanInfo; offer?: Offer; onDone: () => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const offer = given ?? unlimitedOffer(plan, t)
  const methods = PAY_METHODS.filter((m) => plan.payment[m])
  const [pick, setPick] = useState(offer.options.some((o) => o.value === offer.initial) ? offer.initial! : offer.options[0]?.value ?? '1')
  const months = offer.options.some((o) => o.value === pick) ? pick : offer.options[0]?.value ?? '1'
  const [method, setMethod] = useState<PayMethod | null>(methods.length === 1 ? methods[0] : null)
  const [sender, setSender] = useState('')
  const [trx, setTrx] = useState('')
  const [busy, setBusy] = useState(false)
  const price = offer.options.find((o) => o.value === months)?.price ?? ''
  const number = method ? plan.payment[method] : ''
  const name = method ? PAY_NAME[method] : ''
  const copy = (text: string, done: string) => navigator.clipboard?.writeText(text).then(() => toast(done))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!method) return toast(t('কোন মাধ্যমে টাকা পাঠাবেন বাছাই করুন', 'Pick how you will pay'), 'error')
    setBusy(true)
    try {
      await api('/me/subscribe', { body: { kind: offer.kind, item: offer.item, amount: offer.amount, months: Number(months), method, sender, trxId: trx } })
      setSender(''); setTrx('')
      toast(t('পেমেন্টের তথ্য জমা হয়েছে — অ্যাডমিন যাচাই করে অনুমোদন দেবেন', 'Payment sent for checking — the admin will approve it'))
      onDone()
    } catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }
  const step = (n: number, title: string) => (
    <h3 className="flex items-center gap-2 text-sm font-semibold"><span className="grid size-5 place-items-center rounded-full bg-slate-900 text-[11px] text-white dark:bg-white dark:text-slate-900">{uiNum(n)}</span>{title}</h3>
  )

  return (
    <Modal open={open} onClose={onClose} title={offer.title}>
      {!methods.length ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('অনলাইনে পেমেন্ট এখনো চালু হয়নি। সাবস্ক্রিপশনের জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।', 'Online payment is not set up yet. Contact the admin to subscribe.')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-6">
          {offer.options.length > 1 && (
            <div role="radiogroup" aria-label={t('মেয়াদ', 'Plan length')} className="grid grid-cols-3 gap-2">
              {offer.options.map((o) => (
                <button key={o.value} type="button" role="radio" aria-checked={months === o.value} onClick={() => setPick(o.value)}
                  className={cx('rounded-xl border px-3 py-2 text-left transition-colors', months === o.value ? 'border-slate-900 ring-1 ring-slate-900 dark:border-white dark:ring-white' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700')}>
                  <div className="text-xs text-slate-500">{o.label}</div>
                  <div className="font-semibold tabular-nums">৳{uiNum(o.price)}</div>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-3">
            {step(1, t('কোন মাধ্যমে টাকা পাঠাবেন?', 'How will you pay?'))}
            <div role="radiogroup" aria-label={t('পেমেন্টের মাধ্যম', 'Payment method')} className="grid grid-cols-3 gap-2">
              {methods.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} aria-label={PAY_NAME[m]} onClick={() => setMethod(m)}
                  className={cx('relative grid h-16 place-items-center rounded-xl border bg-white px-3 transition', method === m ? 'border-slate-900 ring-2 ring-slate-900' : 'border-slate-200 hover:border-slate-400 dark:border-slate-600')}>
                  <PayLogo method={m} className="max-h-10 max-w-full object-contain" />
                  {method === m && <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-slate-900 text-white"><Check className="size-3" /></span>}
                </button>
              ))}
            </div>
          </div>

          {method && <>
            <div className="space-y-3">
              {step(2, t(`${name} অ্যাপে "Send Money" করুন`, `"Send Money" in the ${name} app`))}
              <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
                <div className="p-3">
                  <div className="text-xs text-slate-500">{t('এই নম্বরে', 'To this number')}</div>
                  <button type="button" onClick={() => copy(number, t('নম্বর কপি হয়েছে', 'Number copied'))} className="mt-0.5 flex items-center gap-1.5 font-mono text-lg font-semibold tracking-wide hover:text-brand-600" title={t('কপি করুন', 'Copy')}>
                    {number}<Copy className="size-4 text-slate-400" /></button>
                </div>
                <div className="p-3">
                  <div className="text-xs text-slate-500">{t('টাকার পরিমাণ', 'Amount')}</div>
                  <div className="mt-0.5 text-lg font-semibold tabular-nums">৳{uiNum(price)}</div>
                </div>
              </div>
              {plan.payment.note && <p className="whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{plan.payment.note}</p>}
            </div>

            <div className="space-y-3">
              {step(3, t('পাঠানোর পর এই দুটো লিখুন', 'After paying, fill in these two'))}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('যে নম্বর থেকে পাঠিয়েছেন, তার শেষ ৪ সংখ্যা', 'Last 4 digits of your number')}>{(id) => <Input id={id} type="text" inputMode="numeric" maxLength={4} pattern="[0-9০-৯]{4}" value={sender} onChange={(e) => setSender(e.target.value.replace(/[^0-9০-৯]/g, '').slice(0, 4))} placeholder={t('যেমন ৫৬৭৮', 'e.g. 5678')} required className="tracking-widest" />}</Field>
                <Field label={t('ট্রানজেকশন আইডি (TrxID)', 'Transaction ID (TrxID)')} hint={t(`${name}-এর মেসেজে পাবেন`, `In the ${name} message`)}>{(id) => <Input id={id} value={trx} onChange={(e) => setTrx(e.target.value.toUpperCase().replace(/\s/g, ''))} autoCapitalize="characters" spellCheck={false} required className="font-mono" placeholder="8N7A6D5C4B" />}</Field>
              </div>
            </div>
          </>}

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            <p className="text-xs text-slate-500">{t('জমা দেওয়ার পর অ্যাডমিন যাচাই করে চালু করবেন।', 'After you submit, the admin checks it and turns it on.')}</p>
            <div className="flex shrink-0 gap-2">
              <Button type="button" onClick={onClose}>{t('বাতিল', 'Cancel')}</Button>
              <Button type="submit" variant="primary" loading={busy} disabled={!method}>{t('জমা দিন', 'Submit')}</Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  )
}


function PasswordCard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [next2, setNext2] = useState('')
  const [busy, setBusy] = useState(false)

  const change = async (e: React.FormEvent) => {
    e.preventDefault()
    if (next.length < 6) return toast(t('নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে', 'New password must be at least 6 characters'), 'error')
    if (next !== next2) return toast(t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'), 'error')
    setBusy(true)
    try {
      await api('/me/password', { body: { current: cur, next } })
      setCur(''); setNext(''); setNext2('')
      toast(t('পাসওয়ার্ড বদলানো হয়েছে — অন্য ডিভাইসে আবার লগইন করতে হবে', 'Password changed — other devices must log in again'))
    } catch (err) { toast(errorText(err, lang), 'error') } finally { setBusy(false) }
  }

  return (
    <Card title={<span className="flex items-center gap-2"><KeyRound className="size-4.5 text-slate-400" />{t('পাসওয়ার্ড বদলান', 'Change password')}</span>}>
      <form onSubmit={change} className="space-y-3 p-5">
        <Field label={t('বর্তমান পাসওয়ার্ড', 'Current password')}>{(id) => <PasswordInput id={id} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('নতুন পাসওয়ার্ড', 'New password')}>{(id) => <PasswordInput id={id} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />}</Field>
          <Field label={t('নতুন পাসওয়ার্ড আবার', 'Repeat new password')}>{(id) => <PasswordInput id={id} autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} required />}</Field>
        </div>
        <Button type="submit" variant="primary" loading={busy}>{t('বদলান', 'Change')}</Button>
      </form>
    </Card>
  )
}

function SessionsCard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [busy, setBusy] = useState(false)
  return (
    <Card title={<span className="flex items-center gap-2"><MonitorSmartphone className="size-4.5 text-slate-400" />{t('ডিভাইস', 'Devices')}</span>}>
      <div className="flex flex-wrap items-center gap-3 p-5">
        <p className="flex-1 text-sm text-slate-600 dark:text-slate-300">{t('অন্য ফোন বা কম্পিউটারে লগইন রয়ে গেলে সেগুলো থেকে বের হয়ে যান। এই ডিভাইসে লগইন থাকবে।', 'Log out of every other phone or computer. You stay logged in here.')}</p>
        <Button loading={busy} icon={<LogOut className="size-4" />} onClick={async () => {
          setBusy(true)
          try { await api('/me/logout-all', { body: {} }); toast(t('অন্য সব ডিভাইস থেকে লগআউট হয়েছে', 'Logged out of all other devices')) }
          catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy(false) }
        }}>{t('সব ডিভাইস থেকে লগআউট', 'Log out everywhere else')}</Button>
      </div>
    </Card>
  )
}

function DeleteCard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const del = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/me/delete', { body: { password: pw } })
      useAuth.setState({ user: null, status: 'login' })
      toast(t('অ্যাকাউন্ট মুছে ফেলা হয়েছে', 'Account deleted'))
    } catch (err) {
      toast((err as { code?: string }).code === 'bad_password' ? t('পাসওয়ার্ড ভুল', 'Wrong password') : errorText(err, lang), 'error')
    } finally { setBusy(false) }
  }
  return (
    <Card title={<span className="flex items-center gap-2 text-red-600"><Trash2 className="size-4.5" />{t('অ্যাকাউন্ট মুছুন', 'Delete account')}</span>}>
      <div className="flex flex-wrap items-center gap-3 p-5">
        <p className="flex-1 text-sm text-slate-600 dark:text-slate-300">{t('আপনার অ্যাকাউন্ট, প্রশ্নপত্র ও ব্যক্তিগত তথ্য মুছে যাবে। আপনার বানানো প্রশ্নগুলো প্রশ্নব্যাংকে থেকে যাবে।', 'Your account, papers and personal details are deleted. The questions you made stay in the question bank.')}</p>
        <Button variant="danger" onClick={() => { setPw(''); setOpen(true) }}>{t('অ্যাকাউন্ট মুছুন', 'Delete account')}</Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t('অ্যাকাউন্ট মুছবেন?', 'Delete your account?')}>
        <form onSubmit={del} className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('এটি আর ফেরানো যাবে না। আপনার সংরক্ষিত প্রশ্নপত্র ও তথ্য মুছে যাবে; প্রশ্নগুলো প্রশ্নব্যাংকে শেয়ার হিসেবে থেকে যাবে। নিশ্চিত করতে পাসওয়ার্ড দিন।', 'This cannot be undone. Your saved papers and details are deleted; your questions stay shared in the bank. Enter your password to confirm.')}</p>
          <Field label={t('পাসওয়ার্ড', 'Password')}>{(id) => <PasswordInput id={id} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus />}</Field>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setOpen(false)}>{t('বাতিল', 'Cancel')}</Button>
            <Button type="submit" variant="danger" loading={busy}>{t('চিরতরে মুছুন', 'Delete for good')}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  )
}
