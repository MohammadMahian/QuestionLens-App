// Which model gets the next try when an AI call fails.
import { describe, it, expect } from 'vitest'
import { nextAttempt, MAX_ATTEMPTS } from './retry.ts'

const m = (id: number, model: string, resting = false) => ({ id, model, resting })

describe('nextAttempt', () => {
  it('starts with the first model, or stops when there is none', () => {
    expect(nextAttempt([m(1, 'a')], [], '')).toBe(0)
    expect(nextAttempt([], [], '')).toBeNull()
  })
  it('moves to a different model after a failure', () => {
    const list = [m(1, 'a'), m(2, 'a'), m(3, 'b')]
    // model "a" failed: the other key for "a" waits, model "b" goes first
    expect(nextAttempt(list, [0], 'server')).toBe(2)
    expect(nextAttempt(list, [0, 2], 'server')).toBe(1)
  })
  it('never makes more than MAX_ATTEMPTS calls', () => {
    const list = [m(1, 'a'), m(2, 'b'), m(3, 'c'), m(4, 'd')]
    expect(MAX_ATTEMPTS).toBe(3)
    expect(nextAttempt(list, [0, 1], 'timeout')).toBe(2)
    expect(nextAttempt(list, [0, 1, 2], 'timeout')).toBeNull()
  })
  it('stops at once when the teacher stopped the job', () => {
    expect(nextAttempt([m(1, 'a'), m(2, 'b')], [0], 'aborted')).toBeNull()
  })
  it('asks the only model again when its trouble looked short-lived', () => {
    const one = [m(1, 'a')]
    for (const code of ['timeout', 'server', 'connection', 'bad_output']) expect(nextAttempt(one, [0], code)).toBe(0)
    expect(nextAttempt(one, [0, 0], 'timeout')).toBe(0)
    expect(nextAttempt(one, [0, 0, 0], 'timeout')).toBeNull()
  })
  it('does not ask the same model again when it cannot help', () => {
    for (const code of ['auth', 'model', 'permission', 'rate_limit', 'refusal', 'max_tokens', 'bad_request']) expect(nextAttempt([m(1, 'a')], [0], code)).toBeNull()
  })
  it('prefers a rested model, then the same one again, then a resting one', () => {
    const list = [m(1, 'a'), m(2, 'b', true)]
    expect(nextAttempt(list, [0], 'timeout')).toBe(0)
    expect(nextAttempt(list, [0], 'auth')).toBe(1)
    expect(nextAttempt([m(1, 'a'), m(2, 'b', true), m(3, 'c')], [0], 'timeout')).toBe(2)
  })
})
