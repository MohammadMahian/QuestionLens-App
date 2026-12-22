// Login under load: the password check that runs off the main thread must agree with the old one,
// and the database must wait (not fail) when another process holds it for a moment.
// Runs on a throwaway database file, never the real one.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-auth-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

let auth: typeof import('./auth.ts')
let db: typeof import('./db.ts')['db']
beforeAll(async () => {
  db = (await import('./db.ts')).db
  auth = await import('./auth.ts')
})
afterAll(() => { db.close(); for (const f of [file, file + '-wal', file + '-shm']) rmSync(f, { force: true }) })

describe('verifyPasswordAsync', () => {
  it('accepts the right password and refuses a wrong one, like verifyPassword', async () => {
    const stored = auth.hashPassword('correct horse')
    expect(await auth.verifyPasswordAsync('correct horse', stored)).toBe(true)
    expect(await auth.verifyPasswordAsync('wrong horse', stored)).toBe(false)
    expect(auth.verifyPassword('correct horse', stored)).toBe(true)
  })
  it('refuses a broken stored hash without throwing', async () => {
    expect(await auth.verifyPasswordAsync('x', 'not-a-hash')).toBe(false)
    await expect(auth.verifyDummyAsync('anything')).resolves.toBeUndefined()
  })
  it('does not block the main thread while hashing', async () => {
    const stored = auth.hashPassword('pw')
    let ticks = 0
    const timer = setInterval(() => { ticks++ }, 1)
    await Promise.all(Array.from({ length: 8 }, () => auth.verifyPasswordAsync('pw', stored)))
    clearInterval(timer)
    // eight checks take a few hundred ms of CPU; the timer keeps running meanwhile
    expect(ticks).toBeGreaterThan(5)
  })
})

describe('database', () => {
  it('waits for a busy file instead of failing at once', () => {
    expect((db.prepare('PRAGMA busy_timeout').get() as { timeout: number }).timeout).toBe(5000)
    expect(String((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode)).toBe('wal')
  })
})
