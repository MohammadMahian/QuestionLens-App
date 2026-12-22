// The line in front of each AI model.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ModelGate, GateBusy, cleanLimits, SLOW_MS, TeacherRuns, DoneJobs } from './gate.ts'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => { vi.useRealTimers() })
const clock = () => Date.now()
const flush = () => vi.advanceTimersByTimeAsync(0)

describe('ModelGate', () => {
  it('runs up to maxParallel at once; the rest wait and are told their place', async () => {
    const g = new ModelGate({ maxParallel: 2, rpm: 0 }, clock)
    const a = await g.acquire(1), b = await g.acquire(2)
    const seen: number[] = []
    const c = g.acquire(3, undefined, { onWait: (w) => seen.push(w.position) })
    expect(g.active).toBe(2)
    expect(g.queued).toBe(1)
    expect(seen).toEqual([1])
    a()
    const rc = await c
    expect(g.active).toBe(2)
    b(); rc()
    expect(g.active).toBe(0)
  })

  it('lets the teacher with fewer calls running go first, then first come', async () => {
    const g = new ModelGate({ maxParallel: 3, rpm: 0 }, clock)
    await g.acquire(1); await g.acquire(1)
    const b = await g.acquire(2)
    const order: string[] = []
    void g.acquire(1).then(() => order.push('1-third'))
    void g.acquire(3).then(() => order.push('3-first'))
    // teacher 3 has nothing running, so goes ahead of teacher 1's third call
    b()
    await flush()
    expect(order).toEqual(['3-first'])
  })

  it('keeps to the calls per minute and lets the next one in when the minute passes', async () => {
    const g = new ModelGate({ maxParallel: 10, rpm: 2 }, clock)
    ;(await g.acquire(1))(); (await g.acquire(2))()
    let got = false
    void g.acquire(3).then(() => { got = true })
    await flush()
    expect(got).toBe(false)
    await vi.advanceTimersByTimeAsync(60_001)
    expect(got).toBe(true)
  })

  it('says "busy" at once when the estimated wait is too long', async () => {
    const g = new ModelGate({ maxParallel: 10, rpm: 6 }, clock)
    for (let i = 0; i < 6; i++) await g.acquire(1)
    // 6 a minute = one each 10 s: the 1st, 2nd and 3rd in line wait ~10, ~20, ~30 s, the 4th ~40 s
    void g.acquire(2, undefined, { maxWaitSec: 30 }).catch(() => {})
    void g.acquire(3, undefined, { maxWaitSec: 30 }).catch(() => {})
    void g.acquire(4, undefined, { maxWaitSec: 30 }).catch(() => {})
    await expect(g.acquire(5, undefined, { maxWaitSec: 30 })).rejects.toMatchObject({ code: 'busy' })
    expect(g.queued).toBe(3)
  })

  it('gives up after the hard cap', async () => {
    const g = new ModelGate({ maxParallel: 1, rpm: 0 }, clock)
    await g.acquire(1)
    const p = g.acquire(2, undefined, { capMs: 120_000 })
    const check = expect(p).rejects.toBeInstanceOf(GateBusy)
    await vi.advanceTimersByTimeAsync(120_000)
    await check
    expect(g.queued).toBe(0)
  })

  it('drops a waiter that gives up, and the others move up', async () => {
    const g = new ModelGate({ maxParallel: 1, rpm: 0 }, clock)
    const a = await g.acquire(1)
    const ctl = new AbortController()
    const p = g.acquire(2, ctl.signal)
    const places: number[] = []
    const q = g.acquire(3, undefined, { onWait: (w) => places.push(w.position) })
    ctl.abort()
    await expect(p).rejects.toBeDefined()
    expect(g.queued).toBe(1)
    expect(places).toEqual([2, 1])
    a()
    ;(await q)()
    expect(g.active).toBe(0)
  })

  it('halves the calls per minute for 5 minutes after a 429', () => {
    const g = new ModelGate({ maxParallel: 4, rpm: 10 }, clock)
    g.rateLimited()
    expect(g.rpm()).toBe(5)
    g.rateLimited(); g.rateLimited(); g.rateLimited()
    expect(g.rpm()).toBe(1)
    vi.advanceTimersByTime(SLOW_MS + 1)
    expect(g.rpm()).toBe(10)
  })

  it('a release counts only once', async () => {
    const g = new ModelGate({ maxParallel: 1, rpm: 0 }, clock)
    const a = await g.acquire(1)
    a(); a()
    expect(g.active).toBe(0)
  })

  it('keeps the admin numbers in range', () => {
    expect(cleanLimits({ maxParallel: 0, rpm: -5, rpd: -1 })).toEqual({ maxParallel: 4, rpm: 0, rpd: 0 })
    expect(cleanLimits({ maxParallel: 500, rpm: 99999, rpd: 5_000_000 })).toEqual({ maxParallel: 100, rpm: 10000, rpd: 1_000_000 })
  })
})

