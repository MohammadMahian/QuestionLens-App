// Admin two-factor sign-in: setup, replay, recovery codes, the login code step and the fresh-code rule.
// Runs on a throwaway database file and a made-up encryption secret, never the real ones.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-2fa-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
process.env.QL_SECRET = 'made-up-test-secret'

let tf: typeof import('./twofa.ts')
let totp: typeof import('./totp.ts')
let auth: typeof import('./auth.ts')
let db: typeof import('./db.ts')['db']
let setSetting: typeof import('./db.ts')['setSetting']
beforeAll(async () => {
  ;({ db, setSetting } = await import('./db.ts'))
  auth = await import('./auth.ts')
  tf = await import('./twofa.ts')
  totp = await import('./totp.ts')
})
afterAll(() => { db.close(); for (const f of [file, file + '-wal', file + '-shm']) rmSync(f, { force: true }) })

let n = 0
const admin = () => Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, 'A', 'x', 'admin', ?)").run(`a${++n}`, Date.now()).lastInsertRowid)
const T0 = 1_800_000_000_000
const codeFor = (secret: string, ms: number) => totp.codeAt(totp.base32Decode(secret), totp.stepAt(ms))
/** An admin with 2FA on; returns the secret and the recovery codes. */
function enrolled() {
  const id = admin()
  const s = tf.beginSetup(id)!
  const codes = tf.enableTwoFa(id, codeFor(s.secret, T0), T0)!
  return { id, secret: s.secret, codes }
}

describe('setup', () => {
  it('stores the secret encrypted and stays off until a code is confirmed', () => {
    const id = admin()
    const s = tf.beginSetup(id)!
    expect(s.uri).toContain(`QuestionLens%3Aa${n}`)
    const row = db.prepare('SELECT totp_secret_enc, totp_enabled FROM users WHERE id = ?').get(id) as { totp_secret_enc: string; totp_enabled: number }
    expect(row.totp_secret_enc).not.toContain(s.secret)
    expect(auth.decrypt(row.totp_secret_enc)).toBe(s.secret)
    expect(tf.twoFaStatus(id)).toMatchObject({ enabled: false, pendingSetup: true })
    expect(tf.enableTwoFa(id, '000000', T0)).toBeNull()
    const codes = tf.enableTwoFa(id, codeFor(s.secret, T0), T0)!
    expect(codes).toHaveLength(10)
    expect(new Set(codes).size).toBe(10)
    expect(tf.twoFaStatus(id)).toMatchObject({ enabled: true, pendingSetup: false, recoveryLeft: 10 })
    expect(tf.beginSetup(id)).toBeNull() // already on: no new secret
  })
})

describe('codes', () => {
  it('a code works once (replay refused), the next step works', () => {
    const { id, secret } = enrolled()
    const ms = T0 + 60_000
    expect(tf.checkCode(id, codeFor(secret, ms), ms)).toBe(true)
    expect(tf.checkCode(id, codeFor(secret, ms), ms)).toBe(false)
    expect(tf.checkCode(id, codeFor(secret, ms + 30_000), ms + 30_000)).toBe(true)
  })
  it('the setup code cannot be used again right after', () => {
    const { id, secret } = enrolled()
    expect(tf.checkCode(id, codeFor(secret, T0), T0)).toBe(false)
  })
  it('a recovery code works once', () => {
    const { id, codes } = enrolled()
    expect(tf.useRecoveryCode(id, codes[0].toLowerCase())).toBe(true)
    expect(tf.useRecoveryCode(id, codes[0])).toBe(false)
    expect(tf.useRecoveryCode(id, 'AAAAA-AAAAA')).toBe(false)
    expect(tf.twoFaStatus(id).recoveryLeft).toBe(9)
    expect(tf.checkSecond(id, { recoveryCode: codes[1] })).toBe(true)
    expect(tf.twoFaStatus(id).recoveryLeft).toBe(8)
  })
  it('new recovery codes replace the old ones', () => {
    const { id, codes } = enrolled()
    const fresh = tf.newRecoveryCodes(id)
    expect(tf.useRecoveryCode(id, codes[0])).toBe(false)
    expect(tf.useRecoveryCode(id, fresh[0])).toBe(true)
  })
  it('turning it off clears everything', () => {
    const { id, codes } = enrolled()
    tf.disableTwoFa(id)
    expect(tf.twoFaStatus(id)).toMatchObject({ enabled: false, pendingSetup: false, recoveryLeft: 0 })
    expect(tf.useRecoveryCode(id, codes[0])).toBe(false)
  })
})

