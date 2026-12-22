// Normal use end to end over HTTP, on a throwaway database with made-up values: the first-run setup, teacher
// login (no code step), admin login with and without 2FA, the step-up code before a sensitive change, the credit
// and share settings as the admin saves them and as the teacher sees them, and a feedback reply reaching the teacher.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import type { Server } from 'node:http'

const file = join(tmpdir(), `ql-flows-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
process.env.QL_SECRET = 'made-up-flows-secret'

let db: typeof import('./db.ts')['db']
let totp: typeof import('./totp.ts')
let server: Server
let base = ''

/** A tiny browser: keeps the session cookie between calls. */
function browser() {
  let cookie = ''
  const call = async (path: string, body?: unknown, method?: string) => {
    const r = await fetch(`${base}/api${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { cookie } : {}), 'user-agent': 'flows-test' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = r.headers.get('set-cookie')
    if (set) { const m = /ql_session=([^;]*)/.exec(set); cookie = m && m[1] ? `ql_session=${m[1]}` : '' }
    return { status: r.status, body: await r.json().catch(() => ({})) as Record<string, any> }
  }
  return { call, get cookie() { return cookie } }
}
/** The app's code for the next step not used yet (the test clears the replay guard instead of waiting 30 s). */
function codeFor(secret: string, userId: number) {
  db.prepare('UPDATE users SET totp_last_step = NULL WHERE id = ?').run(userId)
  return totp.codeAt(totp.base32Decode(secret), totp.stepAt())
}

