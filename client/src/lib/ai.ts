// Client side of AI: sends work to our server (which holds the keys and the memory)
// and turns the JSON answer into Question objects.
import { DEFAULT_MARKS, type AiResult, type AiTask, type GenerateRequest, type ImproveAction, type Question, type DocRequest } from '../../../shared/types.ts'
import { STYLE_BY_ID, isMathSubject, cqPartMarks } from '../../../shared/qstyles.ts'
import { useEffect, useState } from 'react'
import { api, ApiError, BASE } from './api.ts'
import { uid } from './util.ts'
import { cleanSvg, liftSvg } from './figure.ts'

export interface AiProviderOption { id: number; name: string; kind: string; model: string; vision: boolean; isDefault: boolean }

/** Live progress from the server while an AI job runs (one event per line). */
export type AiEvent =
  | { t: 'start'; models: string[] }
  | { t: 'status'; bn: string; en: string }
  | { t: 'try'; i: number; total: number; name: string; model: string; attempt?: number; max?: number }
  | { t: 'retry'; attempt: number; max: number; code: string; name: string }
  | { t: 'fail'; name: string; code: string; message: string; next: string | null }
  /** many teachers at once: waiting in line for this model (place 1 = next) */
  | { t: 'queue'; position: number; waitSec: number; name: string }
  | { t: 'done'; result: AiResult; provider: AiUsed }
  | { t: 'error'; error: string; message: string }
export interface AiUsed { id: number; name: string; model: string }

/** The free-plan counter on the Create page refreshes when an AI job ends. */
let doneTimer: ReturnType<typeof setTimeout> | undefined
const noteDone = () => { clearTimeout(doneTimer); doneTimer = setTimeout(() => window.dispatchEvent(new Event('ql-ai-done')), 800) }

type RunBody = { task: AiTask; images?: string[]; text?: string; pageText?: string; request?: GenerateRequest; question?: Question; action?: ImproveAction; note?: string; providerId?: number | null; job?: string; pages?: number; jobPages?: number; doc?: DocRequest }

/** How many times one job is sent to the server when the connection breaks on the way. */
export const SEND_TIMES = 2

/**
 * Whether a failed send should go out again: only when the line to our server broke (the server itself
 * already tries other models), never after the teacher stopped it, and at most SEND_TIMES sends in all.
 */
export function shouldResend(err: unknown, sent: number, aborted: boolean): boolean {
  if (aborted || sent >= SEND_TIMES) return false
  if (err instanceof ApiError) return err.code === 'dropped'
  // fetch itself failed (offline for a moment, server restarting)
  return err instanceof TypeError
}

/**
 * Every job gets an id before it is sent, so a resend after a broken line carries the same id and the server
 * counts it as the same use, not a second one.
 */
export const withJob = (body: RunBody): RunBody => (body.job ? body : { ...body, job: uid() })

export async function runAi(body: RunBody, signal?: AbortSignal, onEvent?: (e: AiEvent) => void): Promise<{ result: AiResult; provider: AiUsed }> {
  const once = withJob(body)
  for (let sent = 1; ; sent++) {
    try {
      return await runAiOnce(once, signal, onEvent)
    } catch (err) {
      if (!shouldResend(err, sent, !!signal?.aborted)) throw err
      onEvent?.({ t: 'retry', attempt: sent + 1, max: SEND_TIMES, code: 'connection', name: '' })
      await new Promise((r) => setTimeout(r, 2000))
      if (signal?.aborted) throw err
    }
  }
}

async function runAiOnce(body: RunBody, signal?: AbortSignal, onEvent?: (e: AiEvent) => void): Promise<{ result: AiResult; provider: AiUsed }> {
  const res = await fetch(BASE + '/ai/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin', signal })
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    if (res.status === 401) window.dispatchEvent(new Event('ql-logout'))
    if (res.status === 429) noteDone()
    throw new ApiError(res.status, data.error ?? 'error', data.message ?? data.error ?? `HTTP ${res.status}`)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (value) buf += value
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1)
      if (!line) continue
      const ev = JSON.parse(line) as AiEvent
      onEvent?.(ev)
      if (ev.t === 'done') { noteDone(); return { result: ev.result, provider: ev.provider } }
      if (ev.t === 'error') throw new ApiError(502, ev.error, ev.message)
    }
    if (done) throw new ApiError(502, 'dropped', 'সার্ভারের সাথে সংযোগ কেটে গেছে — আবার চেষ্টা করুন')
  }
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', '-': '⁻', '+': '⁺' }

