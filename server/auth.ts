import { randomBytes, scrypt, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { loadKey, encryptWith, decryptWith } from './crypto.ts'
import type { Request, Response, NextFunction } from 'express'
import { db } from './db.ts'
import type { PlanKind, User } from '../shared/types.ts'
import { planOf } from './plan.ts'

// ---------- passwords ----------
export function hashPassword(pw: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(pw, salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}
/** HTTPS only when the server or its trusted proxy says so (never a header the browser can send itself). */
export const isSecure = (req: Request) => req.secure || process.env.QL_HTTPS === '1'

// a hash to check against when the account does not exist, so a wrong username takes as long as a wrong password
const DUMMY = hashPassword(randomBytes(16).toString('hex'))

export function verifyPassword(pw: string, stored: string): boolean {
  const [, saltHex, hashHex] = stored.split('$')
  if (!saltHex || !hashHex) return false
  const hash = scryptSync(pw, Buffer.from(saltHex, 'hex'), 64)
  return timingSafeEqual(hash, Buffer.from(hashHex, 'hex'))
}

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>
/**
 * The same check as verifyPassword, but the hashing (about 50 ms of CPU) runs on a worker thread,
 * so many teachers logging in at once do not stall every other request.
 */
export async function verifyPasswordAsync(pw: string, stored: string): Promise<boolean> {
  const [, saltHex, hashHex] = stored.split('$')
  if (!saltHex || !hashHex) return false
  const hash = await scryptAsync(pw, Buffer.from(saltHex, 'hex'), 64)
  return timingSafeEqual(hash, Buffer.from(hashHex, 'hex'))
}
export async function verifyDummyAsync(pw: string) { await verifyPasswordAsync(pw, DUMMY) }

// ---------- API key encryption (AES-256-GCM, see crypto.ts) ----------
// In production the key comes only from QL_SECRET (the server refuses to start without it).
const KEY = loadKey()
export const encrypt = (plain: string): string => encryptWith(KEY, plain)
export const decrypt = (blob: string): string => decryptWith(KEY, blob)

// ---------- sessions ----------
const COOKIE = 'ql_session'
const MAX_AGE = 30 * 24 * 3600 * 1000

export interface UserRow { id: number; username: string; name: string; role: 'admin' | 'teacher'; active: number; daily_ai_limit: number | null; password_hash: string; phone: string; email: string; plan_kind: string; plan_until: number | null; auto_share: number; email_verified?: number }
export const toUser = (r: UserRow): User => ({
  id: r.id, username: r.username, name: r.name, role: r.role, active: !!r.active, dailyAiLimit: r.daily_ai_limit,
  phone: r.phone ?? '', email: r.email ?? '', autoShare: r.auto_share !== 0, plan: planOf(r), planKind: (r.plan_kind ?? 'free') as PlanKind, planUntil: r.plan_until ?? null,
  emailVerified: !!r.email && r.email_verified === 1,
  avatarAt: (db.prepare('SELECT updated_at FROM avatars WHERE user_id = ?').get(r.id) as { updated_at: number } | undefined)?.updated_at ?? null,
})

/**
 * Sessions are kept in the database by the sha256 of the cookie, never the cookie itself: a copy of the
 * database (a leaked backup) then holds no session anyone can use.
 */
export const sessionId = (token: string) => createHash('sha256').update(token).digest('hex')

/** Ends every session of a user (password change, reset, "log out everywhere"), except `keep` (a session id). */
export function endSessions(userId: number, keep?: string) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, keep ?? '')
}
/** This request's session id: the key of its row in the sessions table (the hash of the cookie). */
export const sessionToken = (req: Request) => { const t = readCookie(req); return t ? sessionId(t) : undefined }

// admin sessions are shorter: 12 hours at most, and 2 hours without use ends them
export const ADMIN_MAX_AGE = 12 * 3600 * 1000
export const ADMIN_IDLE = 2 * 3600 * 1000

/**
 * `verified`: the admin has just typed a 2FA code, so sensitive actions work for the next 10 minutes.
 * `prev`: the request's old session id, ended now so a login always starts a new session (no fixation).
 * An admin's cookie is SameSite=Strict: no other site can even start a top-level request that carries it.
 */