describe('login code step', () => {
  it('works once with the right code, from the same browser only', () => {
    const { id, secret } = enrolled()
    const ms = T0 + 120_000
    const token = tf.startPending(id, 'bind-a', ms)
    expect(tf.finishPending(token, 'bind-b', { code: codeFor(secret, ms) }, ms)).toEqual({ ok: false, error: 'expired' })
    expect(tf.finishPending(token, 'bind-a', { code: codeFor(secret, ms) }, ms)).toEqual({ ok: true, userId: id })
    expect(tf.finishPending(token, 'bind-a', { code: codeFor(secret, ms + 30_000) }, ms + 30_000)).toEqual({ ok: false, error: 'expired' })
  })
  it('expires after 5 minutes', () => {
    const { id, secret } = enrolled()
    const ms = T0 + 300_000
    const token = tf.startPending(id, 'b', ms)
    const late = ms + 5 * 60_000 + 1
    expect(tf.finishPending(token, 'b', { code: codeFor(secret, late) }, late)).toEqual({ ok: false, error: 'expired' })
  })
  it('allows 5 tries per token', () => {
    const { id, secret } = enrolled()
    const ms = T0 + 600_000
    const token = tf.startPending(id, 'b', ms)
    for (let i = 0; i < 5; i++) expect(tf.finishPending(token, 'b', { code: '000000' }, ms)).toEqual({ ok: false, error: 'bad_code' })
    expect(tf.finishPending(token, 'b', { code: codeFor(secret, ms) }, ms)).toEqual({ ok: false, error: 'expired' })
    tf.clearTwoFaFails(id)
  })
  it('locks the account for 15 minutes after 10 wrong codes', () => {
    const { id, secret } = enrolled()
    const ms = T0 + 900_000
    for (let k = 0; k < 2; k++) {
      const token = tf.startPending(id, 'b', ms)
      for (let i = 0; i < 5; i++) tf.finishPending(token, 'b', { code: '000000' }, ms)
    }
    expect(tf.twoFaLocked(id, ms)).toBe(true)
    const token = tf.startPending(id, 'b', ms)
    expect(tf.finishPending(token, 'b', { code: codeFor(secret, ms) }, ms)).toEqual({ ok: false, error: 'locked' })
    const later = ms + 15 * 60_000 + 1
    expect(tf.twoFaLocked(id, later)).toBe(false)
    const t2 = tf.startPending(id, 'b', later)
    expect(tf.finishPending(t2, 'b', { code: codeFor(secret, later) }, later)).toEqual({ ok: true, userId: id })
  })
  it('a recovery code also finishes the login', () => {
    const { id, codes } = enrolled()
    const token = tf.startPending(id, 'b', T0)
    expect(tf.finishPending(token, 'b', { recoveryCode: codes[3] }, T0)).toEqual({ ok: true, userId: id })
  })
})

describe('fresh code before sensitive actions', () => {
  it('asks an admin without 2FA to turn it on while the setting is on (the default)', () => {
    const id = admin()
    expect(tf.stepUpBlock(id, null)?.error).toBe('2fa_required')
    setSetting('require_admin_2fa', '0')
    expect(tf.stepUpBlock(id, null)).toBeNull()
    setSetting('require_admin_2fa', '1')
  })
  it('needs a code from the last 10 minutes when 2FA is on', () => {
    const { id } = enrolled()
    const ms = T0 + 1_000_000
    expect(tf.stepUpBlock(id, null, ms)?.error).toBe('2fa_step_up')
    expect(tf.stepUpBlock(id, ms - 60_000, ms)).toBeNull()
    expect(tf.stepUpBlock(id, ms - 10 * 60_000 - 1, ms)?.error).toBe('2fa_step_up')
    // with 2FA on, turning the setting off does not skip the code
    setSetting('require_admin_2fa', '0')
    expect(tf.stepUpBlock(id, null, ms)?.error).toBe('2fa_step_up')
    setSetting('require_admin_2fa', '1')
  })
  it('markVerified stamps the session', () => {
    const id = admin()
    db.prepare('INSERT INTO sessions(token, user_id, expires_at) VALUES(?, ?, ?)').run('tok-1', id, Date.now() + 1000)
    tf.markVerified('tok-1', 1234)
    expect((db.prepare("SELECT totp_verified_at v FROM sessions WHERE token = 'tok-1'").get() as { v: number }).v).toBe(1234)
  })
})

describe('admin sessions', () => {
  it('end 12 hours after login or 2 hours unused; teachers keep theirs', () => {
    const h = 3600_000, now = T0
    expect(auth.adminSessionOk('admin', now - h, now - 60_000, now)).toBe(true)
    expect(auth.adminSessionOk('admin', now - 13 * h, now - 60_000, now)).toBe(false)
    expect(auth.adminSessionOk('admin', now - 3 * h, now - 2 * h - 1, now)).toBe(false)
    expect(auth.adminSessionOk('teacher', now - 300 * h, now - 300 * h, now)).toBe(true)
  })
})
