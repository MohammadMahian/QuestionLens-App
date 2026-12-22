import { randomBytes, scrypt, scryptSync, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto'
import { promisify } from 'node:util'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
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

// ---------- API key encryption (AES-256-GCM) ----------
function secretKey(): Buffer {
  if (process.env.QL_SECRET) return scryptSync(process.env.QL_SECRET, 'questionlens', 32)
  const file = 'data/secret.key'
  if (!existsSync(file)) {
    mkdirSync('data', { recursive: true })
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 })
  }
  return Buffer.from(readFileSync(file, 'utf8').trim(), 'hex')
}
const KEY = secretKey()
export function encrypt(plain: string): string {
  if (!plain) return ''
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', KEY, iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.')
}
export function decrypt(blob: string): string {
  if (!blob) return ''
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'))
  const d = createDecipheriv('aes-256-gcm', KEY, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8')
}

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

/** Ends every session of a user (password change, reset, "log out everywhere"), except `keep`. */
export function endSessions(userId: number, keep?: string) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, keep ?? '')
}
export const sessionToken = (req: Request) => readCookie(req)

export function createSession(res: Response, userId: number, secure: boolean) {
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions(token, user_id, expires_at) VALUES(?, ?, ?)').run(token, userId, Date.now() + MAX_AGE)
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, maxAge: MAX_AGE, path: '/' })
}
export function destroySession(req: Request, res: Response) {
  const token = readCookie(req)
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
  res.clearCookie(COOKIE, { path: '/' })
}
function readCookie(req: Request): string | undefined {
  const raw = req.headers.cookie ?? ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) return decodeURIComponent(v.join('='))
  }
}

declare module 'express-serve-static-core' {
  interface Request { user?: User }
}

export function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = readCookie(req)
  if (token) {
    const row = db.prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`,
    ).get(token, Date.now()) as UserRow | undefined
    if (row) req.user = toUser(row)
  }
  next()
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
  db.prepare('DELETE FROM email_codes WHERE expires_at < ?').run(now)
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
