// Admin two-factor sign-in with an authenticator app: the stored secret, one-time recovery codes,
// the short-lived "password was right, now the code" step of logging in, and the fresh-code check
// in front of the admin actions that touch keys, money and accounts.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'
import { db, getSetting } from './db.ts'
import { encrypt, decrypt } from './auth.ts'
import { newSecret, verifyCode, otpauthUri, base32Encode } from './totp.ts'

interface TRow { id: number; username: string; totp_secret_enc: string | null; totp_enabled: number; totp_last_step: number | null; recovery_codes: string | null }
const rowOf = (userId: number) =>
  db.prepare('SELECT id, username, totp_secret_enc, totp_enabled, totp_last_step, recovery_codes FROM users WHERE id = ?').get(userId) as TRow | undefined

export const twoFaEnabled = (userId: number) => !!rowOf(userId)?.totp_enabled

export function twoFaStatus(userId: number) {
  const r = rowOf(userId)
  return { enabled: !!r?.totp_enabled, pendingSetup: !!r?.totp_secret_enc && !r?.totp_enabled, recoveryLeft: r?.totp_enabled ? hashesOf(r).length : 0, required: adminTwoFaRequired() }
}

/** A new secret for the admin's app. Not switched on until a code from the app is confirmed. */
export function beginSetup(userId: number): { secret: string; uri: string } | null {
  const r = rowOf(userId)
  if (!r || r.totp_enabled) return null
  const secret = newSecret()
  db.prepare("UPDATE users SET totp_secret_enc = ?, totp_enabled = 0, totp_last_step = NULL, recovery_codes = '[]' WHERE id = ?").run(encrypt(secret), userId)
  return { secret, uri: otpauthUri(r.username, secret) }
}

/**
 * Checks a code from the app. A step that was already accepted never counts again (replay); the step is
 * claimed with one conditional UPDATE, so two requests carrying the same code cannot both pass.
 */
export function checkCode(userId: number, code: unknown, ms = Date.now()): boolean {
  const r = rowOf(userId)
  if (!r?.totp_secret_enc) return false
  let secret: string
  try { secret = decrypt(r.totp_secret_enc) } catch { return false }
  const step = verifyCode(secret, String(code ?? ''), r.totp_last_step, ms)
  if (step === null) return false
  return db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)').run(step, userId, step).changes > 0
}

// ---------- recovery codes ----------
const normCode = (c: unknown) => String(c ?? '').toUpperCase().replace(/[^A-Z2-7]/g, '')
const hashCode = (c: string) => createHash('sha256').update('ql-recovery|' + c).digest('hex')
function hashesOf(r: TRow): string[] { try { const a = JSON.parse(r.recovery_codes ?? '[]'); return Array.isArray(a) ? a.map(String) : [] } catch { return [] } }

