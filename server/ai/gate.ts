// A line in front of each AI model: at most `maxParallel` calls in flight, `rpm` calls started per minute and
// `rpd` calls in 24 hours, so many teachers at once wait their turn ("in line: number 3") instead of all getting
// 429 from a free key.
// Some services limit the whole account, not each model (OpenRouter free: 20 a minute and 50 or 1000 a day across
// every free model of one key). Models of one such key share an AccountGroup: a call starts only when both its
// model and its account have room, and takes both places in one step, so no call holds one place while it waits
// for the other (no deadlock).
// Fair order: the teacher with fewer calls running on this model goes first, then first come.
// Pure apart from timers; the clock is passed in, so it can be tested with fake timers.

export interface GateLimits { maxParallel: number; rpm: number; rpd: number }
export interface WaitInfo { position: number; waitSec: number }

/**
 * The wait would be too long (`busy`, try the next model), took too long (`gate_timeout`), or the model or its
 * account has used up its calls for the day (`day_limit`).
 */
export class GateBusy extends Error {
  code: 'busy' | 'gate_timeout' | 'day_limit'
  constructor(code: 'busy' | 'gate_timeout' | 'day_limit') {
    super(code === 'busy' ? 'এই মডেলে এখন অনেক ভিড়' : code === 'gate_timeout' ? 'এই মডেলের লাইনে অনেকক্ষণ অপেক্ষা হয়েছে' : 'এই মডেলের আজকের কলের সীমা শেষ')
    this.code = code
  }
}

/** After a 429 the model gets half as many calls per minute for this long. */
export const SLOW_MS = 5 * 60_000
const MINUTE = 60_000
export const DAY_MS = 24 * 60 * MINUTE

export const cleanLimits = (l: Partial<GateLimits>): GateLimits => ({
  maxParallel: Math.min(100, Math.max(1, Math.floor(Number(l.maxParallel)) || 4)),
  rpm: Math.min(10000, Math.max(0, Math.floor(Number(l.rpm)) || 0)),
  rpd: Math.min(1_000_000, Math.max(0, Math.floor(Number(l.rpd)) || 0)),
})

/** The limits of an account shared by several models: for each, the smallest number set on any of them (0 = not set). */
export function groupLimits(list: Partial<GateLimits>[]): GateLimits {
  const all = list.map(cleanLimits)
  const least = (k: keyof GateLimits) => {
    const set = all.map((l) => l[k]).filter((n) => n > 0)
    return set.length ? Math.min(...set) : 0
  }
  return cleanLimits({ maxParallel: least('maxParallel'), rpm: least('rpm'), rpd: least('rpd') })
}

/** Calls in the last 24 hours, counted per minute so a busy day stays small in memory. */
export class DayCount {
  private per = new Map<number, number>()
  private n = 0
  private swept = Number.NaN
  private readonly now: () => number
  constructor(now: () => number = Date.now) { this.now = now }

  /** the oldest minute that no longer counts */
  private gone() { return Math.floor((this.now() - DAY_MS) / MINUTE) }

  /** One call (or `count` calls, when loading the past from the database) at time `at`. */
  add(at = this.now(), count = 1) {
    const k = Math.floor(at / MINUTE)
    if (k <= this.gone() || count <= 0) return
    this.per.set(k, (this.per.get(k) ?? 0) + count)
    this.n += count
  }

  count(): number {
    const gone = this.gone()
    if (gone !== this.swept) {
      this.swept = gone
      for (const [k, v] of this.per) if (k <= gone) { this.per.delete(k); this.n -= v }
    }
    return this.n
  }

  /** Milliseconds until the oldest call counted leaves the 24 hours (0 when nothing is counted). */
  freesIn(): number {
    if (!this.count()) return 0
    let oldest = Infinity
    for (const k of this.per.keys()) if (k < oldest) oldest = k
    return Math.max(0, oldest * MINUTE + DAY_MS - this.now())
  }
}

/** One set of limits and what is using them: a model, or a whole account shared by several models. */
class Bucket {
  limits: GateLimits
  running = 0
  private starts: number[] = []
  private slowRpm = 0
  private slowUntil = 0
  private readonly now: () => number
  readonly dayUsed: () => number
  constructor(limits: GateLimits, now: () => number, dayUsed: () => number) { this.limits = limits; this.now = now; this.dayUsed = dayUsed }

  /** Calls per minute in force now (0 = no limit): the admin's number, or less for a while after a 429. */
  rpm(): number {
    return this.slowUntil > this.now() ? this.slowRpm : this.limits.rpm
  }

