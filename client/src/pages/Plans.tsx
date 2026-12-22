// Subscription page (from the main menu): one price table (free, limit packages, unlimited) with a
// plan-length switch, then credits, then the teacher's own plan and usage.
import { useEffect, useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api } from '../lib/api.ts'
import { Button, Spinner, cx } from '../components/ui.tsx'
import { PayLogo, PAY_METHODS } from '../components/PayLogo.tsx'
import { BuyModal, PlanCard, type Offer, type PlanInfo } from './Account.tsx'
import { takaToCredits, CUSTOM_MAX_TAKA } from '../../../shared/credits.ts'
import { planFeatures, type PlanFeature } from '../lib/planFeatures.ts'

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

/** a solid green "buy" button, so it reads as something to press */
const GO = 'group flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-[15px] font-semibold text-white shadow-sm shadow-emerald-600/30 transition hover:bg-emerald-700 hover:shadow-md active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 dark:ring-offset-slate-900'

export function PlansPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [plan, setPlan] = useState<PlanInfo | null>(null)
  const [buy, setBuy] = useState<Offer | null>(null)
  const [months, setMonths] = useState<Months>('1')
  const [pack, setPack] = useState(0)
  const [amount, setAmount] = useState('')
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
    { label: t('ছবি/পাতা থেকে প্রশ্ন, দিনে', 'Pictures/pages a day'), value: (x) => x.images, unit: (n) => t(`${uiNum(n)}টি`, `${n}`) },
    { label: t('প্রশ্নপত্র সংরক্ষণ', 'Saved papers'), value: (x) => x.papers, unit: (n) => t(`${uiNum(n)}টি`, `${n}`) },
  ]

  // the full service list, in groups; every plan has all of it (the same list is shown to the admin)
  const groups = planFeatures(t, { rate: plan.creditRate ?? 1, minTaka: plan.creditMin ?? 30, sharePer: plan.sharePerCredit ?? 0 })
  /** credits only matter while daily limits apply: the unlimited column says they are not needed */
  const cell = (f: PlanFeature, x: Tier) => f.limitedOnly && x.id === 'unlimited'
    ? <span className="text-[11px] text-slate-400 sm:text-xs">{t('লাগে না', 'Not needed')}</span>
    : <Check className="mx-auto size-4 text-emerald-600" aria-label={t('আছে', 'Included')} />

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
    if (x.featured || x.blocked || !forSale) return <Button className="w-full" variant={x.featured ? 'primary' : 'secondary'} disabled={!forSale || !!x.blocked} title={x.blocked} onClick={x.buy}>
      {x.blocked ?? (x.id === 'unlimited' ? t('আনলিমিটেড নিন', 'Go unlimited') : t('প্যাকেজ নিন', 'Choose package'))}</Button>
    // other packages: a solid green button so it reads as something to press
    return <button type="button" onClick={x.buy} className={cx(GO, 'w-full')}>
      {t('প্যাকেজ নিন', 'Choose package')}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></button>
  }

  const packs = plan.creditPacks.filter((c) => c.price)
  const chosen = packs[Math.min(pack, packs.length - 1)]
  // the teacher's own amount: shown here, worked out again on the server
  const rate = plan.creditRate ?? 1, minTaka = plan.creditMin ?? 30, maxTaka = plan.creditMax ?? CUSTOM_MAX_TAKA
  const own = takaToCredits(amount, rate, minTaka, maxTaka)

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
              <a href="#all-features" onClick={(e) => { e.preventDefault(); document.getElementById('all-features')?.scrollIntoView({ behavior: 'smooth' }) }}
                className="flex items-start gap-2 pt-1 text-slate-600 hover:text-brand-600 dark:text-slate-400"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{t('সব সুবিধা চালু — তালিকা নিচে', 'Every feature included — list below')}</a>
            </dl>
          </section>
        ))}
      </div>

      {/* every service, plan by plan: all plans get every feature, only the daily amounts differ */}
      <section id="all-features" className="scroll-mt-20 space-y-3">
        <div className="text-center">
          <h2 className="text-xl font-semibold">{t('কোন প্ল্যানে কী পাবেন', 'What each plan includes')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('সব প্ল্যানেই সব সুবিধা আছে। তফাত শুধু দিনে কতবার ব্যবহার করা যায়।', 'Every plan has every feature. Only the daily amounts differ.')}</p>
        </div>
        {/* phones: one grouped list (the same in every plan), so nothing is squeezed into narrow columns */}
        <div className="space-y-3 sm:hidden">
          {groups.map((g) => (
            <div key={g.title} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-500">{g.title}</h3>
              <ul className="mt-2 space-y-2.5 text-sm">
                {g.items.map((f) => (
                  <li key={f.name} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                    <span>{f.name}{f.limitedOnly && <span className="text-slate-500"> {t('(আনলিমিটেডে লাগে না)', '(not needed on unlimited)')}</span>}
                      {f.detail && <span className="block text-xs text-slate-500">{f.detail}</span>}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white max-sm:hidden dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full table-fixed text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th scope="col" className="w-[36%] px-3 py-3 text-left font-medium text-slate-500 sm:w-[40%] sm:px-4">{t('সুবিধা', 'Feature')}</th>
                {tiers.map((x) => <th key={x.id} scope="col" className={cx('px-1 py-3 text-center font-semibold sm:px-3', x.featured && 'text-brand-700 dark:text-brand-300')}>{x.name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="px-3 py-2.5 text-left font-normal sm:px-4">{r.label}</th>
                  {tiers.map((x) => { const v = r.value(x); return <td key={x.id} className={cx('px-1 py-2.5 text-center tabular-nums sm:px-3', v === null ? 'font-medium text-brand-700 dark:text-brand-300' : 'font-medium')}>{v === null ? t('সীমাহীন', 'Unlimited') : r.unit(v)}</td> })}
                </tr>
              ))}
              {groups.map((g) => [
                <tr key={g.title} className="bg-slate-50 dark:bg-slate-800/50">
                  <th scope="colgroup" colSpan={tiers.length + 1} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sm:px-4">{g.title}</th>
                </tr>,
                ...g.items.map((f) => (
                  <tr key={f.name}>
                    <th scope="row" className="px-3 py-2.5 text-left font-normal sm:px-4">{f.name}{f.detail && <span className="block text-[11px] text-slate-500 sm:text-xs">{f.detail}</span>}</th>
                    {tiers.map((x) => <td key={x.id} className="px-1 py-2.5 text-center sm:px-3">{cell(f, x)}</td>)}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
        <p className="text-center text-xs text-slate-500">{t('প্রশ্ন, বোর্ড প্যাটার্ন, স্লাইড, অ্যাসাইনমেন্ট আর নোট — প্রতিবার বানানো ১ বার AI ব্যবহার হিসেবে গোনা হয়; ছবি থেকে প্রশ্নে প্রতিটি ছবি/পাতা দৈনিক ছবির সীমা থেকে কাটে। সবার জন্য সাইট ঠিক রাখতে আনলিমিটেডেও অ্যাডমিন ন্যায্য সীমা রাখতে পারেন।', 'Questions, board pattern, slides, assignments and notes each count as 1 AI use; each picture/page counts against the daily picture limit. To keep the site fair for everyone, the admin may set fair-use limits even on unlimited.')}</p>
      </section>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-slate-500">
        <span>{t('পেমেন্ট করুন', 'Pay with')}</span>
        {PAY_METHODS.filter((m) => plan.payment[m]).map((m) => (
          <span key={m} className="grid h-9 w-20 place-items-center rounded-md bg-white px-2 ring-1 ring-slate-200 dark:ring-slate-700"><PayLogo method={m} className="max-h-7 max-w-full object-contain" /></span>
        ))}
        <span>{t('অ্যাডমিন যাচাই করে চালু করেন', 'The admin checks and turns it on')}</span>
      </div>

      {/* credits by use: 1 taka = 1 AI use (at the admin's rate); a ready pack or an amount of the teacher's own */}
      {onFree && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
            <div className="max-w-2xl">
              <h2 className="text-lg font-semibold">{t('যতটুকু ব্যবহার, ততটুকু টাকা', 'Pay only for what you use')}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {rate === 1 ? t('১ টাকা = ১ বার AI ব্যবহার।', '1 taka = 1 AI use.') : t(`১ টাকা = ${uiNum(rate)} বার AI ব্যবহার।`, `1 taka = ${rate} AI uses.`)}{' '}
                {t('দৈনিক লিমিট শেষ হলে ক্রেডিট থেকে কাটা হয় (১ বার AI বা ১টি ছবি = ১ ক্রেডিট), মেয়াদ শেষ হয় না। মাসিক প্যাকেজ আগের মতোই থাকছে।', 'Credits are used after the daily limit (1 AI use or 1 picture = 1 credit) and never expire. Monthly packages stay as they are.')}
                {!!plan.sharePerCredit && t(` প্রশ্ন ব্যাংকে ${uiNum(plan.sharePerCredit)}টি আলাদা AI ব্যবহারের প্রশ্ন শেয়ার করলে ১ ক্রেডিট ফ্রি।`, ` Share questions from ${plan.sharePerCredit} different AI uses in the bank and get 1 credit free.`)}</p>
            </div>
            {plan.credits > 0 && <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{t(`আপনার আছে ${uiNum(plan.credits)} ক্রেডিট`, `You have ${plan.credits} credits`)}</span>}
          </div>
          <div className="grid gap-px bg-slate-200 dark:bg-slate-800 md:grid-cols-2">
            {/* ready packs */}
            <div className="flex flex-col gap-4 bg-white p-6 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-500">{t('তৈরি প্যাক', 'Ready packs')}</h3>
              {chosen ? <>
                <div role="radiogroup" aria-label={t('ক্রেডিট প্যাক', 'Credit packs')} className="flex flex-wrap gap-2">
                  {packs.map((c, i) => (
                    <button key={c.id} type="button" role="radio" aria-checked={chosen.id === c.id} onClick={() => setPack(i)}
                      className={cx('min-w-24 flex-1 rounded-xl border px-4 py-2.5 text-center transition-colors', chosen.id === c.id ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700')}>
                      <div className="font-semibold tabular-nums">{t(`${uiNum(c.credits)} বার`, `${c.credits} uses`)}</div>
                      <div className={cx('text-xs', chosen.id === c.id ? 'opacity-80' : 'text-slate-500')}>৳{uiNum(c.price)}</div>
                    </button>
                  ))}
                </div>
                <button type="button" className={cx(GO, 'mt-auto')} disabled={pending} title={why}
                  onClick={() => setBuy({ kind: 'credits', item: chosen.id, title: t(`${uiNum(chosen.credits)} ক্রেডিট`, `${chosen.credits} credits`), options: [{ value: '0', label: t(`${uiNum(chosen.credits)} ক্রেডিট`, `${chosen.credits} credits`), price: chosen.price }] })}>
                  {t(`৳${uiNum(chosen.price)} দিয়ে কিনুন`, `Buy for ৳${chosen.price}`)}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></button>
              </> : <p className="text-sm text-slate-500">{t('এখন কোনো তৈরি প্যাক নেই — নিচের মতো নিজের পরিমাণ লিখে কিনুন।', 'No ready packs right now — type your own amount instead.')}</p>}
            </div>
            {/* the teacher's own amount: the server works out the credits again from the taka */}
            <form className="flex flex-col gap-4 bg-white p-6 dark:bg-slate-900" onSubmit={(e) => { e.preventDefault(); if (own) setBuy({ kind: 'credits', item: 'custom', amount: String(own.taka), title: t('নিজের মতো ক্রেডিট', 'Credits of your own amount'), options: [{ value: '0', label: t(`${uiNum(own.credits)} ক্রেডিট`, `${own.credits} credits`), price: String(own.taka) }] }) }}>
              <h3 className="text-sm font-semibold text-slate-500">{t('নিজের মতো কিনুন', 'Your own amount')}</h3>
              <label className="block">
                <span className="sr-only">{t('টাকার পরিমাণ', 'Amount in taka')}</span>
                <div className={cx('flex items-center rounded-xl border bg-white px-3 focus-within:ring-2 focus-within:ring-brand-500 dark:bg-slate-950', amount && !own ? 'border-red-400' : 'border-slate-300 dark:border-slate-700')}>
                  <span className="text-lg font-semibold text-slate-400">৳</span>
                  <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d০-৯,]/g, '').slice(0, 8))} placeholder={uiNum(minTaka)}
                    className="h-11 w-full bg-transparent px-2 text-lg font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-slate-300" />
                </div>
              </label>
              <p className={cx('text-sm', amount && !own ? 'text-red-600' : 'text-slate-600 dark:text-slate-400')}>
                {own ? <>= <b className="text-slate-900 dark:text-white">{t(`${uiNum(own.credits)} বার AI ব্যবহার`, `${own.credits} AI uses`)}</b></>
                  : t(`সর্বনিম্ন ৳${uiNum(minTaka)}, সর্বোচ্চ ৳${uiNum(maxTaka)}`, `At least ৳${minTaka}, at most ৳${maxTaka}`)}</p>
              <button type="submit" className={cx(GO, 'mt-auto')} disabled={pending || !own} title={why}>
                {own ? t(`৳${uiNum(own.taka)} দিয়ে কিনুন`, `Buy for ৳${own.taka}`) : t('পরিমাণ লিখুন', 'Type an amount')}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></button>
            </form>
          </div>
        </section>
      )}

      <PlanCard plan={plan} reload={load} noBuy />
      {buy && <BuyModal key={buy.kind + (buy.item ?? '')} open onClose={() => setBuy(null)} plan={plan} offer={buy} onDone={() => { setBuy(null); load() }} />}
    </div>
  )
}