/** Tidy model text: x^2 -> x², x^(n+1) -> xⁿ⁺¹ where possible, no stray "ক." / "(খ)" / "1." label in front. */
export function cleanAiText(s: unknown, stripLabel = false): string {
  let t = String(s ?? '').trim()
    .replace(/\^\(?([0-9n+-]+)\)?/g, (m, e: string) => [...e].every((c) => SUP[c]) ? [...e].map((c) => SUP[c]).join('') : m)
    .replace(/\bsqrt\s*\(\s*([^()]+?)\s*\)/g, (_m, x: string) => /^[\w.]+$/.test(x) ? `√${x}` : `√(${x})`)
    .replace(/\bsqrt\s*(?=[\w(])/g, '√')
  if (stripLabel) t = t.replace(/^\(?\s*(?:[কখগঘঙ]|[a-dA-D]|[০-৯0-9]{1,2})\s*[).।:](?=\s|$)\s*/, '')
  return t
}

/**
 * Maths creative questions have three parts (ক 2, খ 4, গ 4) on the board paper. A model that still
 * writes a fourth part has it cut, with its answer, and the marks set to the board's.
 */
export function fitMathCq(items: { id: string; text: string; marks?: number }[], answer: string): { items: typeof items; answer: string } {
  if (items.length < 3) return { items, answer }
  const marks = cqPartMarks('গণিত')
  const kept = items.slice(0, 3).map((it, k) => ({ ...it, marks: marks[k] }))
  // the answer of the cut part: from a line starting with "ঘ" (or "(ঘ)", "ঘ.") to the end
  const cutAnswer = items.length > 3 ? answer.replace(/(^|\n)\s*\(?ঘ\s*[).।:][\s\S]*$/, '').trimEnd() : answer
  return { items: kept, answer: cutAnswer }
}

export function aiToQuestions(r: AiResult, meta: Partial<Question['meta']> = {}, opts: { source?: string; markAi?: boolean; /** copied from pages as they are: no board fixes */ exact?: boolean } = {}): Question[] {
  const now = Date.now()
  const out: Question[] = []
  for (const a of r.questions ?? []) {
    const isMcq = a.type === 'mcq'
    let items: { id: string; text: string; marks?: number }[] = isMcq
      ? (a.options ?? []).map((t) => ({ id: uid(), text: cleanAiText(t, true) }))
      : a.type === 'cq' ? (a.parts ?? []).map((p) => ({ id: uid(), text: cleanAiText(p.text, true), ...(p.marks != null ? { marks: Number(p.marks) } : {}) })) : []
    let answer = ''
    if (isMcq && a.answer_index != null && items[a.answer_index]) answer = items[a.answer_index].id
    else if (isMcq && a.answer) answer = items.find((i) => i.text === a.answer.trim())?.id ?? ''
    else if (!isMcq) answer = a.answer ?? ''
    if (a.type === 'cq' && !opts.exact && !a.continues_previous && isMathSubject(meta.subject)) ({ items, answer } = fitMathCq(items, answer))
    const partSum = items.reduce((s, i) => s + ((i as { marks?: number }).marks ?? 0), 0)
    const q: Question = {
      id: uid(), type: a.type, stem: cleanAiText(a.stem), items, answer,
      marks: a.type === 'cq' && partSum ? partSum : a.marks ?? STYLE_BY_ID.get(a.style ?? '')?.marks ?? DEFAULT_MARKS[a.type],
      meta: { className: '', subject: '', chapter: '', difficulty: a.difficulty || '', tags: [], ...meta, ...(a.difficulty ? { difficulty: a.difficulty } : {}) },
      source: opts.source, createdAt: now, updatedAt: now, ...(r.runId ? { aiRun: r.runId } : {}),
      ...(a.style && STYLE_BY_ID.get(a.style)?.base === a.type ? { style: a.style } : {}),
      ...(cleanSvg(a.figure) ? { figure: cleanSvg(a.figure) } : {}),
    }
    if (a.continues_previous && out.length) {
      const prev = out[out.length - 1]
      prev.stem = [prev.stem, q.stem].filter(Boolean).join('\n')
      prev.items = [...prev.items, ...q.items]
      continue
    }
    out.push(q)
  }
  for (let i = 0; i < out.length; i++) out[i] = liftSvg(out[i])
  if (opts.markAi) for (const q of out) q.aiOriginal = JSON.stringify(q)
  return out
}

/** How many AI calls run at the same time when the work is split. */
export const PARALLEL = 4

/**
 * The "good" models that share split work: the chosen model (or the default) plus the
 * next best image-reading model. Each call still falls back to the other models if its own fails.
 */
export function lanes(providers: { id: number; vision: boolean; isDefault?: boolean }[], chosenId: number | null | undefined, count = 2): (number | undefined)[] {
  const vision = providers.filter((p) => p.vision)
  const first = vision.find((p) => p.id === chosenId) ?? vision.find((p) => p.isDefault) ?? vision[0]
  const ids = [first, ...vision.filter((p) => p !== first)].filter(Boolean).slice(0, count).map((p) => p!.id)
  return ids.length ? ids : [chosenId ?? undefined]
}

/** Which model a worker uses: all but the last worker use the fastest model, the last one the second model. */
export const laneOf = (worker: number, ids: unknown[]) => (ids.length > 1 && worker === PARALLEL - 1 ? 1 : 0)

/**
 * Runs one AI call on its lane's model. A call still running after `afterMs` (a stuck or slow
 * model) also starts on the other good model; the first answer wins and the other is stopped.
 */
export async function runAiLane(body: Parameters<typeof runAi>[0], ids: (number | undefined)[], lane: number, signal: AbortSignal, onEvent?: (e: AiEvent) => void, afterMs = 25_000): ReturnType<typeof runAi> {
  const primary = ids[lane], fast = lane === 0 ? ids[1] : ids[0]
  if (fast === undefined || primary === fast) return runAi({ ...body, providerId: primary }, signal, onEvent)
  return new Promise((resolve, reject) => {
    const ctls: AbortController[] = []
    let running = 0, done = false, lastErr: unknown
    const stopAll = () => { clearTimeout(timer); ctls.forEach((c) => c.abort()) }
    signal.addEventListener('abort', stopAll, { once: true })
    const start = (providerId: number | undefined) => {
      const c = new AbortController(); ctls.push(c); running++
      runAi({ ...body, providerId }, c.signal, onEvent).then(
        (r) => { if (done) return; done = true; stopAll(); resolve(r) },
        (e) => {
          lastErr = e
          if (--running > 0 || done) return
          // the first model failed outright: try the other one at once instead of waiting
          if (ctls.length === 1 && !signal.aborted && lane !== 0) { clearTimeout(timer); start(fast); return }
          done = true; stopAll(); reject(lastErr)
        },
      )
    }
    const timer = setTimeout(() => { if (!done && ctls.length === 1) start(fast) }, afterMs)
    start(primary)
  })
}

/** Runs fn over items with at most `limit` running at once; results keep the item order. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, index: number, worker: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length)
  let next = 0
  const worker = async (w: number) => {
    while (next < items.length) {
      const i = next++
      try { out[i] = { status: 'fulfilled', value: await fn(items[i], i, w) } } catch (reason) { out[i] = { status: 'rejected', reason } }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, (_, w) => worker(w)))
  return out
}

/** The AI models this teacher can choose from (enabled ones, best first). */
export function useProviders() {
  const [list, setList] = useState<AiProviderOption[]>([])
  useEffect(() => { api<AiProviderOption[]>('/ai/providers').then(setList).catch(() => {}) }, [])
  return list
}