  /** Half as many calls per minute (at least 1) for SLOW_MS. */
  slowDown() {
    const cur = this.rpm() || Math.max(2, this.recent())
    this.slowRpm = Math.max(1, Math.floor(cur / 2))
    this.slowUntil = this.now() + SLOW_MS
  }

  /** Calls started in the last minute. */
  recent(): number {
    const since = this.now() - MINUTE
    while (this.starts.length && this.starts[0] <= since) this.starts.shift()
    return this.starts.length
  }

  dayFull(): boolean {
    return this.limits.rpd > 0 && this.dayUsed() >= this.limits.rpd
  }

  free(): boolean {
    const r = this.rpm()
    return this.running < this.limits.maxParallel && (!r || this.recent() < r) && !this.dayFull()
  }

  start() {
    this.running++
    this.recent()
    this.starts.push(this.now())
  }

  /** Milliseconds until the per-minute limit lets one more in, when that limit is used up (else 0). */
  minuteLeft(): number {
    const r = this.rpm()
    if (!r || this.recent() < r) return 0
    return Math.max(0, this.starts[0] + MINUTE - this.now())
  }

  /** The per-minute limit is all that holds a waiter back: it frees by itself when the oldest call leaves the minute. */
  heldByMinute(): boolean {
    return this.running < this.limits.maxParallel && this.minuteLeft() > 0
  }

  /** Calls per second this lets through, when a call takes `avgMs`. */
  rate(avgMs: number): number {
    let rate = this.limits.maxParallel / (avgMs / 1000)
    const r = this.rpm()
    if (r) rate = Math.min(rate, r / 60)
    return rate
  }
}

interface Waiter {
  userId: number; seq: number; report?: (w: WaitInfo) => void; last?: string
  go: (account: AccountGroup | undefined) => void
  fail: (e: Error) => void
}

export interface AcquireOptions {
  /** reject at once with GateBusy('busy') when the estimated wait is longer than this */
  maxWaitSec?: number
  /** give up waiting after this long with GateBusy('gate_timeout') */
  capMs?: number
  /** told the place in line and the estimated wait whenever they change */
  onWait?: (w: WaitInfo) => void
}

export interface LineStats { running: number; queued: number; lastMinute: number; last24h: number; limits: GateLimits; dayFull: boolean; freesInSec: number }

// one counter for every line, so waiters on different models of one account keep first-come order
let seqAll = 0

/** The limits shared by every model of one key on one address: one per-minute count, one daily count, one calls-at-once. */
export class AccountGroup {
  readonly bucket: Bucket
  readonly members = new Set<ModelGate>()
  constructor(limits: Partial<GateLimits>, now: () => number = Date.now) {
    this.bucket = new Bucket(cleanLimits(limits), now, () => {
      let n = 0
      for (const g of this.members) n += g.day.count()
      return n
    })
  }

  setLimits(l: Partial<GateLimits>) {
    const c = cleanLimits(l), o = this.bucket.limits
    if (c.maxParallel === o.maxParallel && c.rpm === o.rpm && c.rpd === o.rpd) return
    this.bucket.limits = c
    this.pump()
  }

  get queued() {
    let n = 0
    for (const g of this.members) n += g.queued
    return n
  }

  stats(): LineStats {
    let freesIn = 0
    if (this.bucket.dayFull()) for (const g of this.members) { const f = g.day.freesIn(); if (f && (!freesIn || f < freesIn)) freesIn = f }
    return { running: this.bucket.running, queued: this.queued, lastMinute: this.bucket.recent(), last24h: this.bucket.dayUsed(), limits: this.bucket.limits, dayFull: this.bucket.dayFull(), freesInSec: Math.ceil(freesIn / 1000) }
  }

  /** Lets in waiters of every model of the account while the account has room: fewer running first, then first come. */
  pump() {
    while (this.bucket.free()) {
      let best: { g: ModelGate; w: Waiter; n: number } | undefined
      for (const g of this.members) {
        const w = g.head()
        if (!w) continue
        const n = g.runningFor(w.userId)
        if (!best || n < best.n || (n === best.n && w.seq < best.w.seq)) best = { g, w, n }
      }
      if (!best) break
      best.g.admit(best.w)
    }
    for (const g of [...this.members]) g.settle()
  }
}

