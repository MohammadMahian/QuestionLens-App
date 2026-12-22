// A line in front of each AI model: at most `maxParallel` calls in flight and `rpm` calls started per minute,
// so many teachers at once wait their turn ("in line: number 3") instead of all getting 429 from a free key.
// Fair order: the teacher with fewer calls running on this model goes first, then first come.
// Pure apart from timers; the clock is passed in, so it can be tested with fake timers.

export interface GateLimits { maxParallel: number; rpm: number }
export interface WaitInfo { position: number; waitSec: number }

/** The wait would be too long (`busy`, try the next model) or took too long (`gate_timeout`). */
export class GateBusy extends Error {
  code: 'busy' | 'gate_timeout'
  constructor(code: 'busy' | 'gate_timeout') {
    super(code === 'busy' ? 'এই মডেলে এখন অনেক ভিড়' : 'এই মডেলের লাইনে অনেকক্ষণ অপেক্ষা হয়েছে')
    this.code = code
  }
}

/** After a 429 the model gets half as many calls per minute for this long. */
export const SLOW_MS = 5 * 60_000
const MINUTE = 60_000

export const cleanLimits = (l: Partial<GateLimits>): GateLimits => ({
  maxParallel: Math.min(100, Math.max(1, Math.floor(Number(l.maxParallel)) || 4)),
  rpm: Math.min(10000, Math.max(0, Math.floor(Number(l.rpm)) || 0)),
})

interface Waiter { userId: number; seq: number; go: () => void; report?: (w: WaitInfo) => void; last?: string }

export interface AcquireOptions {
  /** reject at once with GateBusy('busy') when the estimated wait is longer than this */
  maxWaitSec?: number
  /** give up waiting after this long with GateBusy('gate_timeout') */
  capMs?: number
  /** told the place in line and the estimated wait whenever they change */
  onWait?: (w: WaitInfo) => void
}

export class ModelGate {
  private limits: GateLimits
  private running = 0
  private byUser = new Map<number, number>()
  private starts: number[] = []
  private waiting: Waiter[] = []
  private seq = 0
  private slowRpm = 0
  private slowUntil = 0
  /** how long a call usually takes (moving average), for the wait estimate */
  private avgMs = 20_000
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly now: () => number

  constructor(limits: Partial<GateLimits>, now: () => number = Date.now) {
    this.limits = cleanLimits(limits)
    this.now = now
  }

  get active() { return this.running }
  get queued() { return this.waiting.length }

  setLimits(l: Partial<GateLimits>) {
    const c = cleanLimits(l)
    if (c.maxParallel === this.limits.maxParallel && c.rpm === this.limits.rpm) return
    this.limits = c
    this.pump()
  }

  /** Calls per minute in force now (0 = no limit): the admin's number, or less for a while after a 429. */
  rpm(): number {
    return this.slowUntil > this.now() ? this.slowRpm : this.limits.rpm
  }

  /** The model answered 429: half as many calls per minute (at least 1) for SLOW_MS. */
  rateLimited() {
    const cur = this.rpm() || Math.max(2, this.recent())
    this.slowRpm = Math.max(1, Math.floor(cur / 2))
    this.slowUntil = this.now() + SLOW_MS
  }

  /** About how many seconds the waiter at `index` (0 = next in line) waits. */
  estimate(index: number): number {
    let rate = this.limits.maxParallel / (this.avgMs / 1000)
    const r = this.rpm()
    if (r) rate = Math.min(rate, r / 60)
    return Math.max(1, Math.ceil((index + 1) / rate))
  }

