// The AI run route with the per-day limits, over HTTP with a fake model (nothing leaves this computer):
// two models on one key share the account's day; when it is used up the teacher gets day_limit, nothing is
// charged, and the admin's live view says why. Throwaway database, made-up key.
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'

const file = join(tmpdir(), `ql-airun-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
process.env.QL_SECRET = 'made-up-airun-secret'

const calls: string[] = []
vi.mock('./ai/providers.ts', async (orig) => {
  const real = await orig<typeof import('./ai/providers.ts')>()
  return { ...real, callAi: vi.fn(async (p: { model: string }) => {
    calls.push(p.model)
    return { json: { questions: [{ stem: `Made-up question ${calls.length}`, type: 'mcq', items: [] }] }, tokensIn: 1, tokensOut: 1 }
  }) }
})

let base = ''
let db: typeof import('./db.ts')['db']
let plan: typeof import('./plan.ts')
let aiLive: typeof import('./routes/ai.ts')['aiLive']
let uid = 0, a = 0, b = 0
beforeAll(async () => {
  ;({ db } = await import('./db.ts'))
  plan = await import('./plan.ts')
  const { encrypt } = await import('./auth.ts')
  const r = await import('./routes/ai.ts')
  aiLive = r.aiLive
  const express = (await import('express')).default
  uid = Number(db.prepare("INSERT INTO users(username, name, password_hash, role, plan_kind, created_at) VALUES('t1', 'T', 'x', 'teacher', 'unlimited', ?)").run(Date.now()).lastInsertRowid)
  const add = (model: string, isDefault: number) => Number(db.prepare(`INSERT INTO providers(name, kind, base_url, api_key_enc, model, is_default, created_at, rpd, limit_scope)
    VALUES(?, 'custom', 'https://ai.example.test/v1', ?, ?, ?, ?, 2, 'account')`).run(model, encrypt('made-up-shared-key'), model, isDefault, Date.now()).lastInsertRowid)
  a = add('model-a', 1); b = add('model-b', 0)
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => { req.user = { id: uid, role: 'teacher', username: 't1', name: 'T', plan: 'unlimited', email: '' } as never; next() })
  app.use('/api/ai', r.ai)
  const server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return () => { server.close(); try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

const run = async (job: string) => {
  const r = await fetch(`${base}/api/ai/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task: 'generate', request: { className: '', subject: 'Bangla', chapter: '', type: 'mcq', counts: { easy: 1, medium: 0, hard: 0 }, notes: '' }, job }) })
  const text = await r.text()
  const last = text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>).pop() ?? {}
  return { status: r.status, last }
}

describe('AI run with a daily limit shared by one key', () => {
  it('runs until the account day is used up, then refuses with day_limit and charges nothing', async () => {
    expect((await run('j1')).last.t).toBe('done')
    expect((await run('j2')).last.t).toBe('done')
    expect(calls).toHaveLength(2)
    const used = plan.usedToday(uid).ai
    // the account allows 2 calls a day across both models: the third run is refused before any model is called
    const third = await run('j3')
    expect(third.status).toBe(503)
    expect(third.last.error).toBe('day_limit')
    expect(calls).toHaveLength(2)
    expect(plan.usedToday(uid).ai).toBe(used)
    expect((db.prepare("SELECT COUNT(*) n FROM ai_usage WHERE ok = 3 AND error LIKE 'day_limit:%'").get() as { n: number }).n).toBe(1)
  })
  it('the admin live view shows both models skipped for the account day, with the shared count', () => {
    const live = aiLive()
    const la = live.find((x) => x.id === a)!, lb = live.find((x) => x.id === b)!
    expect(la.account?.models).toBe(2)
    expect(la.account?.last24h).toBe(2)
    for (const l of [la, lb]) expect(['day_limit', 'account_day_limit']).toContain(l.skipped)
    expect(lb.skipped).toBe('account_day_limit')
    expect(la.freesInSec).toBeGreaterThan(0)
  })
  it('a disabled model shows as off', () => {
    db.prepare('UPDATE providers SET enabled = 0 WHERE id = ?').run(b)
    expect(aiLive().find((x) => x.id === b)!.skipped).toBe('off')
  })
})