export class ModelGate {
  private own: Bucket
  /** calls started on this model in the last 24 hours */
  readonly day: DayCount
  private group: AccountGroup | undefined
  private byUser = new Map<number, number>()
  private waiting: Waiter[] = []
  /** how long a call usually takes (moving average), for the wait estimate */
  private avgMs = 20_000
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly now: () => number

  constructor(limits: Partial<GateLimits>, now: () => number = Date.now, day: DayCount = new DayCount(now)) {
    this.now = now
    this.day = day
    this.own = new Bucket(cleanLimits(limits), now, () => this.day.count())
  }

  get active() { return this.own.running }
  get queued() { return this.waiting.length }
  get account() { return this.group }

  setLimits(l: Partial<GateLimits>) {
    const c = cleanLimits(l), o = this.own.limits
    if (c.maxParallel === o.maxParallel && c.rpm === o.rpm && c.rpd === o.rpd) return
    this.own.limits = c
    this.pump()
  }

  /** Shares the account's limits from now on (undefined: only this model's own limits). Calls already running keep the account they took. */
  joinAccount(g: AccountGroup | undefined) {
    if (g === this.group) return
    const old = this.group
    old?.members.delete(this)
    this.group = g
    g?.members.add(this)
    old?.pump()
    this.pump()
  }

  /** Calls per minute in force now on this model (0 = no limit). */
  rpm(): number { return this.own.rpm() }

  /** The model answered 429: half as many calls per minute for a while, on the account when the limit is the account's. */
  rateLimited() { (this.group?.bucket ?? this.own).slowDown() }

  /** This model's, or its account's, calls for the day are used up: calls are refused until old ones leave the 24 hours. */
  dayFull(): boolean { return this.own.dayFull() || !!this.group?.bucket.dayFull() }

  /** About how many seconds the waiter at `index` (0 = next in line) waits. */
  estimate(index: number): number {
    let rate = this.own.rate(this.avgMs)
    if (this.group) rate = Math.min(rate, this.group.bucket.rate(this.avgMs))
    return Math.max(1, Math.ceil((index + 1) / rate))
  }