  /**
   * Resolves with a release function once this teacher's call may start. Rejects with GateBusy when the wait
   * would be too long or took too long, or with the signal's reason when the caller gives up.
   */
  acquire(userId: number, signal?: AbortSignal, opts: AcquireOptions = {}): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('aborted'))
    if (!this.waiting.length && this.free()) { this.start(userId); return Promise.resolve(this.releaser(userId)) }
    const w: Waiter = { userId, seq: ++this.seq, go: () => {}, report: opts.onWait }
    const place = this.ordered([...this.waiting, w]).indexOf(w)
    if (opts.maxWaitSec !== undefined && this.estimate(place) > opts.maxWaitSec) return Promise.reject(new GateBusy('busy'))
    return new Promise((ok, fail) => {
      const leave = () => {
        clearTimeout(cap)
        signal?.removeEventListener('abort', onAbort)
        const i = this.waiting.indexOf(w)
        if (i >= 0) this.waiting.splice(i, 1)
      }
      const onAbort = () => { leave(); fail(signal!.reason ?? new Error('aborted')); this.report() }
      const cap = opts.capMs ? setTimeout(() => { leave(); fail(new GateBusy('gate_timeout')); this.report() }, opts.capMs) : undefined
      w.go = () => { leave(); ok(this.releaser(userId)) }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.waiting.push(w)
      this.pump()
    })
  }

  /** About how many seconds a call that asks now would wait (0 = it starts at once). Used to pick the model with the shortest line. */
  expectedWait(): number {
    if (!this.waiting.length && this.free()) return 0
    const r = this.rpm()
    // the per-minute limit is used up: the next place opens when the oldest start is a minute old
    const minute = r && this.recent() >= r ? Math.max(0, Math.ceil((this.starts[0] + MINUTE - this.now()) / 1000)) : 0
    return Math.max(minute, this.waiting.length ? this.estimate(this.waiting.length) : 1)
  }

  /** Calls started in the last minute. */
  private recent(): number {
    const since = this.now() - MINUTE
    while (this.starts.length && this.starts[0] <= since) this.starts.shift()
    return this.starts.length
  }

  private free(): boolean {
    const r = this.rpm()
    return this.running < this.limits.maxParallel && (!r || this.recent() < r)
  }

  /** Fewer calls running for that teacher first, then first come. */
  private ordered(list = this.waiting): Waiter[] {
    const n = (w: Waiter) => this.byUser.get(w.userId) ?? 0
    return [...list].sort((a, b) => n(a) - n(b) || a.seq - b.seq)
  }

  private start(userId: number) {
    this.running++
    this.byUser.set(userId, (this.byUser.get(userId) ?? 0) + 1)
    this.recent()
    this.starts.push(this.now())
  }

  private releaser(userId: number) {
    const t0 = this.now()
    let done = false
    return () => {
      if (done) return
      done = true
      this.running--
      const left = (this.byUser.get(userId) ?? 1) - 1
      if (left > 0) this.byUser.set(userId, left); else this.byUser.delete(userId)
      this.avgMs = Math.max(1000, this.avgMs * 0.8 + (this.now() - t0) * 0.2)
      this.pump()
    }
  }

  private pump() {
    clearTimeout(this.timer)
    this.timer = undefined
    while (this.waiting.length && this.free()) {
      const w = this.ordered()[0]
      this.waiting.splice(this.waiting.indexOf(w), 1)
      this.start(w.userId)
      w.go()
    }
    if (!this.waiting.length) return
    // only the per-minute limit holds them back: it frees by itself when the oldest call leaves the minute
    if (this.running < this.limits.maxParallel && this.starts.length) {
      this.timer = setTimeout(() => this.pump(), Math.max(10, this.starts[0] + MINUTE - this.now() + 1))
      this.timer.unref?.()
    }
    this.report()
  }

  /** Tells every waiter its place and wait, when they changed. */
  private report() {
    this.ordered().forEach((w, i) => {
      const info = { position: i + 1, waitSec: this.estimate(i) }
      const key = `${info.position}:${info.waitSec}`
      if (key === w.last) return
      w.last = key
      w.report?.(info)
    })
  }
}

const gates = new Map<number, ModelGate>()
/** The line for one model; its limits follow the admin's settings. */
export function gateFor(providerId: number, limits: Partial<GateLimits>): ModelGate {
  let g = gates.get(providerId)
  if (!g) gates.set(providerId, g = new ModelGate(limits))
  else g.setLimits(limits)
  return g
}

/**
 * AI runs going on now, per teacher. All calls of one job (a full paper sends its parts at once, each part may
 * also start on a second model) count as one run: at most `maxJobs` runs and `maxCalls` calls at the same time.
 */
export class TeacherRuns {
  private by = new Map<number, Map<string, number>>()
  private n = 0
  readonly maxJobs: number
  readonly maxCalls: number
  constructor(maxJobs = 3, maxCalls = 10) { this.maxJobs = maxJobs; this.maxCalls = maxCalls }

  /** Starts a call: returns its end function, or null when the teacher already has too much running. */
  start(userId: number, job: string): (() => void) | null {
    const m = this.by.get(userId) ?? new Map<string, number>()
    const key = job || `#${++this.n}`
    let calls = 0
    for (const c of m.values()) calls += c
    if (calls >= this.maxCalls || (!m.has(key) && m.size >= this.maxJobs)) return null
    m.set(key, (m.get(key) ?? 0) + 1)
    this.by.set(userId, m)
    let done = false
    return () => {
      if (done) return
      done = true
      const left = (m.get(key) ?? 1) - 1
      if (left > 0) m.set(key, left); else m.delete(key)
      if (!m.size) this.by.delete(userId)
    }
  }
}

/**
 * Single-call jobs (documents, improve, reading a page) that finished a moment ago. When the line to the browser
 * broke just after the answer, the browser sends the same request again with the same job id: that resend is
 * the same use, not a new one. Only the very same request counts, at most `resends` times, for `keepMs`.
 */
export class DoneJobs {
  private m = new Map<string, { hash: string; run: string; at: number; left: number }>()
  private readonly now: () => number
  readonly keepMs: number
  readonly resends: number
  constructor(now: () => number = Date.now, keepMs = 10 * 60_000, resends = 2) { this.now = now; this.keepMs = keepMs; this.resends = resends }

  remember(userId: number, job: string, hash: string, run: string) {
    if (!job) return
    const old = this.now() - this.keepMs
    for (const [k, e] of this.m) if (e.at < old) this.m.delete(k)
    this.m.set(`${userId}:${job}`, { hash, run, at: this.now(), left: this.resends })
  }

  /** The run id of the same finished request when this is an allowed resend, else undefined. */
  take(userId: number, job: string, hash: string): string | undefined {
    const e = job ? this.m.get(`${userId}:${job}`) : undefined
    if (!e || e.hash !== hash || this.now() - e.at > this.keepMs || e.left <= 0) return undefined
    e.left--
    return e.run
  }
}
