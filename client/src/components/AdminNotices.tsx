// The admin's notices: on the dashboard one card per kind of thing to look at (payments, AI trouble,
// limit requests, feedback, plans running out, site settings); a card opens the notifications page at
// #/notices/<kind>, which lists only that kind. Each item can be opened on its page or marked seen.
// "Seen" lasts until the thing changes.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { CreditCard, Bot, Gauge, MessageSquareWarning, CalendarClock, Settings2, Eye, EyeOff, ArrowUpRight, ArrowRight, ArrowLeft, CheckCheck, CircleCheck } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { fmtDate } from '../lib/util.ts'
import { KIND_LABEL as FB_KIND } from '../lib/feedback.ts'
import { Card, toast, cx } from './ui.tsx'

type Cat = 'pay' | 'ai' | 'limit' | 'feedback' | 'expiry' | 'setup'
type Tone = 'red' | 'amber' | 'brand'
interface Notice { key: string; cat: Cat; tone: Tone; kind: string; at: number | null; seen: boolean; data: Record<string, unknown> }
type AdminTab = 'plans' | 'ai' | 'usage' | 'users' | 'feedback'

const PAY: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', upay: 'Upay' }
const DOT: Record<Tone, string> = { red: 'bg-red-500', amber: 'bg-amber-500', brand: 'bg-brand-500' }
const BAR: Record<Tone, string> = { red: 'border-l-red-500', amber: 'border-l-amber-500', brand: 'border-l-brand-500' }

function useNotices() {
  const lang = useUi((s) => s.lang)
  const [items, setItems] = useState<Notice[] | null>(null)
  const load = useCallback(() => api<Notice[]>('/admin/notices').then(setItems).catch((e) => toast(errorText(e, lang), 'error')), [lang])
  useEffect(() => { load() }, [load])
  const mark = async (keys: string[], seen = true) => {
    setItems((x) => x && x.map((n) => (keys.includes(n.key) ? { ...n, seen } : n)))
    try { await api('/admin/notices/seen', { body: { keys, seen } }) } catch (e) { toast(errorText(e, lang), 'error'); load() }
  }
  return { items, mark }
}

const catOfHash = (): Cat | null => { const c = location.hash.split('/')[2] as Cat; return CATS.includes(c) ? c : null }
const go = (tab: AdminTab) => { location.hash = `#/${tab}` }
const openCat = (c: Cat) => { location.hash = `#/notices/${c}` }

function useCards() {
  const t = useT()
  return {
    pay: { icon: <CreditCard className="size-5" />, label: t('পেমেন্ট', 'Payments'), empty: t('অপেক্ষায় কিছু নেই', 'Nothing waiting'), tab: 'plans' },
    ai: { icon: <Bot className="size-5" />, label: t('AI সমস্যা', 'AI problems'), empty: t('সব মডেল ঠিক আছে', 'All models fine'), tab: 'ai' },
    limit: { icon: <Gauge className="size-5" />, label: t('লিমিটের অনুরোধ', 'Limit requests'), empty: t('কোনো অনুরোধ নেই', 'No requests'), tab: 'users' },
    feedback: { icon: <MessageSquareWarning className="size-5" />, label: t('মতামত ও সমস্যা', 'Feedback'), empty: t('নতুন কিছু নেই', 'Nothing new'), tab: 'feedback' },
    expiry: { icon: <CalendarClock className="size-5" />, label: t('প্যাকেজের মেয়াদ', 'Plans ending'), empty: t('৭ দিনে কারো শেষ হচ্ছে না', 'None end within 7 days'), tab: 'users' },
    setup: { icon: <Settings2 className="size-5" />, label: t('সাইটের সেটিং', 'Site settings'), empty: t('সব সেট করা আছে', 'All set'), tab: 'plans' },
  } satisfies Record<Cat, { icon: ReactNode; label: string; empty: string; tab: AdminTab }>
}
const toneOf = (list: Notice[]): Tone | null => list.some((n) => n.tone === 'red') ? 'red' : list.some((n) => n.tone === 'amber') ? 'amber' : list.length ? 'brand' : null
const ICON_BG: Record<Tone | 'none', string> = {
  red: 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  brand: 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-200',
  none: 'bg-slate-100 text-slate-400 dark:bg-slate-800',
}

