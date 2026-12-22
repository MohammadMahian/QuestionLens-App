// Live progress for AI work: an animated header, a bar, the list of steps and
// what each model did (tried, failed and why, which one came next).
import { useEffect, useMemo, useState } from 'react'
import { Sparkles, Check, X, Loader2, ArrowRight, Bot } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { cx } from './ui.tsx'
import type { AiEvent } from '../lib/ai.ts'

export type StepState = 'wait' | 'active' | 'done' | 'fail'
export interface PStep { id: string; label: string; state: StepState; detail?: string; frac?: number; since?: number }
export interface PLog { id: number; text: string; kind: 'info' | 'warn' | 'ok' }
export interface Progress { steps: PStep[]; log: PLog[]; startedAt: number }

const REASON: Record<string, [string, string]> = {
  rate_limit: ['ব্যস্ত, বিনামূল্যের সীমা শেষ', 'busy, free limit reached'],
  timeout: ['অনেক সময় নিচ্ছে', 'taking too long'],
  server: ['সার্ভারে সমস্যা', 'server problem'],
  connection: ['সংযোগ হয়নি', 'could not connect'],
  bad_output: ['উত্তর ঠিকমতো আসেনি', 'answer was not usable'],
  max_tokens: ['উত্তর অনেক বড় হয়ে গেছে', 'answer too long'],
  model: ['মডেল পাওয়া যায়নি', 'model not found'],
  auth: ['key কাজ করছে না', 'key not working'],
  permission: ['অনুমতি নেই', 'no permission'],
  bad_request: ['অনুরোধ নিচ্ছে না', 'request rejected'],
  refusal: ['উত্তর দিতে রাজি হয়নি', 'refused'],
  busy: ['অনেক ভিড়, লাইন লম্বা', 'too busy, long line'],
  gate_timeout: ['লাইনে অনেকক্ষণ অপেক্ষা হয়েছে', 'waited in line too long'],
}

let logId = 0

/** State and helpers for one AI job's progress. */
export function useAiProgress() {
  const [p, setP] = useState<Progress | null>(null)
  const lang = useUi((s) => s.lang)
  const ctl = useMemo(() => {
    const bn = lang === 'bn'
    const log = (text: string, kind: PLog['kind'] = 'info') => setP((x) => x && { ...x, log: [...x.log, { id: ++logId, text, kind }] })
    const step = (id: string, state: StepState, detail?: string, frac?: number) => setP((x) => x && {
      ...x,
      steps: x.steps.map((s) => (s.id === id ? { ...s, state, detail: detail ?? s.detail, frac, since: s.since ?? (state === 'active' ? Date.now() : undefined) } : s)),
    })
    /** Turns the server's events into updates of one step (default 'ai') and log lines. */
    const onAiFor = (sid: string) => (e: AiEvent) => {
      if (e.t === 'start') log(bn ? `${uiNum(e.models.length)}টি মডেল প্রস্তুত, একটা না পারলে পরেরটা কাজ করবে` : `${e.models.length} models ready; if one fails the next takes over`)
      else if (e.t === 'status') log(bn ? e.bn : e.en)
      else if (e.t === 'retry') {
        // a failed call starts again on its own: say so, with how many tries are left
        step(sid, 'active', bn ? `আবার চেষ্টা করছে (${uiNum(e.attempt)}/${uiNum(e.max)})…` : `Retrying (${e.attempt}/${e.max})…`)
        log(bn ? `নিজে থেকে আবার চেষ্টা (${uiNum(e.attempt)}/${uiNum(e.max)})${e.name ? ` — ${e.name}` : ''}` : `Retrying on its own (${e.attempt}/${e.max})${e.name ? ` — ${e.name}` : ''}`, 'warn')
      } else if (e.t === 'try') {
        const again = e.attempt && e.max && e.attempt > 1
        step(sid, 'active', again
          ? (bn ? `আবার চেষ্টা করছে (${uiNum(e.attempt!)}/${uiNum(e.max!)})… ${e.name} কাজ করছে` : `Retrying (${e.attempt}/${e.max})… ${e.name} is working`)
          : (bn ? `${e.name} কাজ করছে…` : `${e.name} is working…`))
        log(bn ? `${e.name} চেষ্টা করছে` : `Trying ${e.name}`)
      } else if (e.t === 'queue') {
        // many teachers at once: this call waits its turn on the model
        step(sid, 'active', bn ? `লাইনে আছেন: ${uiNum(e.position)} নম্বর (~${uiNum(e.waitSec)} সেকেন্ড)` : `In line: number ${e.position} (~${e.waitSec} s)`)
      } else if (e.t === 'fail') {
        const r = REASON[e.code] ?? [e.message, e.message]
        log(`${e.name}: ${bn ? r[0] : r[1]}${e.next ? (bn ? ` → ${e.next}-এ যাচ্ছে` : ` → switching to ${e.next}`) : ''}`, 'warn')
      } else if (e.t === 'done') {
        step(sid, 'done', bn ? `${e.provider.name} উত্তর দিয়েছে` : `${e.provider.name} answered`)
        log(bn ? `${e.provider.name} সফল` : `${e.provider.name} succeeded`, 'ok')
      } else if (e.t === 'error') step(sid, 'fail', e.message)
    }
    return {
      start: (steps: { id: string; label: string }[]) => setP({ steps: steps.map((s) => ({ ...s, state: 'wait' as const })), log: [], startedAt: Date.now() }),
      step,
      log,
      end: () => setP(null),
      onAi: onAiFor('ai'),
      onAiFor,
    }
  }, [lang])
  return [p, ctl] as const
}