describe('TeacherRuns', () => {
  it('counts all calls of one job as one run', () => {
    const r = new TeacherRuns(3, 10)
    // a full paper: 4 parts, each also started on a second model
    const paper = Array.from({ length: 8 }, () => r.start(1, 'paper'))
    expect(paper.every(Boolean)).toBe(true)
    expect(r.start(1, 'b')).not.toBeNull()
    expect(r.start(1, 'b')).not.toBeNull()
    expect(r.start(1, 'c')).toBeNull() // 10 calls already
    paper[0]!(); paper[1]!()
    expect(r.start(1, 'c')).not.toBeNull()
    expect(r.start(1, 'd')).toBeNull() // 3 runs already
    expect(r.start(2, 'x')).not.toBeNull() // another teacher is not affected
  })
  it('a call without a job is a run of its own, and ending frees it once', () => {
    const r = new TeacherRuns(3, 10)
    const ends = [r.start(1, ''), r.start(1, ''), r.start(1, '')]
    expect(r.start(1, '')).toBeNull()
    ends[0]!(); ends[0]!()
    expect(r.start(1, '')).not.toBeNull()
    expect(r.start(1, '')).toBeNull()
  })
})

describe('DoneJobs', () => {
  it('treats the same request sent again soon after as the same use', () => {
    const d = new DoneJobs(clock, 10 * 60_000, 2)
    d.remember(1, 'job1', 'h', 'run1')
    expect(d.take(1, 'job1', 'other')).toBeUndefined() // a different request is new
    expect(d.take(2, 'job1', 'h')).toBeUndefined() // another teacher
    expect(d.take(1, 'job1', 'h')).toBe('run1')
    expect(d.take(1, 'job1', 'h')).toBe('run1')
    expect(d.take(1, 'job1', 'h')).toBeUndefined() // only 2 resends
  })
  it('forgets after a while and ignores calls without a job', () => {
    const d = new DoneJobs(clock, 10 * 60_000, 2)
    d.remember(1, '', 'h', 'r')
    expect(d.take(1, '', 'h')).toBeUndefined()
    d.remember(1, 'j', 'h', 'r')
    vi.advanceTimersByTime(10 * 60_000 + 1)
    expect(d.take(1, 'j', 'h')).toBeUndefined()
  })
})

describe('ModelGate.expectedWait', () => {
  it('is 0 with a free place, and counts the per-minute limit when it is used up', async () => {
    const g = new ModelGate({ maxParallel: 4, rpm: 2 }, clock)
    expect(g.expectedWait()).toBe(0)
    ;(await g.acquire(1))()
    ;(await g.acquire(2))()
    // two calls started this minute: the next place opens a minute after the first
    expect(g.expectedWait()).toBe(60)
    vi.advanceTimersByTime(45_000)
    expect(g.expectedWait()).toBe(15)
  })
})