/** Dashboard: six cards; each one opens the notifications page for its kind. */
export function AdminNotices() {
  const t = useT()
  const { items } = useNotices()
  const CARDS = useCards()
  if (!items) return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{CATS.map((c) => <div key={c} className="h-36 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
  return (
    <section aria-label={t('নোটিফিকেশন', 'Notifications')} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {CATS.map((c) => {
        const f = items.filter((n) => n.cat === c && !n.seen), tone = toneOf(f)
        return (
          <button key={c} type="button" onClick={() => openCat(c)}
            className="group relative flex cursor-pointer flex-col items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:translate-y-0 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-500">
            <span className={cx('grid size-10 place-items-center rounded-lg', ICON_BG[tone ?? 'none'])}>{CARDS[c].icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-slate-600 dark:text-slate-300">{CARDS[c].label}</span>
              {f.length
                ? <span className="mt-0.5 flex items-baseline gap-1.5"><span className="text-2xl font-bold tabular-nums">{uiNum(f.length)}</span><span className="text-xs text-slate-500">{t('নতুন', 'new')}</span></span>
                : <span className="mt-1 flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400"><CircleCheck className="size-3.5 shrink-0" />{CARDS[c].empty}</span>}
            </span>
            <span className="flex w-full items-center justify-between border-t border-slate-100 pt-2.5 text-sm font-medium text-brand-600 dark:border-slate-800 dark:text-brand-300">
              {t('তালিকা দেখুন', 'View list')}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </span>
            {tone && <span className={cx('absolute right-3 top-3 size-2.5 rounded-full', DOT[tone], tone === 'red' && 'animate-pulse')} />}
          </button>
        )
      })}
    </section>
  )
}

/** The notifications page: pick a kind at the top, see only its list below. */
export function NoticesPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const { items, mark } = useNotices()
  const CARDS = useCards()
  const [open, setOpen] = useState<Cat | null>(catOfHash)
  const [showSeen, setShowSeen] = useState(false)
  useEffect(() => { const on = () => { setOpen(catOfHash()); setShowSeen(false) }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on) }, [])
  // no kind in the address: show the first one that has something new
  useEffect(() => { if (items && !open) setOpen(CATS.find((c) => items.some((n) => n.cat === c && !n.seen)) ?? 'pay') }, [items, open])


  /** what one notice says, and where its "open" goes */
  const describe = (n: Notice): { title: string; sub?: string; tab: AdminTab } => {
    const d = n.data as Record<string, string & number>
    const date = (ms: number) => fmtDate(ms, lang, false)
    switch (n.kind) {
      case 'payment': {
        const what = d.kind === 'credits' ? t(`${uiNum(d.credits)} ক্রেডিট`, `${d.credits} credits`) : `${d.item_name || t('আনলিমিটেড', 'Unlimited')} · ${t(`${uiNum(d.months)} মাস`, `${d.months} mo`)}`
        return { title: `${d.name ?? d.user} — ${what}`, sub: `৳${uiNum(d.amount)} · ${PAY[d.method] ?? d.method} · ${t('শেষ ৪', 'last 4')}: ${d.sender || '—'} · TrxID ${d.trx_id}`, tab: 'plans' }
      }
      case 'no_model': return { title: t('কোনো AI মডেল চালু নেই — শিক্ষকরা কিছুই বানাতে পারবেন না', 'No AI model is on — teachers cannot make anything'), tab: 'ai' }
      case 'stuck': {
        const days = Math.floor((Date.now() - (n.at ?? 0)) / 86400000)
        return { title: t(`"${d.name}" ${uiNum(days)} দিন ধরে কাজ করছে না`, `"${d.name}" has not worked for ${days} days`), sub: `${d.model}${d.error ? ` · ${d.error}` : ''} — ${t('ঠিক করুন বা বন্ধ করুন', 'fix it or switch it off')}`, tab: 'ai' }
      }
      case 'auto_off': return { title: t(`"${d.name}" বারবার ব্যর্থ হওয়ায় নিজে থেকে বন্ধ হয়েছে`, `"${d.name}" was switched off after repeated failures`), sub: `${d.model}${d.reason ? ` · ${d.reason}` : ''}`, tab: 'ai' }
      case 'failed_today': return { title: t(`আজ ${uiNum(d.n)}টি AI কাজ ব্যর্থ হয়েছে`, `${d.n} AI calls failed today`), sub: t('কোন মডেলে সমস্যা, AI ব্যবহার পাতায় দেখুন', 'See which model on the AI usage page'), tab: 'usage' }
      case 'limit_request': return { title: t(`${d.name} বেশি ফ্রি লিমিট চেয়েছেন`, `${d.name} asked for a higher free limit`), sub: d.text ? `"${d.text}"` : `@${d.username}`, tab: 'users' }
      case 'feedback': return { title: d.title, sub: `${t(...(FB_KIND[d.kind as keyof typeof FB_KIND] ?? ['', '']))}${d.user ? ` · ${d.user}` : ''}`, tab: 'feedback' }
      case 'expiring': case 'expired': {
        const plan = d.plan === 'unlimited' ? t('আনলিমিটেড', 'Unlimited') : d.plan
        return n.kind === 'expired'
          ? { title: t(`${d.name} — ${plan} এর মেয়াদ শেষ হয়েছে`, `${d.name} — ${plan} has ended`), sub: t(`শেষ হয়েছে ${date(d.until)}`, `Ended ${date(d.until)}`), tab: 'users' }
          : { title: t(`${d.name} — ${plan} শেষ হবে`, `${d.name} — ${plan} ends soon`), sub: t(`শেষ হবে ${date(d.until)}`, `Ends ${date(d.until)}`), tab: 'users' }
      }
      case 'mail': return { title: t('ইমেইল পাঠানো চালু নেই', 'Email sending is off'), sub: t('ইমেইল যাচাই ও পাসওয়ার্ড রিসেট কাজ করবে না — Gmail ও App Password দিন', 'Email checks and password resets will not work — add Gmail and an App Password'), tab: 'plans' }
      case 'site_url': return { title: t('ওয়েবসাইটের ঠিকানা দেওয়া নেই', 'Website address not set'), sub: t('পাসওয়ার্ড রিসেটের লিংক পাঠানো যাবে না', 'Password reset links cannot be sent'), tab: 'plans' }
      case 'no_pay': return { title: t('কোনো পেমেন্ট নম্বর দেওয়া নেই', 'No payment number set'), sub: t('শিক্ষকরা প্যাকেজ কিনতে পারবেন না', 'Teachers cannot buy a plan'), tab: 'plans' }
      case 'some_pay': return { title: t(`${(d.missing as unknown as string[]).map((m) => PAY[m]).join(', ')} নম্বর দেওয়া নেই`, `No number for ${(d.missing as unknown as string[]).map((m) => PAY[m]).join(', ')}`), sub: t('এই পদ্ধতিতে কেউ পেমেন্ট করতে পারবেন না', 'Nobody can pay that way'), tab: 'plans' }
      case 'signup_closed': return { title: t('নতুন অ্যাকাউন্ট খোলা বন্ধ', 'Sign-up is closed'), sub: t('নতুন শিক্ষক নিজে অ্যাকাউন্ট খুলতে পারবেন না', 'New teachers cannot sign up'), tab: 'plans' }
      default: return { title: n.kind, tab: CARDS[n.cat].tab }
    }
  }

  if (!items || !open) return <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
  const fresh = (c: Cat) => items.filter((n) => n.cat === c && !n.seen)
  const list = items.filter((n) => n.cat === open && (showSeen || !n.seen))
  const seenCount = items.filter((n) => n.cat === open && n.seen).length

  return (
    <section className="space-y-4">
      <button type="button" onClick={() => go('dash' as AdminTab)} className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white">
        <ArrowLeft className="size-4" />{t('ড্যাশবোর্ডে ফিরুন', 'Back to dashboard')}</button>
      <div role="tablist" aria-label={t('কোন নোটিফিকেশন', 'Which notifications')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {CATS.map((c) => {
          const f = fresh(c), on = open === c, tone = toneOf(f)
          return (
            <button key={c} type="button" role="tab" aria-selected={on} onClick={() => openCat(c)}
              className={cx('flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-sm font-medium transition',
                on ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200')}>
              <span className={cx('grid size-7 place-items-center rounded-full [&>svg]:size-4', on ? 'bg-white/15 text-current dark:bg-slate-900/10' : ICON_BG[tone ?? 'none'])}>{CARDS[c].icon}</span>
              {CARDS[c].label}
              {f.length > 0 && <span className={cx('min-w-5 rounded-full px-1.5 text-center text-xs leading-5 text-white', tone ? DOT[tone] : '')}>{uiNum(f.length)}</span>}
            </button>
          )
        })}
      </div>
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <h2 className="flex items-center gap-2 font-semibold">{CARDS[open].icon}{CARDS[open].label}<span className="text-sm font-normal text-slate-500">· {t(`নতুন ${uiNum(fresh(open).length)}টি`, `${fresh(open).length} new`)}</span></h2>
            <div className="ml-auto flex flex-wrap items-center gap-1">
              {seenCount > 0 && <button type="button" onClick={() => setShowSeen(!showSeen)} className="rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                {showSeen ? t('দেখা গুলো লুকান', 'Hide seen') : t(`দেখা ${uiNum(seenCount)}টি দেখুন`, `Show ${seenCount} seen`)}</button>}
              {fresh(open).length > 1 && <button type="button" onClick={() => mark(fresh(open).map((n) => n.key))} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                <CheckCheck className="size-4" />{t('সব দেখেছি', 'Mark all seen')}</button>}
              <button type="button" onClick={() => go(CARDS[open].tab as AdminTab)} className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">
                {t('পাতায় যান', 'Go to page')}<ArrowUpRight className="size-4" /></button>
            </div>
          </div>
          {list.length === 0
            ? <p className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-slate-500"><CircleCheck className="size-5 text-emerald-500" />{CARDS[open].empty}</p>
            : <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((n) => {
                const d = describe(n)
                return (
                  <li key={n.key} className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 border-l-4 px-4 py-3 sm:flex-nowrap', BAR[n.tone], n.seen && 'opacity-60')}>
                    <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                      <p className="font-medium">{d.title}</p>
                      {d.sub && <p className="mt-0.5 break-words text-sm text-slate-500">{d.sub}</p>}
                      {n.at && n.kind !== 'expiring' && n.kind !== 'expired' && n.kind !== 'stuck' && <p className="mt-0.5 text-xs text-slate-400">{fmtDate(n.at, lang)}</p>}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => mark([n.key], !n.seen)} title={n.seen ? t('আবার নতুন হিসেবে দেখান', 'Show as new again') : t('দেখেছি — তালিকা থেকে সরান', 'Seen — hide it')}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                        {n.seen ? <><Eye className="size-4" />{t('নতুন করুন', 'Unsee')}</> : <><EyeOff className="size-4" />{t('দেখেছি', 'Seen')}</>}</button>
                      <button type="button" onClick={() => go(d.tab)} className="flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
                        {t('খুলুন', 'Open')}<ArrowUpRight className="size-4" /></button>
                    </div>
                  </li>
                )
              })}
            </ul>}
        </Card>
    </section>
  )
}

const CATS: Cat[] = ['pay', 'ai', 'limit', 'feedback', 'expiry', 'setup']
