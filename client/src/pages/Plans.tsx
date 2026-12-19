// Subscription page (from the main menu): one price table (free, limit packages, unlimited) with a
// plan-length switch, then credits, then the teacher's own plan and usage.
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api } from '../lib/api.ts'
import { Button, Spinner, cx } from '../components/ui.tsx'
import { PayLogo, PAY_METHODS } from '../components/PayLogo.tsx'
import { BuyModal, PlanCard, type Offer, type PlanInfo } from './Account.tsx'

type Months = '1' | '6' | '12'
const MONTHS: Months[] = ['1', '6', '12']
const num = (s: string | undefined) => Number(String(s ?? '').replace(/[^\d.]/g, '')) || 0
const date = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

interface Tier {
  id: string; name: string; note: string
  prices: Record<string, string> | null // null = free
  ai: number | null; images: number | null; papers: number | null // null = no limit
  current: boolean; featured?: boolean
  buy?: () => void; blocked?: string
}

export function PlansPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [plan, setPlan] = useState<PlanInfo | null>(null)
  const [buy, setBuy] = useState<Offer | null>(null)
  const [months, setMonths] = useState<Months>('1')
  const [pack, setPack] = useState(0)
  const load = () => api<PlanInfo>('/me/plan').then(setPlan, () => {})
  useEffect(() => { load() }, [])
  if (!plan) return <div className="grid place-items-center py-20"><Spinner /></div>

  const pending = plan.requests.some((r) => r.status === 'pending')
  const free = plan.free ?? plan.limits
  const onFree = plan.plan === 'free'
  const options = (prices: Record<string, string>) => MONTHS.filter((m) => prices[m]).map((m) => ({ value: m, label: t(`${uiNum(m)} মাস`, `${m} mo`), price: prices[m] }))
  // saving of a longer plan against paying month by month (shown on the switch, from the unlimited prices)
  const saving = (m: Months) => {
    const one = num(plan.prices['1']), p = num(plan.prices[m])
    return one && p && m !== '1' ? Math.round((1 - p / (one * Number(m))) * 100) : 0
  }
  const why = pending ? t('আগের পেমেন্ট যাচাই হচ্ছে', 'Last payment is being checked') : undefined

  const tiers: Tier[] = [
    { id: 'free', name: t('ফ্রি', 'Free'), note: t('শুরু করতে', 'To get started'), prices: null,
      ai: free.aiPerDay, images: free.imagesPerDay, papers: free.papers, current: onFree && !plan.package },
    ...plan.packages.map((p): Tier => ({
      id: p.id, name: p.name, note: t('বেশি দৈনিক লিমিট', 'Higher daily limits'), prices: p.prices,
      ai: p.ai, images: p.images, papers: p.papers, current: onFree && plan.package?.id === p.id,
      blocked: !onFree ? t('আনলিমিটেড চালু আছে', 'You have unlimited') : why,
      buy: () => setBuy({ kind: 'package', item: p.id, title: t(`${p.name} প্যাকেজ`, `${p.name} package`), options: options(p.prices), initial: months }),
    })),
    { id: 'unlimited', name: t('আনলিমিটেড', 'Unlimited'), note: t('কোনো দৈনিক সীমা নেই', 'No daily limits'), prices: plan.prices,
      ai: null, images: null, papers: null, current: !onFree, featured: true,
      blocked: plan.plan === 'unlimited' ? t('স্থায়ীভাবে চালু', 'On for good') : why,
      buy: () => setBuy({ kind: 'unlimited', title: t('আনলিমিটেড', 'Unlimited'), options: options(plan.prices), initial: months }) },
  ]

  const rows: { label: string; value: (x: Tier) => number | null; unit: (n: number) => string }[] = [
    { label: t('AI ব্যবহার, দিনে', 'AI uses a day'), value: (x) => x.ai, unit: (n) => t(`${uiNum(n)} বার`, `${n}`) },
    { label: t('ছবি থেকে প্রশ্ন, দিনে', 'Pictures a day'), value: (x) => x.images, unit: (n) => t(`${uiNum(n)}টি`, `${n}`) },
    { label: t('প্রশ্নপত্র সংরক্ষণ', 'Saved papers'), value: (x) => x.papers, unit: (n) => t(`${uiNum(n)}টি`, `${n}`) },
  ]

  const priceBlock = (x: Tier) => {
    if (!x.prices) return <><span className="text-4xl font-semibold tracking-tight">৳{uiNum(0)}</span><p className="mt-1 text-sm text-slate-500">{t('সবসময়', 'Forever')}</p></>
    const p = num(x.prices[months])
    if (!p) return <><span className="text-2xl font-semibold text-slate-300 dark:text-slate-600">—</span><p className="mt-1 text-sm text-slate-500">{t('এই মেয়াদে নেই', 'Not offered for this length')}</p></>
    return <>
      <span className="text-4xl font-semibold tracking-tight">৳{uiNum(p)}</span>
      <span className="ml-1 text-sm text-slate-500">/ {t(`${uiNum(months)} মাস`, `${months} mo`)}</span>
      <p className="mt-1 text-sm text-slate-500">{months === '1' ? t('প্রতি মাসে নবায়ন', 'Renew each month') : t(`মাসে ৳${uiNum(Math.round(p / Number(months)))}`, `৳${Math.round(p / Number(months))} a month`)}</p>
    </>
  }
  const action = (x: Tier) => {
    if (x.current) return <Button className="w-full" disabled>{t('বর্তমান প্ল্যান', 'Current plan')}</Button>
    if (!x.buy) return <div className="h-10" />
    const forSale = !!num(x.prices?.[months])
    return <Button className="w-full" variant={x.featured ? 'primary' : 'secondary'} disabled={!forSale || !!x.blocked} title={x.blocked} onClick={x.buy}>
      {x.blocked ?? (x.id === 'unlimited' ? t('আনলিমিটেড নিন', 'Go unlimited') : t('প্যাকেজ নিন', 'Choose package'))}</Button>
  }

  const packs = plan.creditPacks.filter((c) => c.price)
  const chosen = packs[Math.min(pack, packs.length - 1)]

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight">{t('আপনার কাজের মাপে প্ল্যান বাছুন', 'Pick the plan that fits your work')}</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">{t('ফ্রি দিয়ে শুরু করুন। বেশি প্রশ্ন বানাতে হলে প্যাকেজ বা আনলিমিটেড নিন।', 'Start free. Need more questions? Take a package or unlimited.')}</p>
      </header>

      {plan.plan === 'paid' && plan.until && <p className="text-center text-sm text-slate-600 dark:text-slate-400">{t(`আপনার আনলিমিটেড চলবে ${date(plan.until, lang)} পর্যন্ত।`, `Your unlimited runs until ${date(plan.until, lang)}.`)}</p>}
      {onFree && plan.package && <p className="text-center text-sm text-slate-600 dark:text-slate-400">{t(`আপনার ${plan.package.name} প্যাকেজ চলবে ${date(plan.package.until, lang)} পর্যন্ত।`, `Your ${plan.package.name} package runs until ${date(plan.package.until, lang)}.`)}</p>}
      {pending && <p className="mx-auto max-w-xl rounded-lg bg-amber-50 px-4 py-2.5 text-center text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{t('আপনার পেমেন্ট যাচাই হচ্ছে। অ্যাডমিন অনুমোদন দিলেই চালু হবে।', 'Your payment is being checked. It starts once the admin approves it.')}</p>}

      {/* plan length */}
      <div className="flex justify-center">
        <div role="radiogroup" aria-label={t('মেয়াদ', 'Plan length')} className="inline-flex rounded-full border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
          {MONTHS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)}
              className={cx('flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-colors', months === m ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white')}>
              {t(`${uiNum(m)} মাস`, `${m} months`)}
              {saving(m) > 0 && <span className={cx('text-xs', months === m ? 'text-emerald-300 dark:text-emerald-700' : 'text-emerald-600')}>−{uiNum(saving(m))}%</span>}
            </button>
          ))}
        </div>
      </div>

      {/* price table: same rows in every column so plans compare at a glance */}
      <div className={cx('grid overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2',
        tiers.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {tiers.map((x, i) => (
          <section key={x.id} aria-label={x.name}
            className={cx('relative flex flex-col border-slate-200 p-6 dark:border-slate-800',
              i > 0 && 'max-sm:border-t', i % 2 === 1 && 'sm:border-l', i >= 2 && 'sm:max-lg:border-t', i > 0 && 'lg:border-l',
              x.featured && 'bg-brand-50/60 dark:bg-brand-500/[0.07]')}>
            {x.featured && <span className="absolute inset-x-0 top-0 h-1 bg-brand-600" />}
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">{x.name}</h2>
              {x.featured && <span className="text-xs font-semibold text-brand-600">{t('প্রস্তাবিত', 'Recommended')}</span>}
            </div>
            <p className="text-sm text-slate-500">{x.note}</p>
            <div className="mt-5 min-h-[4.5rem]">{priceBlock(x)}</div>
            <div className="mt-5">{action(x)}</div>
            <dl className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-sm dark:border-slate-800">
              {rows.map((r) => {
                const v = r.value(x)
                return <div key={r.label} className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">{r.label}</dt>
                  <dd className={cx('font-medium tabular-nums', v === null && 'text-brand-700 dark:text-brand-300')}>{v === null ? t('সীমাহীন', 'Unlimited') : r.unit(v)}</dd>
                </div>
              })}
              <div className="flex items-start gap-2 pt-1 text-slate-600 dark:text-slate-400"><Check className="mt-0.5 size-4 shrink-0 text-slate-400" />{t('প্রশ্ন ব্যাংক, OMR, Word ও PDF', 'Question bank, OMR, Word & PDF')}</div>
            </dl>
          </section>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-slate-500">
        <span>{t('পেমেন্ট করুন', 'Pay with')}</span>
        {PAY_METHODS.filter((m) => plan.payment[m]).map((m) => (
          <span key={m} className="grid h-9 w-20 place-items-center rounded-md bg-white px-2 ring-1 ring-slate-200 dark:ring-slate-700"><PayLogo method={m} className="max-h-7 max-w-full object-contain" /></span>
        ))}
        <span>{t('অ্যাডমিন যাচাই করে চালু করেন', 'The admin checks and turns it on')}</span>
      </div>

      {/* credits: for teachers who only sometimes need more */}
      {onFree && chosen && (
        <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 p-6 dark:border-slate-800 md:flex-row md:items-center">
          <div className="md:flex-1">
            <h2 className="font-semibold">{t('মাঝে মাঝে বেশি লাগে? ক্রেডিট কিনুন', 'Need more only now and then? Buy credits')}</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('দৈনিক লিমিট শেষ হলে ক্রেডিট থেকে কাটা হয়: ১ বার AI বা ১টি ছবি = ১ ক্রেডিট। মেয়াদ শেষ হয় না।', 'Used after the daily limit: 1 AI use or 1 picture = 1 credit. They never expire.')}
              {plan.credits > 0 && <b className="ml-1 text-slate-900 dark:text-white">{t(`আপনার আছে ${uiNum(plan.credits)}টি।`, `You have ${plan.credits}.`)}</b>}</p>
          </div>
          <div role="radiogroup" aria-label={t('ক্রেডিট', 'Credits')} className="flex gap-2">
            {packs.map((c, i) => (
              <button key={c.id} type="button" role="radio" aria-checked={chosen.id === c.id} onClick={() => setPack(i)}
                className={cx('rounded-xl border px-4 py-2 text-center transition-colors', chosen.id === c.id ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700')}>
                <div className="font-semibold tabular-nums">{uiNum(c.credits)}</div>
                <div className={cx('text-xs', chosen.id === c.id ? 'opacity-80' : 'text-slate-500')}>৳{uiNum(c.price)}</div>
              </button>
            ))}
          </div>
          <Button variant="secondary" disabled={pending} title={why}
            onClick={() => setBuy({ kind: 'credits', item: chosen.id, title: t(`${uiNum(chosen.credits)} ক্রেডিট`, `${chosen.credits} credits`), options: [{ value: '0', label: t(`${uiNum(chosen.credits)} ক্রেডিট`, `${chosen.credits} credits`), price: chosen.price }] })}>
            {t(`৳${uiNum(chosen.price)} দিয়ে কিনুন`, `Buy for ৳${chosen.price}`)}</Button>
        </section>
      )}

      <PlanCard plan={plan} reload={load} noBuy />
      {buy && <BuyModal key={buy.kind + (buy.item ?? '')} open onClose={() => setBuy(null)} plan={plan} offer={buy} onDone={() => { setBuy(null); load() }} />}
    </div>
  )
}