/** 10 new single-use codes (50 random bits each), shown once; only their hashes are kept. */
export function newRecoveryCodes(userId: number): string[] {
  const codes = Array.from({ length: 10 }, () => base32Encode(randomBytes(7)).slice(0, 10))
  db.prepare('UPDATE users SET recovery_codes = ? WHERE id = ?').run(JSON.stringify(codes.map(hashCode)), userId)
  return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`)
}

/** Uses up one recovery code. Every stored hash is compared (constant time), then the match is removed. */
export function useRecoveryCode(userId: number, code: unknown): boolean {
  const r = rowOf(userId)
  const c = normCode(code)
  if (!r?.totp_enabled || c.length !== 10) return false
  const want = Buffer.from(hashCode(c))
  const list = hashesOf(r)
  let hit = -1
  list.forEach((h, i) => { if (h.length === want.length && timingSafeEqual(Buffer.from(h), want) && hit < 0) hit = i })
  if (hit < 0) return false
  list.splice(hit, 1)
  // the old list must still be there: a second request with the same code that read it too changes nothing
  return db.prepare('UPDATE users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?').run(JSON.stringify(list), userId, r.recovery_codes).changes > 0
}

/** The second factor from a form: the app's 6-digit code, or else a recovery code. */
export function checkSecond(userId: number, b: { code?: unknown; recoveryCode?: unknown }, ms = Date.now()): boolean {
  if (b.code) return checkCode(userId, b.code, ms)
  if (b.recoveryCode) return useRecoveryCode(userId, b.recoveryCode)
  return false
}

/** Confirms the setup with a first code from the app; returns the recovery codes, or null when the code is wrong. */
export function enableTwoFa(userId: number, code: unknown, ms = Date.now()): string[] | null {
  const r = rowOf(userId)
  if (!r?.totp_secret_enc || r.totp_enabled) return null
  if (!checkCode(userId, code, ms)) return null
  db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(userId)
  return newRecoveryCodes(userId)
}

export function disableTwoFa(userId: number) {
  db.prepare("UPDATE users SET totp_secret_enc = NULL, totp_enabled = 0, totp_last_step = NULL, recovery_codes = '[]' WHERE id = ?").run(userId)
}

// ---------- wrong codes: 10 in a row locks the account's code step for 15 minutes ----------
const LOCK_AFTER = 10, LOCK_MS = 15 * 60_000
const fails = new Map<number, { n: number; lockedUntil: number }>()
export const twoFaLocked = (userId: number, ms = Date.now()) => (fails.get(userId)?.lockedUntil ?? 0) > ms
export function noteTwoFaFail(userId: number, ms = Date.now()) {
  const f = fails.get(userId) ?? { n: 0, lockedUntil: 0 }
  if (f.lockedUntil && f.lockedUntil <= ms) { f.n = 0; f.lockedUntil = 0 }
  if (++f.n >= LOCK_AFTER) f.lockedUntil = ms + LOCK_MS
  fails.set(userId, f)
}
export const clearTwoFaFails = (userId: number) => { fails.delete(userId) }

// ---------- the code step of logging in ----------
// After the right password an admin with 2FA gets this token, not a session. It lives 5 minutes, works once,
// allows 5 tries, and only from the same address and browser that typed the password.
const PENDING_MS = 5 * 60_000, PENDING_TRIES = 5
const pending = new Map<string, { userId: number; bind: string; expires: number; tries: number }>()
const tokenKey = (t: string) => createHash('sha256').update(t).digest('hex')

/** The address and browser a pending login belongs to (hashed, nothing personal is kept). */
export const bindOf = (req: Request) => createHash('sha256').update(`${req.ip ?? ''}|${req.headers['user-agent'] ?? ''}`).digest('hex')

export function startPending(userId: number, bind: string, ms = Date.now()): string {
  for (const [k, p] of pending) if (p.expires <= ms) pending.delete(k)
  const token = randomBytes(32).toString('base64url')
  pending.set(tokenKey(token), { userId, bind, expires: ms + PENDING_MS, tries: 0 })
  return token
}

export type PendingResult = { ok: true; userId: number } | { ok: false; error: 'expired' | 'locked' | 'bad_code' }
/** One try at the code step. On success the token is used up; the caller then makes the session. */
export function finishPending(token: unknown, bind: string, b: { code?: unknown; recoveryCode?: unknown }, ms = Date.now()): PendingResult {
  const key = tokenKey(String(token ?? ''))
  const p = pending.get(key)
  if (!p || p.expires <= ms || p.bind !== bind) { if (p && p.expires <= ms) pending.delete(key); return { ok: false, error: 'expired' } }
  if (twoFaLocked(p.userId, ms)) return { ok: false, error: 'locked' }
  if (checkSecond(p.userId, b, ms)) { pending.delete(key); clearTwoFaFails(p.userId); return { ok: true, userId: p.userId } }
  noteTwoFaFail(p.userId, ms)
  if (++p.tries >= PENDING_TRIES) pending.delete(key)
  return { ok: false, error: twoFaLocked(p.userId, ms) ? 'locked' : 'bad_code' }
}

// ---------- fresh code before sensitive admin actions ----------
export const STEP_UP_MS = 10 * 60_000
/** Admins must turn on 2FA before sensitive actions (setting require_admin_2fa, on unless set to '0'). */
export const adminTwoFaRequired = () => getSetting('require_admin_2fa') !== '0'

/** Why a sensitive action must wait, or null when it may go ahead. */
export function stepUpBlock(userId: number, verifiedAt: number | null | undefined, ms = Date.now()) {
  if (!twoFaEnabled(userId)) {
    return adminTwoFaRequired()
      ? { error: '2fa_required', message: 'এই কাজের আগে অ্যাডমিন অ্যাকাউন্টে দুই-ধাপের যাচাই (Authenticator অ্যাপ) চালু করুন: ড্যাশবোর্ড ▸ নিরাপত্তা।' }
      : null
  }
  if (verifiedAt && ms - verifiedAt < STEP_UP_MS && verifiedAt <= ms) return null
  return { error: '2fa_step_up', message: 'নিরাপত্তার জন্য Authenticator অ্যাপের ৬ অঙ্কের কোড দিন।' }
}

export function requireStepUp(req: Request, res: Response, next: NextFunction) {
  const block = stepUpBlock(req.user!.id, req.twoFaAt)
  if (block) return void res.status(403).json(block)
  next()
}

/** This session has just passed a code check. */
export const markVerified = (sessionToken: string | undefined, ms = Date.now()) => {
  if (sessionToken) db.prepare('UPDATE sessions SET totp_verified_at = ? WHERE token = ?').run(ms, sessionToken)
}
