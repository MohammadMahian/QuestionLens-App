// Subscription page (from the main menu): free, unlimited, limit packages and credits, with prices and buying.
import { useEffect, useState } from 'react'
import { Check, Coins, Crown, Package, Sparkles } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api } from '../lib/api.ts'
import { Badge, Button, Card, Spinner, cx } from '../components/ui.tsx'
import { BuyModal, PlanCard, type Offer, type PlanInfo } from './Account.tsx'

const date = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function PlansPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [plan, setPlan] = useState<PlanInfo | null>(null)
  const [buy, setBuy] = useState<Offer | null>(null)
  const load = () => api<PlanInfo>('/me/plan').then(setPlan, () => {})
  useEffect(() => { load() }, [])
  if (!plan) return <div className="grid place-items-center py-20"><Spinner /></div>

  const pending = plan.requests.some((r) => r.status === 'pending')
  const paid = plan.plan !== 'free'
  const num = (s: string) => Number(String(s).replace(/[^\d.]/g, '')) || 0
  /** Per-month price and saving against 1 month, for 1/6/12-month prices. */
  const monthly = (prices: Record<string, string>) => {
    const first = num(prices['1'])
    return (['1', '6', '12'] as const).map((m) => {
      const p = num(prices[m]), per = p ? Math.round(p / Number(m)) : 0
      return { m, p, per, save: first && per && per < first ? Math.round((1 - per / first) * 100) : 0 }
    })
  }
  const monthOptions = (prices: Record<string, string>) => (['1', '6', '12'] as const).map((m) => ({ value: m, label: t(`${uiNum(m)} মাস`, `${m} mo`), price: prices[m] }))
  const priceGrid = (prices: Record<string, string>) => (
    <div className="grid grid-cols-3 gap-2">
      {monthly(prices).map((o) => (
        <div key={o.m} className="rounded-xl border border-slate-200 p-2.5 text-center dark:border-slate-700">
          <div className="text-sm text-slate-500">{t(`${uiNum(o.m)} মাস`, `${o.m} mo`)}</div>
          <div className="text-lg font-bold">{o.p ? `৳${uiNum(prices[o.m])}` : <span className="text-sm font-medium text-slate-400">{t('শীঘ্রই', 'Soon')}</span>}</div>
          {o.m !== '1' && o.per > 0 && <div className="text-xs text-slate-500">{t(`মাসে ৳${uiNum(o.per)}`, `৳${o.per}/mo`)}</div>}
          {o.save > 0 && <div className="mt-1 text-xs font-semibold text-emerald-600">{t(`${uiNum(o.save)}% সাশ্রয়`, `Save ${o.save}%`)}</div>}
        </div>
      ))}
    </div>
  )
  const pendingNote = <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{t('আগের পেমেন্ট যাচাই হচ্ছে — অনুমোদনের পর আবার কেনা যাবে।', 'Your last payment is being checked — you can buy again once it is approved.')}</p>
  // the Free card shows the free plan, not a package the teacher has now
  const free = plan.free ?? plan.limits
  const feature = (text: string) => <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{text}</li>

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('সাবস্ক্রিপশন', 'Subscription')}</h1>
        <p className="mt-1 text-slate-600 dark:text-slate-400">{t('ফ্রি-তে শুরু করুন; বেশি দরকার হলে আনলিমিটেড নিন — bKash/Nagad/Upay দিয়ে পেমেন্ট।', 'Start free; go unlimited when you need more — pay with bKash, Nagad or Upay.')}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className={cx(!paid && !plan.package && 'ring-2 ring-brand-500/40')}>
          <div className="flex h-full flex-col gap-4 p-5">
            <div className="flex items-center gap-2">
              <Sparkles className="size-5 text-slate-500" /><h2 className="text-lg font-semibold">{t('ফ্রি', 'Free')}</h2>
              {!paid && !plan.package && <Badge color="brand">{t('আপনার প্ল্যান', 'Your plan')}</Badge>}
            </div>
            <p className="text-3xl font-bold">৳{uiNum(0)}</p>
            <ul className="space-y-2 text-sm">
              {feature(t(`দিনে ${uiNum(free.aiPerDay)} বার AI (প্রশ্ন, স্লাইড, অ্যাসাইনমেন্ট)`, `${free.aiPerDay} AI uses a day (questions, slides, assignments)`))}
              {feature(t(`দিনে ${uiNum(free.imagesPerDay)}টি ছবি/পাতা থেকে প্রশ্ন`, `Questions from ${free.imagesPerDay} pictures/pages a day`))}
              {feature(t(`${uiNum(free.papers)}টি প্রশ্নপত্র সংরক্ষণ`, `Save ${free.papers} question paper${free.papers === 1 ? '' : 's'}`))}
              {feature(t('প্রশ্ন ব্যাংক, OMR, Word/PDF নামানো', 'Question bank, OMR, Word/PDF download'))}
            </ul>
          </div>
        </Card>

        <Card className={cx(paid && 'ring-2 ring-amber-400/60')}>
          <div className="flex h-full flex-col gap-4 p-5">
            <div className="flex items-center gap-2">
              <Crown className="size-5 text-amber-500" /><h2 className="text-lg font-semibold">{t('আনলিমিটেড', 'Unlimited')}</h2>
              {paid && <Badge color="green">{t('আপনার প্ল্যান', 'Your plan')}</Badge>}
            </div>
            {priceGrid(plan.prices)}
            <ul className="space-y-2 text-sm">
              {feature(t('যত খুশি AI — প্রশ্ন, বোর্ড প্যাটার্ন, স্লাইড, অ্যাসাইনমেন্ট', 'Unlimited AI — questions, board pattern, slides, assignments'))}
              {feature(t('যত খুশি ছবি/পাতা থেকে প্রশ্ন', 'Unlimited questions from pictures/pages'))}
              {feature(t('যত খুশি প্রশ্নপত্র সংরক্ষণ', 'Save as many papers as you like'))}
              {feature(t('ফ্রি প্ল্যানের সব সুবিধা', 'Everything in Free'))}
            </ul>
            <div className="mt-auto space-y-2">
              {plan.plan === 'paid' && plan.until && <p className="text-sm text-slate-600 dark:text-slate-400">{t(`মেয়াদ ${date(plan.until, lang)} পর্যন্ত`, `Valid until ${date(plan.until, lang)}`)}</p>}
              {plan.plan === 'unlimited'
                ? <p className="text-sm text-slate-600 dark:text-slate-400">{t('আপনার অ্যাকাউন্টে স্থায়ীভাবে আনলিমিটেড চালু আছে।', 'Unlimited is on for your account for good.')}</p>
                : pending
                  ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{t('আপনার পেমেন্ট যাচাই হচ্ছে। অ্যাডমিন অনুমোদন দিলেই চালু হবে।', 'Your payment is being checked. It starts once the admin approves it.')}</p>
                  : <Button variant="primary" className="w-full" icon={<Crown className="size-4" />} disabled={!Object.values(plan.prices).some(Boolean)} onClick={() => setBuy({ kind: 'unlimited', title: t('আনলিমিটেড সাবস্ক্রিপশন', 'Unlimited subscription'), options: monthOptions(plan.prices).filter((o) => o.price) })}>{plan.plan === 'paid' ? t('মেয়াদ বাড়ান', 'Extend') : t('আনলিমিটেড নিন', 'Go unlimited')}</Button>}
            </div>
          </div>
        </Card>
      </div>

      {plan.plan === 'free' && plan.packages.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Package className="size-5 text-brand-600" />{t('লিমিট প্যাকেজ', 'Limit packages')}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{t('আনলিমিটেডের চেয়ে কম দামে বেশি দৈনিক লিমিট — যত টাকা, তত লিমিট।', 'Higher daily limits for less than unlimited — pay more, get more.')}</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {plan.packages.map((p) => {
              const mine = plan.package?.id === p.id
              const forSale = Object.values(p.prices).some(Boolean)
              return (
                <Card key={p.id} className={cx(mine && 'ring-2 ring-brand-500/40')}>
                  <div className="flex h-full flex-col gap-4 p-5">
                    <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">{p.name}</h3>{mine && <Badge color="brand">{t('আপনার প্যাকেজ', 'Your package')}</Badge>}</div>
                    <ul className="space-y-2 text-sm">
                      {feature(t(`দিনে ${uiNum(p.ai)} বার AI`, `${p.ai} AI uses a day`))}
                      {feature(t(`দিনে ${uiNum(p.images)}টি ছবি/পাতা`, `${p.images} pictures/pages a day`))}
                      {feature(t(`${uiNum(p.papers)}টি প্রশ্নপত্র সংরক্ষণ`, `Save ${p.papers} papers`))}
                    </ul>
                    {priceGrid(p.prices)}
                    <div className="mt-auto space-y-2">
                      {mine && <p className="text-sm text-slate-600 dark:text-slate-400">{t(`মেয়াদ ${date(plan.package!.until, lang)} পর্যন্ত`, `Valid until ${date(plan.package!.until, lang)}`)}</p>}
                      {pending ? pendingNote : (
                        <Button className="w-full" variant={mine ? 'primary' : 'secondary'} disabled={!forSale} icon={<Package className="size-4" />}
                          onClick={() => setBuy({ kind: 'package', item: p.id, title: t(`${p.name} প্যাকেজ`, `${p.name} package`), options: monthOptions(p.prices).filter((o) => o.price) })}>
                          {!forSale ? t('দাম শীঘ্রই', 'Price soon') : mine ? t('মেয়াদ বাড়ান', 'Extend') : t('এই প্যাকেজ নিন', 'Get this package')}</Button>
                      )}
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        </section>
      )}

      {plan.plan === 'free' && plan.creditPacks.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Coins className="size-5 text-amber-500" />{t('ক্রেডিট', 'Credits')}
              {plan.credits > 0 && <Badge color="amber">{t(`আপনার আছে ${uiNum(plan.credits)}`, `You have ${plan.credits}`)}</Badge>}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{t('যত টাকা, তত ব্যবহার। দৈনিক লিমিট শেষ হলে ক্রেডিট থেকে কাটা হয় — ১ বার AI = ১ ক্রেডিট, ১টি ছবি/পাতা = ১ ক্রেডিট। মেয়াদ নেই।', 'Pay for what you use. Once the daily limit is used up, credits are spent — 1 AI use = 1 credit, 1 picture/page = 1 credit. They never expire.')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {plan.creditPacks.map((c) => (
              <Card key={c.id}>
                <div className="flex h-full flex-col items-center gap-2 p-4 text-center">
                  <div className="text-2xl font-bold">{uiNum(c.credits)}</div>
                  <div className="text-sm text-slate-500">{t('ক্রেডিট', 'credits')}</div>
                  <div className="text-lg font-semibold">{c.price ? `৳${uiNum(c.price)}` : <span className="text-sm font-medium text-slate-400">{t('শীঘ্রই', 'Soon')}</span>}</div>
                  {pending ? null : (
                    <Button size="sm" className="mt-auto w-full" disabled={!c.price} icon={<Coins className="size-4" />}
                      onClick={() => setBuy({ kind: 'credits', item: c.id, title: t(`${uiNum(c.credits)} ক্রেডিট`, `${c.credits} credits`), options: [{ value: '0', label: t(`${uiNum(c.credits)} ক্রেডিট`, `${c.credits} credits`), price: c.price }] })}>
                      {c.price ? t('কিনুন', 'Buy') : t('দাম শীঘ্রই', 'Price soon')}</Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
          {pending && pendingNote}
        </section>
      )}

      <PlanCard plan={plan} reload={load} noBuy />
      {buy && <BuyModal key={buy.kind + (buy.item ?? '')} open onClose={() => setBuy(null)} plan={plan} offer={buy} onDone={() => { setBuy(null); load() }} />}
    </div>
  )
}
