import { describe, it, expect } from 'vitest'
import { Slots, QueueFull } from './queue.ts'

describe('Slots', () => {
  it('runs up to max at once and lets the next waiter in, first come first served', async () => {
    const s = new Slots(2, 10)
    const a = await s.acquire(), b = await s.acquire()
    const order: string[] = []
    const c = s.acquire().then((r) => { order.push('c'); return r })
    const d = s.acquire().then((r) => { order.push('d'); return r })
    expect(s.active).toBe(2)
    expect(s.queued).toBe(2)
    a()
    const rc = await c
    expect(order).toEqual(['c'])
    b()
    const rd = await d
    expect(order).toEqual(['c', 'd'])
    rc(); rd()
    expect(s.active).toBe(0)
  })

  it('turns a request away only when the waiting line is full', async () => {
    const s = new Slots(1, 1)
    await s.acquire()
    void s.acquire()
    await expect(s.acquire()).rejects.toBeInstanceOf(QueueFull)
  })

  it('drops a waiter that gives up, and its place goes to the next one', async () => {
    const s = new Slots(1, 5)
    const first = await s.acquire()
    const quit = new AbortController()
    const gaveUp = s.acquire(quit.signal)
    const next = s.acquire()
    quit.abort(new Error('closed'))
    await expect(gaveUp).rejects.toThrow('closed')
    expect(s.queued).toBe(1)
    first()
    const r = await next
    expect(s.active).toBe(1)
    r()
  })

  it('a release called twice frees only one slot', async () => {
    const s = new Slots(1, 5)
    const r = await s.acquire()
    r(); r()
    expect(s.active).toBe(0)
  })
})
