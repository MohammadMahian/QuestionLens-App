// Calls per day, and limits shared by every model of one account (one key on one address).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ModelGate, AccountGroup, DayCount, GateBusy, groupLimits, DAY_MS } from './gate.ts'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000_000) })
afterEach(() => { vi.useRealTimers() })
const clock = () => Date.now()
const flush = () => vi.advanceTimersByTimeAsync(0)

/** Two models of one key: the account's limits are shared, each model may have its own too. */
function pair(account: { maxParallel?: number; rpm?: number; rpd?: number }, own = { maxParallel: 10, rpm: 0 }) {
  const acc = new AccountGroup(account, clock)
  const a = new ModelGate(own, clock), b = new ModelGate(own, clock)
  a.joinAccount(acc); b.joinAccount(acc)
  return { acc, a, b }
}

describe('DayCount', () => {
  it('counts the last 24 hours and forgets older calls', () => {
    const d = new DayCount(clock)
    d.add(); d.add()
    d.add(Date.now() - DAY_MS - 60_000, 5) // already older than a day: not counted
    expect(d.count()).toBe(2)
    vi.advanceTimersByTime(DAY_MS - 120_000)
    d.add()
    expect(d.count()).toBe(3)
    vi.advanceTimersByTime(120_000)
    expect(d.count()).toBe(1)
  })
})

describe('calls per day', () => {
  it('refuses calls once the day is used up and lets them in again as old calls leave the 24 hours', async () => {
    const g = new ModelGate({ maxParallel: 4, rpm: 0, rpd: 2 }, clock)
    ;(await g.acquire(1))()
    vi.advanceTimersByTime(3_600_000)
    ;(await g.acquire(1))()
    expect(g.dayFull()).toBe(true)
    expect(g.expectedWait()).toBe(Infinity)
    await expect(g.acquire(2)).rejects.toMatchObject({ code: 'day_limit' })
    expect(g.stats()).toMatchObject({ last24h: 2, dayFull: true })
    expect(g.stats().freesInSec).toBeGreaterThan(0)
    // the first call leaves the 24 hours: one place again
    vi.advanceTimersByTime(DAY_MS - 3_600_000 + 60_000)
    expect(g.dayFull()).toBe(false)
    ;(await g.acquire(2))()
    expect(g.dayFull()).toBe(true)
  })

  it('refuses the teachers already in line when the day runs out', async () => {
    const g = new ModelGate({ maxParallel: 1, rpm: 0, rpd: 2 }, clock)
    const a = await g.acquire(1)
    const b = g.acquire(2)
    const c = g.acquire(3)
    const check = expect(c).rejects.toBeInstanceOf(GateBusy)
    a()
    const rb = await b // the second call of the day
    await check // the third is refused, not kept waiting all day
    expect(g.queued).toBe(0)
    rb()
    expect(g.active).toBe(0)
  })

  it('counts calls loaded from the database', () => {
    const d = new DayCount(clock)
    d.add(Date.now() - 3_600_000, 50)
    const g = new ModelGate({ rpd: 50 }, clock, d)
    expect(g.dayFull()).toBe(true)
  })
})

describe('account limits', () => {
  it('takes the smallest number set on any model of the account', () => {
    expect(groupLimits([{ maxParallel: 4, rpm: 20, rpd: 0 }, { maxParallel: 2, rpm: 0, rpd: 50 }, { maxParallel: 8, rpm: 30, rpd: 1000 }]))
      .toEqual({ maxParallel: 2, rpm: 20, rpd: 50 })
    expect(groupLimits([{ maxParallel: 3, rpm: 0, rpd: 0 }])).toEqual({ maxParallel: 3, rpm: 0, rpd: 0 })
  })

  it('shares the calls per minute between two models of one key', async () => {
    const { a, b } = pair({ maxParallel: 10, rpm: 2 })
    ;(await a.acquire(1))()
    ;(await b.acquire(2))()
    let got = false
    void a.acquire(3).then((r) => { got = true; r() })
    await flush()
    expect(got).toBe(false) // a has used 1 of its own, but the account's 2 a minute are gone
    expect(b.expectedWait()).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(60_001)
    expect(got).toBe(true)
  })

  it('shares the calls per day', async () => {
    const { a, b } = pair({ rpd: 2 })
    ;(await a.acquire(1))()
    ;(await b.acquire(1))()
    expect(a.dayFull()).toBe(true)
    await expect(a.acquire(1)).rejects.toMatchObject({ code: 'day_limit' })
    await expect(b.acquire(1)).rejects.toMatchObject({ code: 'day_limit' })
  })

  it('shares calls at the same time, and a release lets in the waiter of the other model', async () => {
    const { acc, a, b } = pair({ maxParallel: 1 })
    const ra = await a.acquire(1)
    let got = false
    void b.acquire(2).then((r) => { got = true; r() })
    await flush()
    expect(got).toBe(false)
    expect(acc.stats()).toMatchObject({ running: 1, queued: 1 })
    ra()
    await flush()
    expect(got).toBe(true)
    expect(acc.stats().running).toBe(0)
  })

  it('gives back both places when a waiter gives up or the call fails', async () => {
    const { acc, a, b } = pair({ maxParallel: 1 })
    const ra = await a.acquire(1)
    const ctl = new AbortController()
    const p = b.acquire(2, ctl.signal)
    ctl.abort()
    await expect(p).rejects.toBeDefined()
    expect(acc.queued).toBe(0)
    // a call that throws still releases in its finally
    try { throw new Error('model failed') } catch { /* the caller's error */ } finally { ra() }
    expect(acc.stats().running).toBe(0)
    expect(a.active).toBe(0)
    ;(await b.acquire(2))()
    expect(acc.stats().running).toBe(0)
  })

  it('never deadlocks when many calls on both models wait for the model and the account at once', async () => {
    const { acc, a, b } = pair({ maxParallel: 2 }, { maxParallel: 1, rpm: 0 })
    const done: number[] = []
    const run = (g: ModelGate, n: number) => g.acquire(n).then(async (release) => {
      await new Promise((ok) => setTimeout(ok, 100))
      done.push(n)
      release()
    })
    const all = Promise.all([run(a, 1), run(b, 2), run(a, 3), run(b, 4), run(a, 5), run(b, 6)])
    await vi.advanceTimersByTimeAsync(1000)
    await all
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6])
    expect(acc.stats()).toMatchObject({ running: 0, queued: 0 })
  })

  it('a call already running gives its place back to the account it took, even after the model leaves it', async () => {
    const { acc, a } = pair({ maxParallel: 1 })
    const ra = await a.acquire(1)
    a.joinAccount(undefined)
    expect(acc.stats().running).toBe(1)
    ra()
    expect(acc.stats().running).toBe(0)
  })

  it('a 429 slows the whole account', () => {
    const { acc, a } = pair({ rpm: 20 })
    a.rateLimited()
    expect(acc.bucket.rpm()).toBe(10)
  })
})