export function createSession(res: Response, userId: number, secure: boolean, verified = false, prev?: string) {
  const token = randomBytes(32).toString('base64url')
  const admin = (db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as { role: string } | undefined)?.role === 'admin'
  const maxAge = admin ? ADMIN_MAX_AGE : MAX_AGE, now = Date.now()
  if (prev) db.prepare('DELETE FROM sessions WHERE token = ?').run(prev)
  db.prepare('INSERT INTO sessions(token, user_id, expires_at, created_at, last_seen, totp_verified_at) VALUES(?, ?, ?, ?, ?, ?)')
    .run(sessionId(token), userId, now + maxAge, now, now, verified ? now : null)
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: admin ? 'strict' : 'lax', secure, maxAge, path: '/' })
}
export function destroySession(req: Request, res: Response) {
  const id = sessionToken(req)
  if (id) db.prepare('DELETE FROM sessions WHERE token = ?').run(id)
  res.clearCookie(COOKIE, { path: '/' })
}
function readCookie(req: Request): string | undefined {
  const raw = req.headers.cookie ?? ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) { try { return decodeURIComponent(v.join('=')) } catch { return undefined } }
  }
}

declare module 'express-serve-static-core' {
  interface Request { user?: User; /** when this session last passed a 2FA code check */ twoFaAt?: number | null }
}

export function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = sessionToken(req)
  if (token) {
    const now = Date.now()
    const row = db.prepare(
      `SELECT u.*, s.created_at s_created, s.last_seen s_seen, s.totp_verified_at s_verified FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`,
    ).get(token, now) as (UserRow & { s_created: number | null; s_seen: number | null; s_verified: number | null }) | undefined
    if (row && !adminSessionOk(row.role, row.s_created, row.s_seen, now)) db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
    else if (row) {
      // an admin's idle clock, written at most once a minute; teachers' sessions are not written at all
      if (row.role === 'admin' && now - (row.s_seen ?? 0) > 60_000) db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?').run(now, token)
      req.user = toUser(row)
      req.twoFaAt = row.s_verified
    }
  }
  next()
}
/** An admin session ends 12 hours after login, or after 2 hours without use (a teacher made admin later too). */
export function adminSessionOk(role: string, created: number | null, seen: number | null, now = Date.now()): boolean {
  if (role !== 'admin') return true
  return now - (created ?? 0) < ADMIN_MAX_AGE && now - (seen ?? created ?? 0) < ADMIN_IDLE
}
export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return void res.status(401).json({ error: 'auth' })
  next()
}
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') return void res.status(403).json({ error: 'forbidden' })
  next()
}

/** Log in with the username or the email address. */
export function findUserForLogin(login: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE username = ? OR (email != \'\' AND email = ? COLLATE NOCASE)').get(login, login) as UserRow | undefined
}

// Login throttle: 10 failures per username+ip per 15 minutes, and 30 per username from anywhere.
const fails = new Map<string, { n: number; until: number }>()
export function loginBlocked(key: string): boolean {
  const f = fails.get(key)
  const max = key.startsWith('acct|') ? 30 : 10
  return !!f && f.n >= max && f.until > Date.now()
}
/** Forget expired sessions, reset links, codes and throttle entries (runs every 10 minutes). */
export function housekeeping() {
  const now = Date.now()
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now)
  db.prepare('DELETE FROM password_resets WHERE expires_at < ?').run(now - 24 * 3600_000)
  db.prepare('DELETE FROM email_codes WHERE expires_at < ? AND link_expires_at < ?').run(now, now)
  db.prepare('DELETE FROM ai_usage WHERE ok = 2 AND created_at < ?').run(now - 30 * 60_000) // bookings left by a stopped server
  for (const [k, f] of fails) if (f.until < now) fails.delete(k)
}
export function noteLoginFail(key: string) {
  const f = fails.get(key)
  const now = Date.now()
  if (!f || f.until < now) fails.set(key, { n: 1, until: now + 15 * 60 * 1000 })
  else f.n++
}
export function clearLoginFails(key: string) { fails.delete(key) }
