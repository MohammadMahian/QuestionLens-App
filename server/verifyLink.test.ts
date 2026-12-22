// The "Verify email" button in the code mail: one click verifies, from any device, without logging in.
// Throwaway database, made-up values only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import type { Server } from 'node:http'

const file = join(tmpdir(), `ql-vlink-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
process.env.QL_SECRET = 'made-up-vlink-secret'

let db: typeof import('./db.ts')['db']
let server: Server
let base = ''
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

beforeAll(async () => {
  ;({ db } = await import('./db.ts'))
  const auth = await import('./auth.ts')
  const { account } = await import('./routes/account.ts')
  const express = (await import('express')).default
  const app = express()
  app.use('/api', auth.loadUser)
  app.use(express.json())
  app.use('/api', account)
  await new Promise<void>((ok) => { server = app.listen(0, '127.0.0.1', () => ok()) })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterAll(async () => {
  await new Promise((ok) => server.close(ok))
  db.close()
  for (const f of [file, `${file}-wal`, `${file}-shm`]) try { rmSync(f) } catch { /* already gone */ }
})

let n = 0
/** A teacher with an unconfirmed email and a link row like sendCode() writes; returns the user id and the token. */
function teacherWithLink(opts: { expiresIn?: number; email?: string } = {}) {
  n++
  const email = `vlink${n}@example.test`
  const id = Number(db.prepare(`INSERT INTO users(username, name, password_hash, role, created_at, email, email_verified, plan_kind)
    VALUES(?, 'T', 'x', 'teacher', ?, ?, 0, 'free')`).run(`vlink${n}`, Date.now(), email).lastInsertRowid)
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO email_codes(user_id, email, code_hash, expires_at, tries, link_hash, link_expires_at) VALUES(?, ?, ?, ?, 0, ?, ?)')
    .run(id, opts.email ?? email, 'h', Date.now() + 15 * 60_000, sha(token), Date.now() + (opts.expiresIn ?? 3600_000))
  return { id, token }
}
const post = (token: unknown) => fetch(`${base}/api/email/verify-link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
  .then(async (r) => ({ status: r.status, body: await r.json() as Record<string, any> }))
const verified = (id: number) => (db.prepare('SELECT email_verified v FROM users WHERE id = ?').get(id) as { v: number }).v

describe('verify-email link', () => {
  it('verifies without a login; the code is used up, and a second press says confirmed again', async () => {
    const { id, token } = teacherWithLink()
    const r = await post(token)
    expect(r.status).toBe(200)
    expect(r.body.email).toBe(`vlink${n}@example.test`)
    expect(verified(id)).toBe(1)
    // the 6-digit code from the same mail no longer works
    expect((db.prepare('SELECT expires_at e FROM email_codes WHERE user_id = ?').get(id) as { e: number }).e).toBe(0)
    // pressing the mail's button again (a common double click) is not reported as a failure
    const again = await post(token)
    expect(again.status).toBe(200)
    expect(again.body.email).toBe(`vlink${n}@example.test`)
  })
  it('still says confirmed after the address was confirmed with the code', async () => {
    const { id, token } = teacherWithLink()
    db.prepare('UPDATE email_codes SET code_hash = ? WHERE user_id = ?').run(sha(`${id}:123456`), id)
    // a logged-in session for this teacher (the cookie createSession would set)
    let cookie = ''
    const { createSession } = await import('./auth.ts')
    createSession({ cookie: (name: string, value: string) => { cookie = `${name}=${value}` } } as never, id, false)
    const r = await fetch(`${base}/api/me/email/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ code: '123456' }) })
    expect(r.status).toBe(200)
    expect(verified(id)).toBe(1)
    // the same mail's button pressed later
    expect((await post(token)).status).toBe(200)
  })
  it('refuses an expired link', async () => {
    const { id, token } = teacherWithLink({ expiresIn: -1000 })
    expect((await post(token)).body.error).toBe('link_expired')
    expect(verified(id)).toBe(0)
  })
  it('refuses a link sent to an address the account no longer has', async () => {
    const { id, token } = teacherWithLink({ email: 'old@example.test' })
    expect((await post(token)).status).toBe(400)
    expect(verified(id)).toBe(0)
  })
  it('refuses made-up and malformed tokens', async () => {
    for (const t of [randomBytes(32).toString('base64url'), '', 'short', { $ne: null }, 'x'.repeat(500)]) expect((await post(t)).status).toBe(400)
  })
  it('keeps a row whose code ran out while its link still works', async () => {
    const { id, token } = teacherWithLink()
    db.prepare('UPDATE email_codes SET expires_at = ? WHERE user_id = ?').run(Date.now() - 1, id)
    ;(await import('./auth.ts')).housekeeping()
    expect((await post(token)).status).toBe(200)
  })
})

describe('code mail', () => {
  it('has the button when the site address is known, and only the code otherwise', async () => {
    const { codeMail } = await import('./mail.ts')
    const url = 'https://site.example.test/#/verify-email/abc'
    const withLink = codeMail('T', '123456', url)
    expect(withLink.html).toContain(url)
    expect(withLink.html).toContain('Verify email')
    expect(withLink.text).toContain(url)
    expect(withLink.html).toContain('123456')
    const plain = codeMail('T', '123456')
    expect(plain.html).not.toContain('verify-email')
  })
})