  /**
   * Resolves with a release function once this teacher's call may start. Rejects with GateBusy when the wait
   * would be too long or took too long or the day's calls are used up, or with the signal's reason when the caller gives up.
   */
  acquire(userId: number, signal?: AbortSignal, opts: AcquireOptions = {}): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('aborted'))
    if (this.dayFull()) return Promise.reject(new GateBusy('day_limit'))
    if (!this.waiting.length && this.free()) return Promise.resolve(this.releaser(userId, this.start(userId)))
    const w: Waiter = { userId, seq: ++seqAll, go: () => {}, fail: () => {}, report: opts.onWait }
    const place = this.ordered([...this.waiting, w]).indexOf(w)
    if (opts.maxWaitSec !== undefined && this.estimate(place + (this.group ? this.group.queued - this.waiting.length : 0)) > opts.maxWaitSec)
      return Promise.reject(new GateBusy('busy'))
    return new Promise((ok, fail) => {
      const leave = () => {
        clearTimeout(cap)
        signal?.removeEventListener('abort', onAbort)
        const i = this.waiting.indexOf(w)
        if (i >= 0) this.waiting.splice(i, 1)
      }
      const onAbort = () => { leave(); fail(signal!.reason ?? new Error('aborted')); this.report() }
      const cap = opts.capMs ? setTimeout(() => { leave(); fail(new GateBusy('gate_timeout')); this.report() }, opts.capMs) : undefined
      w.go = (account) => { leave(); ok(this.releaser(userId, account)) }
      w.fail = (e) => { leave(); fail(e) }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.waiting.push(w)
      this.pump()
    })
  }

  /** About how many seconds a call that asks now would wait (0 = it starts at once, Infinity = the day's calls are used up). Used to pick the model with the shortest line. */
  expectedWait(): number {
    if (this.dayFull()) return Infinity
    if (!this.waiting.length && this.free()) return 0
    // a per-minute limit is used up: the next place opens when the oldest start is a minute old
    const minute = Math.ceil(Math.max(this.own.minuteLeft(), this.group?.bucket.minuteLeft() ?? 0) / 1000)
    const queued = this.group ? this.group.queued : this.waiting.length
    return Math.max(minute, queued ? this.estimate(queued) : 1)
  }

  /** What the admin sees: calls now, in line, in the last minute and 24 hours, and whether the day's calls are used up. */
  stats(): LineStats {
    return { running: this.own.running, queued: this.waiting.length, lastMinute: this.own.recent(), last24h: this.day.count(), limits: this.own.limits, dayFull: this.own.dayFull(), freesInSec: this.own.dayFull() ? Math.ceil(this.day.freesIn() / 1000) : 0 }
  }

  // ---- used by AccountGroup ----

  /** The next waiter this model's own limits would let in now, if any. */
  head(): Waiter | undefined {
    return this.waiting.length && this.own.free() ? this.ordered()[0] : undefined
  }

  runningFor(userId: number) { return this.byUser.get(userId) ?? 0 }

  admit(w: Waiter) {
    this.waiting.splice(this.waiting.indexOf(w), 1)
    w.go(this.start(w.userId))
  }

  /** After letting waiters in: refuse them all when the day is used up, else wake up when a minute limit frees, and tell each its place. */
  settle() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.waiting.length) return
    if (this.dayFull()) {
      for (const w of [...this.waiting]) w.fail(new GateBusy('day_limit'))
      return
    }
    const buckets = this.group ? [this.own, this.group.bucket] : [this.own]
    const waits = buckets.filter((b) => b.heldByMinute()).map((b) => b.minuteLeft())
    if (waits.length) {
      this.timer = setTimeout(() => this.pump(), Math.max(10, Math.max(...waits) + 1))
      this.timer.unref?.()
    }
    this.report()
  }

  // ----

  private free(): boolean {
    return this.own.free() && (!this.group || this.group.bucket.free())
  }

  /** Fewer calls running for that teacher first, then first come. */
  private ordered(list = this.waiting): Waiter[] {
    const n = (w: Waiter) => this.byUser.get(w.userId) ?? 0
    return [...list].sort((a, b) => n(a) - n(b) || a.seq - b.seq)
  }

  /** Takes a place on the model and on its account in one step; returns the account taken, so the release gives back the same one. */
  private start(userId: number): AccountGroup | undefined {
    this.own.start()
    this.group?.bucket.start()
    this.day.add()
    this.byUser.set(userId, (this.byUser.get(userId) ?? 0) + 1)
    return this.group
  }

  private releaser(userId: number, account: AccountGroup | undefined) {
    const t0 = this.now()
    let done = false
    return () => {
      if (done) return
      done = true
      this.own.running--
      if (account) account.bucket.running--
      const left = (this.byUser.get(userId) ?? 1) - 1
      if (left > 0) this.byUser.set(userId, left); else this.byUser.delete(userId)
      this.avgMs = Math.max(1000, this.avgMs * 0.8 + (this.now() - t0) * 0.2)
      this.pump()
      if (account && account !== this.group) account.pump()
    }
  }

  private pump() {
    if (this.group) return this.group.pump()
    while (this.waiting.length && this.free()) this.admit(this.ordered()[0])
    this.settle()
  }

  /** Tells every waiter its place and wait, when they changed. */
  private report() {
    const ahead = this.group ? this.group.queued - this.waiting.length : 0
    this.ordered().forEach((w, i) => {
      const info = { position: ahead + i + 1, waitSec: this.estimate(ahead + i) }
      const key = `${info.position}:${info.waitSec}`
      if (key === w.last) return
      w.last = key
      w.report?.(info)
    })
  }
}

const gates = new Map<number, ModelGate>()
const days = new Map<number, DayCount>()
const groups = new Map<string, AccountGroup>()

/** Calls to one model in the last 24 hours (kept even before its line is first used, so the count from the database fits in). */
export function dayCount(providerId: number): DayCount {
  let d = days.get(providerId)
  if (!d) days.set(providerId, d = new DayCount())
  return d
}

/**
 * The line for one model; its limits follow the admin's settings. With `account`, the model also shares the
 * account's limits with every other model of the same key. `account.key` is a hash, never the key itself.
 */
export function gateFor(providerId: number, limits: Partial<GateLimits>, account?: { key: string; limits: Partial<GateLimits> }): ModelGate {
  let g = gates.get(providerId)
  if (!g) gates.set(providerId, g = new ModelGate(limits, Date.now, dayCount(providerId)))
  else g.setLimits(limits)
  let a: AccountGroup | undefined
  if (account) {
    a = groups.get(account.key)
    if (!a) groups.set(account.key, a = new AccountGroup(account.limits))
    else a.setLimits(account.limits)
  }
  g.joinAccount(a)
  // an account no model uses any more, with nothing running, is forgotten
  for (const [k, x] of groups) if (!x.members.size && !x.bucket.running) groups.delete(k)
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
