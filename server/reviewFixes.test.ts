// Fixes from the adversarial review of the go-live work: where the server listens behind a proxy, keys pasted
// inside audit values, and a refused settings form that must change nothing. Throwaway database, made-up values.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import type { Server } from 'node:http'

const file = join(tmpdir(), `ql-review-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
process.env.QL_SECRET = 'made-up-review-secret'

let db: typeof import('./db.ts')['db']
let getSetting: typeof import('./db.ts')['getSetting']
let setSetting: typeof import('./db.ts')['setSetting']
let guard: typeof import('./httpguard.ts')
let auditMod: typeof import('./audit.ts')
let server: Server
let base = ''
let cookie = ''

beforeAll(async () => {
  ;({ db, getSetting, setSetting } = await import('./db.ts'))
  guard = await import('./httpguard.ts')
  auditMod = await import('./audit.ts')
  const auth = await import('./auth.ts')
  const { admin } = await import('./routes/admin.ts')
  const express = (await import('express')).default
  const app = express()
  app.use(express.json())
  app.use('/api', auth.loadUser)
  app.use('/api/admin', admin)
  const id = Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at) VALUES('rev-admin', 'A', 'x', 'admin', ?)").run(Date.now()).lastInsertRowid)
  auth.createSession({ cookie: (_n: string, v: string) => { cookie = `ql_session=${v}` } } as never, id, false)
  await new Promise<void>((ok) => { server = app.listen(0, '127.0.0.1', () => ok()) })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterAll(async () => {
  await new Promise((ok) => server.close(ok))
  db.close()
  for (const f of [file, `${file}-wal`, `${file}-shm`]) try { rmSync(f) } catch { /* already gone */ }
})

describe('listen address', () => {
  it('listens on 127.0.0.1 only in production behind a trusted proxy, unless QL_HOST says otherwise', () => {
    expect(guard.listenHost({ NODE_ENV: 'production' }, 2)).toBe('127.0.0.1')
    expect(guard.listenHost({ NODE_ENV: 'production' }, 'loopback')).toBe('127.0.0.1')
    expect(guard.listenHost({ NODE_ENV: 'production', QL_HOST: '10.0.0.5' }, 2)).toBe('10.0.0.5')
    // no proxy trusted: nobody can pick their address anyway, so the old behaviour stays
    expect(guard.listenHost({ NODE_ENV: 'production' }, false)).toBeUndefined()
    expect(guard.listenHost({}, 1)).toBeUndefined()
  })
})

describe('audit detail', () => {
  it('blanks keys typed inside values, not only fields named like a key', () => {
    const d = auditMod.cleanDetail({
      baseUrl: 'https://ai.example.test/v1?key=AIzaMadeUpKeyValue123456&x=1',
      changed: { baseUrl: { from: 'https://user:made-up-pass@ai.example.test/v1', to: 'https://ai.example.test/v1?api_key=made-up-123' } },
      note: 'Authorization: Bearer madeupbearertoken123',
      name: 'sk-madeupkeyvalue987',
    })
    const s = JSON.stringify(d)
    for (const bad of ['AIzaMadeUpKeyValue123456', 'made-up-pass', 'made-up-123', 'madeupbearertoken123', 'sk-madeupkeyvalue987']) expect(s).not.toContain(bad)
    expect(s).toContain('https://ai.example.test/v1')
    expect(s).toContain('&x=1')
  })
})

describe('admin settings form', () => {
  const put = (body: unknown) => fetch(`${base}/api/admin/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) })
  it('saves nothing, the 2FA rule included, when any number in the form is refused', async () => {
    setSetting('require_admin_2fa', '0') // this admin has no 2FA, so with the rule off no code is asked
    expect((await put({ requireAdmin2fa: true, credit_rate: 'abc' })).status).toBe(400)
    expect(getSetting('require_admin_2fa')).toBe('0')
    expect((await put({ requireAdmin2fa: true, ai_daily_call_cap: -1 })).status).toBe(400)
    expect(getSetting('require_admin_2fa')).toBe('0')
    expect((await put({ requireAdmin2fa: true, ai_daily_call_cap: 50, site_url: 'javascript:alert(1)' })).status).toBe(400)
    expect(getSetting('require_admin_2fa')).toBe('0')
    expect(getSetting('ai_daily_call_cap') ?? '0').toBe('0')
    expect((await put({ requireAdmin2fa: true, ai_daily_call_cap: 50 })).status).toBe(200)
    expect(getSetting('require_admin_2fa')).toBe('1')
    expect(getSetting('ai_daily_call_cap')).toBe('50')
  })
})
