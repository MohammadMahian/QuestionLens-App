// Subscription page (from the main menu): free vs unlimited side by side, prices, and buying.
import { useEffect, useState } from 'react'
import { Check, Crown, Sparkles } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api } from '../lib/api.ts'
import { Badge, Button, Card, Spinner, cx } from '../components/ui.tsx'
import { BuyModal, PlanCard, type PlanInfo } from './Account.tsx'

const date = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function PlansPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [plan, setPlan] = useState<PlanInfo | null>(null)
  const [buy, setBuy] = useState(false)
  const load = () => api<PlanInfo>('/me/plan').then(setPlan, () => {})
  useEffect(() => { load() }, [])
  if (!plan) return <div className="grid place-items-center py-20"><Spinner /></div>

  const pending = plan.requests.some((r) => r.status === 'pending')
  const paid = plan.plan !== 'free'
  const num = (s: string) => Number(String(s).replace(/[^\d.]/g, '')) || 0
  const one = num(plan.prices['1'])
  const offers = (['1', '6', '12'] as const).map((m) => {
    const p = num(plan.prices[m]), per = p ? Math.round(p / Number(m)) : 0
    return { m, p, per, save: one && per && per < one ? Math.round((1 - per / one) * 100) : 0 }
  })
  const feature = (text: string) => <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{text}</li>

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('সাবস্ক্রিপশন', 'Subscription')}</h1>
        <p className="mt-1 text-slate-600 dark:text-slate-400">{t('ফ্রি-তে শুরু করুন; বেশি দরকার হলে আনলিমিটেড নিন — bKash/Nagad দিয়ে পেমেন্ট।', 'Start free; go unlimited when you need more — pay with bKash/Nagad.')}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className={cx(!paid && 'ring-2 ring-brand-500/40')}>
          <div className="flex h-full flex-col gap-4 p-5">
            <div className="flex items-center gap-2">
              <Sparkles className="size-5 text-slate-500" /><h2 className="text-lg font-semibold">{t('ফ্রি', 'Free')}</h2>
              {!paid && <Badge color="brand">{t('আপনার প্ল্যান', 'Your plan')}</Badge>}
            </div>
            <p className="text-3xl font-bold">৳{uiNum(0)}</p>
            <ul className="space-y-2 text-sm">
              {feature(t(`দিনে ${uiNum(plan.limits.aiPerDay)} বার AI (প্রশ্ন, স্লাইড, অ্যাসাইনমেন্ট)`, `${plan.limits.aiPerDay} AI uses a day (questions, slides, assignments)`))}
              {feature(t(`দিনে ${uiNum(plan.limits.imagesPerDay)}টি ছবি/পাতা থেকে প্রশ্ন`, `Questions from ${plan.limits.imagesPerDay} pictures/pages a day`))}
              {feature(t(`${uiNum(plan.limits.papers)}টি প্রশ্নপত্র সংরক্ষণ`, `Save ${plan.limits.papers} question paper${plan.limits.papers === 1 ? '' : 's'}`))}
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
            <div className="grid grid-cols-3 gap-2">
              {offers.map((o) => (
                <div key={o.m} className="rounded-xl border border-slate-200 p-2.5 text-center dark:border-slate-700">
                  <div className="text-sm text-slate-500">{t(`${uiNum(o.m)} মাস`, `${o.m} mo`)}</div>
                  <div className="text-lg font-bold">{o.p ? `৳${uiNum(plan.prices[o.m])}` : <span className="text-sm font-medium text-slate-400">{t('শীঘ্রই', 'Soon')}</span>}</div>
                  {o.m !== '1' && o.per > 0 && <div className="text-xs text-slate-500">{t(`মাসে ৳${uiNum(o.per)}`, `৳${o.per}/mo`)}</div>}
                  {o.save > 0 && <div className="mt-1 text-xs font-semibold text-emerald-600">{t(`${uiNum(o.save)}% সাশ্রয়`, `Save ${o.save}%`)}</div>}
                </div>
              ))}
            </div>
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
                  : <Button variant="primary" className="w-full" icon={<Crown className="size-4" />} onClick={() => setBuy(true)}>{plan.plan === 'paid' ? t('মেয়াদ বাড়ান', 'Extend') : t('আনলিমিটেড নিন', 'Go unlimited')}</Button>}
            </div>
          </div>
        </Card>
      </div>

      <PlanCard plan={plan} reload={load} noBuy />
      <BuyModal open={buy} onClose={() => setBuy(false)} plan={plan} onDone={() => { setBuy(false); load() }} />
    </div>
  )
}