function percent(p: Progress, now: number): number {
  const parts = p.steps.map((s) => {
    if (s.state === 'done') return 1
    if (s.state !== 'active') return 0
    if (s.frac !== undefined) return s.frac
    // the AI gives no percentage: creep towards 95% so the bar never looks stuck
    if (s.since) return 0.95 * (1 - Math.exp(-(now - s.since) / 20000))
    return 0.3
  })
  return Math.min(99, Math.round((parts.reduce((a, b) => a + b, 0) / p.steps.length) * 100))
}

export function AiProgressCard({ p, className, onClose }: { p: Progress; className?: string; onClose?: () => void }) {
  const t = useT()
  const [now, setNow] = useState(Date.now())
  const running = p.steps.some((s) => s.state === 'active' || s.state === 'wait') && !p.steps.some((s) => s.state === 'fail')
  // the clock stops when the job ends
  useEffect(() => { if (!running) return; const id = setInterval(() => setNow(Date.now()), 300); return () => clearInterval(id) }, [running])
  const active = p.steps.find((s) => s.state === 'active') ?? p.steps.find((s) => s.state === 'wait')
  const failed = p.steps.some((s) => s.state === 'fail')
  const pct = running ? percent(p, now) : failed ? percent(p, now) : 100
  const secs = Math.max(0, Math.floor((now - p.startedAt) / 1000))

  return (
    <div className={cx('animate-pop rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900', className)} role="status" aria-live="polite">
      <div className="flex items-center gap-4">
        <div className="relative grid size-16 shrink-0 place-items-center" aria-hidden>
          {!failed && <span className="absolute inset-0 animate-ripple rounded-full bg-brand-500/25" />}
          <span className={cx('absolute inset-0 rounded-full border-2', failed ? 'border-red-400' : 'animate-orbit border-brand-500/15 border-t-brand-500')} />
          {!failed && <span className="absolute inset-2 animate-orbit-rev rounded-full border-2 border-violet-400/15 border-b-violet-400" />}
          {failed ? <X className="size-6 text-red-500" /> : <Sparkles className="size-6 animate-pulse text-brand-600 dark:text-brand-100" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{failed ? t('কাজটি শেষ করা যায়নি', 'Could not finish') : active?.label ?? t('শেষ হচ্ছে…', 'Finishing…')}</p>
          <p className="truncate text-sm text-slate-500">{(failed ? p.steps.find((s) => s.state === 'fail') : active)?.detail ?? ''}</p>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="text-2xl font-bold text-brand-600 dark:text-brand-100">{uiNum(pct)}%</p>
          <p className="text-xs text-slate-500">{t(`${uiNum(secs)} সেকেন্ড`, `${secs} s`)}</p>
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label={t('বন্ধ করুন', 'Close')} className="-mr-2 -mt-8 self-start rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><X className="size-4" /></button>}
      </div>

      <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={cx('h-full rounded-full transition-[width] duration-500', failed ? 'bg-red-400' : 'animate-shimmer bg-[linear-gradient(90deg,#6366f1,#a78bfa,#6366f1)] bg-[length:200%_100%]')} style={{ width: `${Math.max(pct, 3)}%` }} />
      </div>

      <ol className="mt-4 space-y-2">
        {p.steps.map((s) => (
          <li key={s.id} className="flex items-start gap-2.5 text-sm">
            <span className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
              s.state === 'done' && 'bg-emerald-500 text-white',
              s.state === 'active' && 'text-brand-600 dark:text-brand-100',
              s.state === 'fail' && 'bg-red-500 text-white',
              s.state === 'wait' && 'border-2 border-slate-200 dark:border-slate-700')}>
              {s.state === 'done' && <Check className="size-3.5" strokeWidth={3} />}
              {s.state === 'active' && <Loader2 className="size-5 animate-spin" />}
              {s.state === 'fail' && <X className="size-3.5" strokeWidth={3} />}
            </span>
            <div className="min-w-0">
              <p className={cx(s.state === 'wait' ? 'text-slate-400' : 'font-medium', s.state === 'done' && 'text-slate-600 dark:text-slate-300')}>{s.label}</p>
              {s.detail && s.state !== 'wait' && <p className="text-xs text-slate-500">{s.detail}</p>}
            </div>
          </li>
        ))}
      </ol>

      {p.log.length > 0 && (
        <div className="mt-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Bot className="size-3.5" />{t('মডেলের খবর', 'Model activity')}</p>
          <ul className="space-y-1 text-xs">
            {p.log.slice(-6).map((l) => (
              <li key={l.id} className={cx('flex items-start gap-1.5 animate-fade', l.kind === 'warn' && 'text-amber-700 dark:text-amber-300', l.kind === 'ok' && 'text-emerald-700 dark:text-emerald-300', l.kind === 'info' && 'text-slate-600 dark:text-slate-300')}>
                {l.kind === 'ok' ? <Check className="mt-0.5 size-3 shrink-0" /> : l.kind === 'warn' ? <ArrowRight className="mt-0.5 size-3 shrink-0" /> : <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current" />}
                <span>{l.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
