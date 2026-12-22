// A small first-come-first-served queue for heavy work (PDF printing): at most `max` jobs run at once,
// the rest wait their turn instead of being turned away. Pure, so it can be tested without a server.

export class QueueFull extends Error { constructor() { super('queue_full') } }

export class Slots {
  private running = 0
  private waiting: { go: () => void }[] = []
  readonly max: number
  readonly maxWaiting: number
  constructor(max: number, maxWaiting: number) { this.max = max; this.maxWaiting = maxWaiting }

  get active() { return this.running }
  get queued() { return this.waiting.length }

  /**
   * Resolves with a release function once a slot is free. Rejects with QueueFull when too many already wait,
   * or with the signal's reason when the caller gives up (timeout, closed connection) while waiting.
   */
  acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('aborted'))
    if (this.running < this.max) { this.running++; return Promise.resolve(this.releaser()) }
    if (this.waiting.length >= this.maxWaiting) return Promise.reject(new QueueFull())
    return new Promise((ok, fail) => {
      const entry = { go: () => { signal?.removeEventListener('abort', onAbort); this.running++; ok(this.releaser()) } }
      const onAbort = () => {
        const i = this.waiting.indexOf(entry)
        if (i >= 0) this.waiting.splice(i, 1)
        fail(signal!.reason ?? new Error('aborted'))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.waiting.push(entry)
    })
  }

  private releaser() {
    let done = false
    return () => {
      if (done) return
      done = true
      this.running--
      this.waiting.shift()?.go()
    }
  }
}