beforeAll(async () => {
  ;({ db } = await import('./db.ts'))
  totp = await import('./totp.ts')
  const auth = await import('./auth.ts')
  const { csrfOk } = await import('./httpguard.ts')
  const { account } = await import('./routes/account.ts')
  const { core } = await import('./routes/core.ts')
  const { admin } = await import('./routes/admin.ts')
  const { feedback } = await import('./routes/feedback.ts')
  const express = (await import('express')).default
  const app = express()
  // the same order as index.ts (development mode: no Origin is fine, a foreign one is not)
  app.use('/api', (req, res, next) => csrfOk({ method: req.method, origin: req.headers.origin, referer: req.headers.referer, host: req.headers.host, production: false }) ? next() : void res.status(403).json({ error: 'origin' }))
  app.use('/api', auth.loadUser)
  app.use(express.json({ limit: '1mb' }))
  app.use('/api', account)
  app.use('/api', core)
  app.use('/api/admin', admin)
  app.use('/api/feedback', feedback)
  await new Promise<void>((ok) => { server = app.listen(0, '127.0.0.1', () => ok()) })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterAll(async () => {
  await new Promise((ok) => server.close(ok))
  db.close()
  for (const f of [file, `${file}-wal`, `${file}-shm`]) try { rmSync(f) } catch { /* already gone */ }
})

const adminB = browser(), teacherB = browser()
let adminId = 0, secret = ''

describe('first run on an empty database', () => {
  it('asks for setup, makes the first admin with a session, and refuses a second setup', async () => {
    expect((await adminB.call('/setup')).body.needsSetup).toBe(true)
    expect((await adminB.call('/setup', { username: 'flow-admin', password: 'made-up-pass-1', name: 'Admin' })).status).toBe(200)
    expect(adminB.cookie).not.toBe('')
    const me = await adminB.call('/me')
    expect(me.body.user.role).toBe('admin')
    adminId = me.body.user.id
    expect((await adminB.call('/setup')).body.needsSetup).toBe(false)
    expect((await browser().call('/setup', { username: 'second', password: 'made-up-pass-2' })).status).toBe(409)
  })
})

describe('admin without 2FA', () => {
  it('logs in with the password alone; sensitive settings ask for 2FA first, plain ones do not', async () => {
    const r = await adminB.call('/login', { username: 'flow-admin', password: 'made-up-pass-1' })
    expect(r.status).toBe(200)
    expect(r.body.user.username).toBe('flow-admin')
    expect(r.body.need2fa).toBeUndefined()
    const blocked = await adminB.call('/admin/settings', { credit_rate: '2' }, 'PUT')
    expect(blocked.status).toBe(403)
    expect(blocked.body.error).toBe('2fa_required')
    expect((await adminB.call('/admin/settings', { autoLearn: true }, 'PUT')).status).toBe(200)
  })
  it('a wrong password is refused', async () => {
    expect((await browser().call('/login', { username: 'flow-admin', password: 'wrong-made-up' })).status).toBe(401)
  })
})

describe('admin turns on 2FA, then logs in with the code', () => {
  it('setup needs the password, enable needs a code and gives recovery codes once', async () => {
    expect((await adminB.call('/admin/2fa/setup', { password: 'wrong-made-up' })).status).toBe(400)
    const s = await adminB.call('/admin/2fa/setup', { password: 'made-up-pass-1' })
    expect(s.status).toBe(200)
    secret = s.body.secret
    expect((await adminB.call('/admin/2fa/enable', { code: '000000' })).status).toBe(400)
    const en = await adminB.call('/admin/2fa/enable', { code: codeFor(secret, adminId) })
    expect(en.status).toBe(200)
    expect(en.body.codes).toHaveLength(10)
    expect((await adminB.call('/admin/2fa')).body.enabled).toBe(true)
  })
  it('the password alone gives no session, only the code step; the code makes the session', async () => {
    const fresh = browser()
    const r = await fresh.call('/login', { username: 'flow-admin', password: 'made-up-pass-1' })
    expect(r.status).toBe(200)
    expect(r.body.need2fa).toBe(true)
    expect(r.body.user).toBeUndefined()
    expect((await fresh.call('/me')).body.user).toBeNull()
    expect((await fresh.call('/login/2fa', { token: r.body.token, code: '000000' })).status).toBe(401)
    const ok = await fresh.call('/login/2fa', { token: r.body.token, code: codeFor(secret, adminId) })
    expect(ok.status).toBe(200)
    expect((await fresh.call('/me')).body.user.role).toBe('admin')
    // the code was just typed: a sensitive change works without asking again
    expect((await fresh.call('/admin/settings', { credit_rate: '2', credit_min_taka: '50', share_runs_per_credit: '3' }, 'PUT')).status).toBe(200)
    // ten minutes later the same change asks for a fresh code (step-up), and works after it
    db.prepare('UPDATE sessions SET totp_verified_at = ? WHERE user_id = ?').run(Date.now() - 11 * 60_000, adminId)
    const again = await fresh.call('/admin/settings', { credit_rate: '2' }, 'PUT')
    expect(again.status).toBe(403)
    expect(again.body.error).toBe('2fa_step_up')
    expect((await fresh.call('/admin/2fa/verify', { code: codeFor(secret, adminId) })).status).toBe(200)
    expect((await fresh.call('/admin/settings', { credit_rate: '2' }, 'PUT')).status).toBe(200)
  })
})

describe('teacher', () => {
  it('signs up and logs in with the password alone (no code step)', async () => {
    const s = await teacherB.call('/signup', { name: 'Teacher', username: 'flow_teacher', password: 'made-up-pass-3', phone: '01712345678', email: 'flow@example.test', institution: 'School' })
    expect(s.status).toBe(200)
    const r = await browser().call('/login', { username: 'flow_teacher', password: 'made-up-pass-3' })
    expect(r.status).toBe(200)
    expect(r.body.need2fa).toBeUndefined()
    expect(r.body.user.role).toBe('teacher')
  })
  it('sees the credit and share numbers the admin saved', async () => {
    const admin = browser()
    const l = await admin.call('/login', { username: 'flow-admin', password: 'made-up-pass-1' })
    await admin.call('/login/2fa', { token: l.body.token, code: codeFor(secret, adminId) })
    const set = (await admin.call('/admin/plan-settings')).body
    expect([set.credit_rate, set.credit_min_taka, set.share_runs_per_credit]).toEqual(['2', '50', '3'])
    const p = (await teacherB.call('/me/plan')).body
    expect([p.creditRate, p.creditMin, p.sharePerCredit]).toEqual([2, 50, 3])
    expect(p.share.perCredit).toBe(3)
    // reward off: the teacher's share card goes away
    expect((await admin.call('/admin/settings', { share_runs_per_credit: '0' }, 'PUT')).status).toBe(200)
    const off = (await teacherB.call('/me/plan')).body
    expect(off.sharePerCredit).toBe(0)
    expect(off.share).toBeNull()
    // a refused form saves nothing
    expect((await admin.call('/admin/settings', { credit_rate: '0', share_runs_per_credit: '7' }, 'PUT')).status).toBe(400)
    expect((await admin.call('/admin/plan-settings')).body.share_runs_per_credit).toBe('0')
  })
  it('gets a one-time notice when the admin replies to their feedback', async () => {
    const f = await teacherB.call('/feedback', { kind: 'problem', title: 'Made-up problem', body: 'text' })
    expect(f.status).toBe(200)
    const admin = browser()
    const l = await admin.call('/login', { username: 'flow-admin', password: 'made-up-pass-1' })
    await admin.call('/login/2fa', { token: l.body.token, code: codeFor(secret, adminId) })
    expect((await admin.call(`/feedback/${f.body.id}`, { reply: 'Fixed now', status: 'done' }, 'PUT')).status).toBe(200)
    const mine = (await teacherB.call('/feedback/mine')).body as unknown as { id: number; reply: string; status: string }[]
    expect(mine.find((x) => x.id === f.body.id)).toMatchObject({ reply: 'Fixed now', status: 'done' })
    const notices = (await teacherB.call('/me/notices')).body as unknown as { id: number; kind: string; data: { reply: string } }[]
    const n = notices.find((x) => x.kind === 'feedback_reply')
    expect(n?.data.reply).toBe('Fixed now')
    expect((await teacherB.call(`/me/notices/${n!.id}/seen`, {})).status).toBe(200)
    expect(((await teacherB.call('/me/notices')).body as unknown as unknown[]).length).toBe(0)
    // the same reply saved again does not notify twice
    await admin.call(`/feedback/${f.body.id}`, { reply: 'Fixed now', status: 'done' }, 'PUT')
    expect(((await teacherB.call('/me/notices')).body as unknown as unknown[]).length).toBe(0)
  })
  it('a teacher cannot reach the admin routes', async () => {
    expect((await teacherB.call('/admin/plan-settings')).status).toBe(403)
  })
})

describe('cross-site writes', () => {
  it('a write from another site is refused', async () => {
    const r = await fetch(`${base}/api/logout`, { method: 'POST', headers: { origin: 'https://evil.example.test' } })
    expect(r.status).toBe(403)
  })
})
