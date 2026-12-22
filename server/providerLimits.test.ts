// Calls per day and account-wide limits for AI models: admin checks, the shared account, and the count loaded at start.
// Runs on a throwaway database file and a made-up secret, never the real ones.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-limits-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
process.env.QL_SECRET = 'made-up-test-secret'

let db: typeof import('./db.ts')['db']
let admin: typeof import('./routes/admin.ts')
let ai: typeof import('./routes/ai.ts')
let encrypt: typeof import('./auth.ts')['encrypt']

beforeAll(async () => {
  db = (await import('./db.ts')).db
  encrypt = (await import('./auth.ts')).encrypt
  admin = await import('./routes/admin.ts')
  ai = await import('./routes/ai.ts')
})
afterAll(() => {
  db.close()
  for (const f of [file, `${file}-wal`, `${file}-shm`]) try { rmSync(f) } catch { /* already gone */ }
})

const add = (name: string, key: string, o: { rpm?: number; rpd?: number; scope?: string; maxParallel?: number } = {}) =>
  Number(db.prepare("INSERT INTO providers(name, kind, base_url, api_key_enc, model, created_at, max_parallel, rpm, rpd, limit_scope) VALUES(?, 'custom', 'https://example.test/v1', ?, ?, ?, ?, ?, ?, ?)")
    .run(name, encrypt(key), name, Date.now(), o.maxParallel ?? 4, o.rpm ?? 0, o.rpd ?? 0, o.scope ?? 'model').lastInsertRowid)

describe('admin limits check', () => {
  const d = { max_parallel: 4, rpm: 0, rpd: 0, limit_scope: 'model' }
  it('takes whole calls per day from 0 to 1000000 and only model or account', () => {
    expect(admin.gateLimits({ rpd: 50, limitScope: 'account' }, d)).toEqual({ maxParallel: 4, rpm: 0, rpd: 50, limitScope: 'account' })
    expect(admin.gateLimits({ rpd: '1000000' }, d)?.rpd).toBe(1_000_000)
    expect(admin.gateLimits({}, { ...d, rpd: 7, limit_scope: 'account' })).toMatchObject({ rpd: 7, limitScope: 'account' })
    expect(admin.gateLimits({ rpd: 1_000_001 }, d)).toBeNull()
    expect(admin.gateLimits({ rpd: -1 }, d)).toBeNull()
    expect(admin.gateLimits({ rpd: 2.5 }, d)).toBeNull()
    expect(admin.gateLimits({ limitScope: 'everything' }, d)).toBeNull()
    expect(admin.gateLimits({ limitScope: '' }, d)).toBeNull()
  })
})

describe('account limits and calls per day', () => {
  it('loads the calls of the last 24 hours, shares one account between models of one key, and skips a used-up day', () => {
    const a = add('free-a', 'made-up-key-1', { scope: 'account', rpm: 20, rpd: 50 })
    const b = add('free-b', 'made-up-key-1', { scope: 'account', rpm: 30, rpd: 0, maxParallel: 2 })
    const other = add('free-c', 'made-up-key-2', { scope: 'account', rpm: 5 })
    const solo = add('solo', 'made-up-key-1', { rpd: 3 })
    const ins = db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, created_at) VALUES(NULL, ?, ?, ?, ?)')
    const now = Date.now()
    for (let i = 0; i < 30; i++) ins.run(a, 'generate', i % 2, now - 3_600_000)
    for (let i = 0; i < 20; i++) ins.run(b, 'generate', 1, now - 60_000)
    ins.run(b, 'generate', 3, now) // refused or stopped: not a call
    ins.run(solo, 'generate', 1, now - 25 * 3_600_000) // older than a day
    for (let i = 0; i < 3; i++) ins.run(solo, 'generate', 0, now - 1000)

    const live = new Map(ai.aiLive().map((l) => [l.id, l]))
    expect(live.get(a)).toMatchObject({ last24h: 30, skipped: 'account_day_limit' })
    expect(live.get(a)!.account).toMatchObject({ models: 2, last24h: 50, dayFull: true, limits: { maxParallel: 2, rpm: 20, rpd: 50 } })
    expect(live.get(b)!.account?.models).toBe(2)
    // another key is its own account; the same key with model limits shares nothing
    expect(live.get(other)!.account).toMatchObject({ models: 1, limits: { rpm: 5 } })
    expect(live.get(solo)).toMatchObject({ account: null, last24h: 3, skipped: 'day_limit' })
    expect(live.get(solo)!.freesInSec).toBeGreaterThan(0)
  })
})
