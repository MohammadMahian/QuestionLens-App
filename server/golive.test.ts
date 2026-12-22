// Go-live security: hashed sessions, the admin audit log, the site-wide AI spend cap and secret rotation.
// Runs on a throwaway database file with made-up values, never the real one.
import { describe, it, expect, beforeAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import { createHash } from 'node:crypto'

const file = join(tmpdir(), `ql-golive-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

let db: typeof import('./db.ts')['db']
let setSetting: typeof import('./db.ts')['setSetting']
let getSetting: typeof import('./db.ts')['getSetting']
let auth: typeof import('./auth.ts')
let auditMod: typeof import('./audit.ts')
let spend: typeof import('./spend.ts')
let rotate: typeof import('./rotate.ts')
let crypto: typeof import('./crypto.ts')

beforeAll(async () => {
  ;({ db, setSetting, getSetting } = await import('./db.ts'))
  auth = await import('./auth.ts')
  auditMod = await import('./audit.ts')
  spend = await import('./spend.ts')
  rotate = await import('./rotate.ts')
  crypto = await import('./crypto.ts')
  return () => { try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})
let n = 0
const user = (role: 'admin' | 'teacher' = 'teacher') =>
  Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, 'U', 'x', ?, ?)").run(`u${++n}`, role, Date.now()).lastInsertRowid)

describe('sessions', () => {
  it('keeps only the hash of the cookie in the database, and finds the user by the cookie', () => {
    const id = user()
    let cookie = '', opts: Record<string, unknown> = {}
    auth.createSession({ cookie: (_n: string, v: string, o: Record<string, unknown>) => { cookie = v; opts = o } } as never, id, true)
    expect(opts).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' })
    expect(db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(cookie)).toBeUndefined()
    const hash = createHash('sha256').update(cookie).digest('hex')
    expect(db.prepare('SELECT user_id FROM sessions WHERE token = ?').get(hash)).toEqual({ user_id: id })
    const req = { headers: { cookie: `ql_session=${cookie}` } } as never as import('express').Request
    auth.loadUser(req, {} as never, () => {})
    expect(req.user?.id).toBe(id)
    expect(auth.sessionToken(req)).toBe(hash)
  })
  it('an admin cookie is SameSite=Strict, and a login ends the session the browser had before', () => {
    const id = user('admin')
    let old = ''
    auth.createSession({ cookie: (_n: string, v: string) => { old = v } } as never, id, false)
    const prev = auth.sessionId(old)
    let opts: Record<string, unknown> = {}
    auth.createSession({ cookie: (_n: string, _v: string, o: Record<string, unknown>) => { opts = o } } as never, id, false, false, prev)
    expect(opts.sameSite).toBe('strict')
    expect(db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(prev)).toBeUndefined()
  })
  it('a malformed cookie is no session (not a crash)', () => {
    const req = { headers: { cookie: 'ql_session=%E0%A4%A' } } as never as import('express').Request
    expect(() => auth.loadUser(req, {} as never, () => {})).not.toThrow()
    expect(req.user).toBeUndefined()
  })
})

describe('admin audit log', () => {
  it('never keeps secret fields, only that they were sent', () => {
    const d = auditMod.cleanDetail({ apiKey: 'made-up-key-1234', mail_pass: 'made-up-pass', code: '123456', name: 'Gemini', nested: { token: 'abc', model: 'x' }, empty: '' }) as Record<string, unknown>
    expect(JSON.stringify(d)).not.toMatch(/made-up|123456|abc/)
    expect(d).toMatchObject({ apiKey: true, mail_pass: true, code: true, name: 'Gemini', nested: { token: true, model: 'x' } })
  })
  it('writes rows, lists the newest first, filters by action and spots a new admin address', () => {
    const a = user('admin')
    expect(auditMod.isNewAdminIp(a, '203.0.113.9')).toBe(true)
    auditMod.audit({ adminId: a, ip: '203.0.113.9' }, 'login_ok', a)
    auditMod.audit({ adminId: a, ip: '203.0.113.9' }, 'provider_key_change', 7, { apiKey: 'made-up-key-9999' })
    expect(auditMod.isNewAdminIp(a, '203.0.113.9')).toBe(false)
    expect(auditMod.isNewAdminIp(a, '198.51.100.1')).toBe(true)
    const rows = auditMod.listAudit()
    expect(rows[0].action).toBe('provider_key_change')
    expect(JSON.stringify(rows)).not.toContain('made-up-key-9999')
    expect(auditMod.listAudit('login_ok').every((r) => r.action === 'login_ok')).toBe(true)
    expect(auditMod.auditActions()).toEqual(expect.arrayContaining(['login_ok', 'provider_key_change']))
  })
})

describe('site-wide daily AI cap', () => {
  it('levels: none without a cap, 80 from 80%, 100 at the cap', () => {
    expect(spend.spendLevel(1000, 0)).toBe(0)
    expect(spend.spendLevel(7, 10)).toBe(0)
    expect(spend.spendLevel(8, 10)).toBe(80)
    expect(spend.spendLevel(10, 10)).toBe(100)
  })
  it('counts every model call today (failed ones too, not refused ones) and blocks at the cap, noting the alert once', () => {
    setSetting('ai_daily_call_cap', '5')
    const u = user()
    const add = (ok: number, provider: number | null = 1) => db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, created_at) VALUES(?, ?, ?, ?, ?)').run(u, provider, 'generate', ok, Date.now())
    add(1); add(1); add(0); add(3, null); add(2, null)
    spend.forgetSpendCount()
    expect(spend.spendState()).toMatchObject({ cap: 5, used: 3, level: 0 })
    add(1); spend.forgetSpendCount()
    expect(spend.spendBlocked()).toBe(false)
    expect(getSetting('spend_alert')).toMatch(/:80$/)
    add(0); spend.forgetSpendCount()
    expect(spend.spendBlocked()).toBe(true)
    expect(getSetting('spend_alert')).toMatch(/:100$/)
    setSetting('ai_daily_call_cap', '0'); spend.forgetSpendCount()
    expect(spend.spendBlocked()).toBe(false)
  })
})

describe('secret rotation', () => {
  it('moves every encrypted value to the new key in one go; a dry run writes nothing', () => {
    const oldKey = crypto.keyFromSecret('old made-up secret, at least 32 characters'), newKey = crypto.keyFromSecret('new made-up secret, at least 32 characters')
    db.prepare("INSERT INTO providers(name, kind, api_key_enc, model, created_at) VALUES('P', 'openai', ?, 'm', ?)").run(crypto.encryptWith(oldKey, 'made-up-provider-key'), Date.now())
    setSetting('mail_pass', crypto.encryptWith(oldKey, 'made-up-mail-pass'))
    const a = user('admin')
    db.prepare('UPDATE users SET totp_secret_enc = ? WHERE id = ?').run(crypto.encryptWith(oldKey, 'MADEUPTOTPSECRET'), a)
    const before = (db.prepare("SELECT api_key_enc b FROM providers WHERE name = 'P'").get() as { b: string }).b

    const dry = rotate.rotateSecrets(db, oldKey, newKey, true)
    expect(dry.map((r) => r.rotated)).toEqual([1, 1, 1])
    expect((db.prepare("SELECT api_key_enc b FROM providers WHERE name = 'P'").get() as { b: string }).b).toBe(before)

    rotate.rotateSecrets(db, oldKey, newKey)
    const p = (db.prepare("SELECT api_key_enc b FROM providers WHERE name = 'P'").get() as { b: string }).b
    expect(crypto.decryptWith(newKey, p)).toBe('made-up-provider-key')
    expect(crypto.decryptWith(newKey, getSetting('mail_pass')!)).toBe('made-up-mail-pass')
    expect(crypto.decryptWith(newKey, (db.prepare('SELECT totp_secret_enc b FROM users WHERE id = ?').get(a) as { b: string }).b)).toBe('MADEUPTOTPSECRET')
    // running it again finds everything already on the new key and changes nothing
    expect(rotate.rotateSecrets(db, oldKey, newKey).map((r) => r.alreadyNew)).toEqual([1, 1, 1])
  })
  it('stops and changes nothing when a value opens with neither key', () => {
    const k1 = crypto.keyFromSecret('first made-up secret, at least 32 chars'), k2 = crypto.keyFromSecret('second made-up secret, at least 32 chars'), k3 = crypto.keyFromSecret('third made-up secret, at least 32 chars!')
    db.prepare("INSERT INTO providers(name, kind, api_key_enc, model, created_at) VALUES('Q', 'openai', ?, 'm', ?)").run(crypto.encryptWith(k3, 'x'), Date.now())
    const mail = getSetting('mail_pass')
    expect(() => rotate.rotateSecrets(db, k1, k2)).toThrow(/neither/)
    expect(getSetting('mail_pass')).toBe(mail)
  })
})
