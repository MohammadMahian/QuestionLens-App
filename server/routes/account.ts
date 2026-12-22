// Teachers' own accounts: sign up, forgotten password by email, profile, plan and subscription requests.
import { Router, type Request } from 'express'
import { randomBytes, createHash, randomInt } from 'node:crypto'
import { db, getSetting } from '../db.ts'
import {
  hashPassword, verifyPassword, createSession, requireUser, findUserForLogin, toUser, endSessions, sessionToken, isSecure,
  type UserRow,
} from '../auth.ts'
import { limitsFor, ownLimits, freeLimits, usedToday, prices, paymentInfo, PLAN_MONTHS, packages, creditPacks, activePackage, creditsOf, creditRate, creditMinTaka, CUSTOM_MAX_TAKA, takaToCredits, shareProgress, shareRunsPerCredit, bn } from '../plan.ts'
import { mailReady, sendMail, resetMail, codeMail, notifyPasswordChanged, notifyEmailChanged } from '../mail.ts'
import { unseenNotices, markNoticeSeen } from '../notices.ts'

export const account = Router()

const bad = (message: string, error = 'invalid') => ({ error, message })

// ---------- validation ----------
const USERNAME = /^[a-zA-Z0-9_.]{3,30}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** Bangladeshi mobile: 01XXXXXXXXX (also accepts +880 / 880 and Bangla digits). */
export function normPhone(v: unknown): string | null {
  const s = String(v ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[\s-]/g, '').replace(/^\+?880/, '0')
  return /^01[3-9]\d{8}$/.test(s) ? s : null
}
const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
/** The last 4 digits of the number the money came from (a whole number is accepted too: its last 4 are kept). */
export function lastFour(v: unknown): string | null {
  const s = String(v ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[\s-]/g, '')
  return /^\+?\d{4,13}$/.test(s) ? s.slice(-4) : null
}

// small in-memory throttle: `n` tries per key per window
const hits = new Map<string, number[]>()
function tooMany(key: string, n: number, windowMs: number, count = true): boolean {
  const now = Date.now()
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (count) list.push(now)
  hits.set(key, list)
  return list.length > (count ? n : n - 1)
}
/** Old throttle entries are dropped now and then, so the map does not grow for ever. */
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 3600_000)) hits.delete(k) }, 10 * 60_000).unref()

const signupOpen = () => getSetting('signup_open') !== '0'
account.get('/signup', (_req, res) => { res.json({ open: signupOpen(), mail: mailReady(), free: freeLimits() }) })

// ---------- sign up ----------
account.post('/signup', (req, res) => {
  if (!signupOpen()) return void res.status(403).json(bad('নতুন অ্যাকাউন্ট খোলা এখন বন্ধ আছে — অ্যাডমিনের সাথে যোগাযোগ করুন', 'signup_closed'))
  // typing mistakes do not count: only accounts really made (5 an hour from one address), plus a wide cap on tries
  const many = { error: 'too_many', message: 'এই ঠিকানা থেকে এক ঘণ্টায় অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' }
  if (tooMany(`signup|${req.ip}`, 5, 3600_000, false) || tooMany(`signupTry|${req.ip}`, 40, 3600_000)) return void res.status(429).json(many)
  const b = req.body ?? {}
  const name = clean(b.name, 60), username = clean(b.username, 30), email = clean(b.email, 120).toLowerCase()
  const institution = clean(b.institution, 120), password = String(b.password ?? ''), phone = normPhone(b.phone)
  if (!name) return void res.status(400).json(bad('নাম লিখুন'))
  if (!USERNAME.test(username)) return void res.status(400).json(bad('ইউজারনেম ৩–৩০ অক্ষরের হবে: ইংরেজি অক্ষর, সংখ্যা, _ বা .'))
  if (password.length < 6) return void res.status(400).json(bad('পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে'))
  if (!phone) return void res.status(400).json(bad('সঠিক মোবাইল নম্বর দিন (যেমন 01712345678)'))
  if (!EMAIL.test(email)) return void res.status(400).json(bad('সঠিক ইমেইল ঠিকানা দিন'))
  if (!institution) return void res.status(400).json(bad('প্রতিষ্ঠানের নাম লিখুন'))
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return void res.status(409).json(bad('এই ইউজারনেম আগেই নেওয়া হয়েছে — অন্যটি দিন', 'duplicate'))
  if (db.prepare("SELECT 1 FROM users WHERE email = ? COLLATE NOCASE").get(email)) return void res.status(409).json(bad('এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট আছে — লগইন করুন বা পাসওয়ার্ড ভুলে গেলে রিসেট করুন', 'duplicate'))
  const r = db.prepare(`INSERT INTO users(username, name, password_hash, role, created_at, phone, email, plan_kind, auto_share)
    VALUES(?, ?, ?, 'teacher', ?, ?, ?, 'free', 1)`).run(username, name, hashPassword(password), Date.now(), phone, email)
  const id = Number(r.lastInsertRowid)
  tooMany(`signup|${req.ip}`, 5, 3600_000)
  db.prepare('INSERT INTO profiles(user_id, data) VALUES(?, ?)').run(id, JSON.stringify({ institution }))
  createSession(res, id, isSecure(req))
  if (mailReady()) void sendCode(id, siteUrl(req)).catch((e) => console.error('code mail failed:', (e as Error).message))
  res.json({ user: toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow) })
})

// ---------- forgotten password ----------
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
/**
 * Where reset links point: the address the admin set (or QL_SITE_URL). Never the address the request
 * names, which anyone can fake; only a request to this computer itself (localhost) may use its own address.
 */
function siteUrl(req: Request): string | null {
  const set = (getSetting('site_url') || process.env.QL_SITE_URL || '').replace(/\/+$/, '')
  if (/^https?:\/\/[^\s/]+$/i.test(set)) return set
  // a live site sends no reset link until its address is set (never one built from the request)
  if (process.env.NODE_ENV === 'production') return null
  const host = String(req.headers.host ?? '')
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i.test(host) ? `http://${host}` : null
}

account.post('/password/forgot', async (req, res) => {
  const email = clean(req.body?.email, 120).toLowerCase()
  const site = siteUrl(req)
  if (!site) console.warn('reset mail not sent: set the website address (admin › email settings) first')
  if (!mailReady() || !site) return void res.json({ ok: true, mail: false })
  // the same answer whether or not the address has an account, so addresses cannot be tested here
  if (!EMAIL.test(email) || tooMany(`forgot|${req.ip}`, 5, 3600_000) || tooMany(`forgot|${email}`, 3, 3600_000)) return void res.json({ ok: true, mail: true })
  const u = db.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND active = 1").get(email) as UserRow | undefined
  if (u) {
    const token = randomBytes(32).toString('base64url')
    db.prepare('INSERT INTO password_resets(token_hash, user_id, expires_at) VALUES(?, ?, ?)').run(sha(token), u.id, Date.now() + 3600_000)
    const m = resetMail(u.name, `${site}/#/reset/${token}`)
    try { await sendMail(u.email, `${getSetting('mail_from') || 'QuestionLens'} — Reset your password · পাসওয়ার্ড রিসেট`, m.text, m.html) } catch (e) { console.error('reset mail failed:', (e as Error).message) }
  }
  res.json({ ok: true, mail: true })
})

account.post('/password/reset', (req, res) => {
  const token = String(req.body?.token ?? ''), password = String(req.body?.password ?? '')
  if (tooMany(`reset|${req.ip}`, 10, 3600_000)) return void res.status(429).json({ error: 'too_many', message: 'অনেকবার চেষ্টা হয়েছে। এক ঘণ্টা পরে আবার চেষ্টা করুন।' })
  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(sha(token)) as { user_id: number; expires_at: number; used: number } | undefined
  if (!row || row.used || row.expires_at < Date.now()) return void res.status(400).json(bad('লিংকটি আর কাজ করছে না — আবার "পাসওয়ার্ড ভুলে গেছি" থেকে নতুন লিংক নিন', 'reset_expired'))
  if (password.length < 6) return void res.status(400).json(bad('পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে'))
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), row.user_id)
  db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(row.user_id)
  endSessions(row.user_id)
  // reaching the reset link proves the address works
  db.prepare("UPDATE users SET email_verified = 1 WHERE id = ? AND email != ''").run(row.user_id)
  notifyPasswordChanged(db.prepare('SELECT name, email FROM users WHERE id = ?').get(row.user_id) as { name: string; email: string })
  res.json({ ok: true })
})

// ---------- profile picture ----------
// The browser sends a small square picture (resized there). Only JPEG, PNG or WebP, checked by its first bytes.
const IMG_MAGIC: [string, (b: Buffer) => boolean][] = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'],
]
account.put('/me/avatar', requireUser, (req, res) => {
  const raw = String(req.body?.image ?? '')
  if (!raw) {
    db.prepare('DELETE FROM avatars WHERE user_id = ?').run(req.user!.id)
    return void res.json({ user: toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow) })
  }
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(raw)
  const buf = m ? Buffer.from(m[2], 'base64') : null
  const mime = buf && IMG_MAGIC.find(([, ok]) => ok(buf))?.[0]
  if (!buf || !mime || buf.length > 120_000) return void res.status(400).json(bad('ছবিটি নেওয়া যায়নি। অন্য একটি ছবি দিন (JPG বা PNG)।'))
  db.prepare('INSERT INTO avatars(user_id, mime, data, updated_at) VALUES(?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at')
    .run(req.user!.id, mime, buf, Date.now())
  res.json({ user: toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow) })
})
// a teacher sees their own picture; the admin sees everyone's
account.get('/avatar/:id', requireUser, (req, res) => {
  const id = Number(req.params.id)
  if (id !== req.user!.id && req.user!.role !== 'admin') return void res.status(404).end()
  const a = db.prepare('SELECT mime, data FROM avatars WHERE user_id = ?').get(id) as { mime: string; data: Uint8Array } | undefined
  if (!a) return void res.status(404).end()
  res.set({ 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" })
  res.end(Buffer.from(a.data))
})

// ---------- own profile ----------
account.put('/me', requireUser, (req, res) => {
  const b = req.body ?? {}
  const name = clean(b.name, 60), email = clean(b.email, 120).toLowerCase()
  const phone = b.phone === '' && req.user!.role === 'admin' ? '' : normPhone(b.phone)
  if (!name) return void res.status(400).json(bad('নাম লিখুন'))
  if (phone === null) return void res.status(400).json(bad('সঠিক মোবাইল নম্বর দিন (যেমন 01712345678)'))
  if (email && !EMAIL.test(email)) return void res.status(400).json(bad('সঠিক ইমেইল ঠিকানা দিন'))
  if (!email && req.user!.role !== 'admin') return void res.status(400).json(bad('ইমেইল দিন — পাসওয়ার্ড ভুলে গেলে এতে লিংক যাবে'))
  if (email && db.prepare('SELECT 1 FROM users WHERE email = ? COLLATE NOCASE AND id != ?').get(email, req.user!.id)) return void res.status(409).json(bad('এই ইমেইল অন্য একটি অ্যাকাউন্টে আছে', 'duplicate'))
  const changed = email.toLowerCase() !== String(req.user!.email ?? '').toLowerCase()
  // a new email decides where reset links go: only the owner, who knows the password, may change it
  if (changed) {
    const row = findUserForLogin(req.user!.username)!
    if (!verifyPassword(String(b.password ?? ''), row.password_hash))
      return void res.status(400).json(bad('ইমেইল বদলাতে বর্তমান পাসওয়ার্ড দিন', 'bad_password'))
  }
  db.prepare(`UPDATE users SET name = ?, phone = ?, email = ?${changed ? ', email_verified = 0' : ''} WHERE id = ?`).run(name, phone, email, req.user!.id)
  if (changed && req.user!.email) notifyEmailChanged({ name: req.user!.name, email: req.user!.email }, email)
  if (changed && email && mailReady()) void sendCode(req.user!.id, siteUrl(req)).catch((e) => console.error('code mail failed:', (e as Error).message))
  res.json({ user: toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow) })
})

// ---------- email check: a 6-digit code sent to the address ----------
/** How long the one-click link in the mail works (the 6-digit code works 15 minutes). */
export const LINK_MS = 24 * 3600_000
async function sendCode(userId: number, site: string | null) {
  const u = db.prepare('SELECT name, email FROM users WHERE id = ?').get(userId) as { name: string; email: string } | undefined
  if (!u?.email) throw new Error('no email')
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  // the link carries a long random token (only its hash is kept); after # so it never reaches server logs
  const token = site ? randomBytes(32).toString('base64url') : ''
  const now = Date.now()
  db.prepare('INSERT OR REPLACE INTO email_codes(user_id, email, code_hash, expires_at, tries, link_hash, link_expires_at) VALUES(?, ?, ?, ?, 0, ?, ?)')
    .run(userId, u.email.toLowerCase(), sha(userId + ':' + code), now + 15 * 60_000, token ? sha(token) : null, token ? now + LINK_MS : 0)
  const m = codeMail(u.name, code, token ? `${site}/#/verify-email/${token}` : undefined)
  await sendMail(u.email, `${code} — ${getSetting('mail_from') || 'QuestionLens'} verification code · যাচাই কোড`, m.text, m.html)
}

account.post('/me/email/send', requireUser, async (req, res) => {
  const u = req.user!
  if (!u.email) return void res.status(400).json(bad('আগে অ্যাকাউন্টে ইমেইল দিন'))
  if (u.emailVerified) return void res.json({ ok: true, verified: true })
  if (!mailReady()) return void res.status(503).json(bad('ইমেইল পাঠানো এখনো চালু হয়নি — অ্যাডমিনের সাথে যোগাযোগ করুন', 'mail_off'))
  if (tooMany(`code|${u.id}`, 1, 60_000) || tooMany(`code-h|${u.id}`, 5, 3600_000)) return void res.status(429).json(bad('একটু পরে আবার কোড চান (প্রতি মিনিটে একবার, ঘণ্টায় ৫ বার)', 'too_many'))
  try { await sendCode(u.id, siteUrl(req)) } catch (e) {
    console.error('code mail failed:', (e as Error).message)
    return void res.status(502).json(bad('ইমেইল পাঠানো যায়নি — ঠিকানা ঠিক আছে কিনা দেখুন, বা পরে চেষ্টা করুন', 'mail_failed'))
  }
  res.json({ ok: true })
})

account.post('/me/email/verify', requireUser, (req, res) => {
  const u = req.user!
  const code = String(req.body?.code ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '')
  const row = db.prepare('SELECT * FROM email_codes WHERE user_id = ?').get(u.id) as { email: string; code_hash: string; expires_at: number; tries: number } | undefined
  if (!row || row.expires_at < Date.now() || row.email !== String(u.email ?? '').toLowerCase()) return void res.status(400).json(bad('কোডের মেয়াদ শেষ — নতুন কোড চান', 'code_expired'))
  if (row.tries >= 5) return void res.status(400).json(bad('অনেকবার ভুল কোড দেওয়া হয়েছে — নতুন কোড চান', 'code_expired'))
  if (sha(u.id + ':' + code) !== row.code_hash) {
    db.prepare('UPDATE email_codes SET tries = tries + 1 WHERE user_id = ?').run(u.id)
    return void res.status(400).json(bad('কোড মেলেনি — ইমেইলের ৬ সংখ্যার কোডটি আবার দেখে লিখুন', 'bad_code'))
  }
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(u.id)
  // the code is used up; the mail's button still says "confirmed" until it runs out
  db.prepare('UPDATE email_codes SET expires_at = 0 WHERE user_id = ?').run(u.id)
  res.json({ user: toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id) as unknown as UserRow) })
})

/**
 * The "Verify email" button in the mail. Works without logging in (the mail may be opened on a phone),
 * because only the owner of the inbox has the token. The page posts it (a mail scanner that only
 * fetches links never verifies anything). It works 24 hours and only for the address it was sent to;
 * pressed again it only confirms that same address again.
 */
account.post('/email/verify-link', (req, res) => {
  const token = String(req.body?.token ?? '')
  const row = /^[\w-]{40,64}$/.test(token)
    ? db.prepare('SELECT user_id, email, link_expires_at FROM email_codes WHERE link_hash = ?').get(sha(token)) as { user_id: number; email: string; link_expires_at: number } | undefined
    : undefined
  const u = row && db.prepare('SELECT id, email, email_verified FROM users WHERE id = ? AND active = 1').get(row.user_id) as { id: number; email: string; email_verified: number } | undefined
  if (!row || !u || row.link_expires_at < Date.now() || row.email !== String(u.email ?? '').toLowerCase())
    return void res.status(400).json(bad('লিংকটি আর কাজ করছে না — সাইটে লগইন করে নতুন কোড চান', 'link_expired'))
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(u.id)
  // the code is used up; pressing the button again (or after the code) only says "confirmed" again
  db.prepare('UPDATE email_codes SET expires_at = 0 WHERE user_id = ?').run(u.id)
  res.json({ ok: true, email: u.email })
})

account.put('/me/auto-share', requireUser, (req, res) => {
  db.prepare('UPDATE users SET auto_share = ? WHERE id = ?').run(req.body?.on ? 1 : 0, req.user!.id)
  res.json({ ok: true })
})

account.post('/me/logout-all', requireUser, (req, res) => {
  endSessions(req.user!.id, sessionToken(req))
  res.json({ ok: true })
})

/** Deleting an account keeps its questions: they go to the admin, shared with everyone. */
account.post('/me/delete', requireUser, (req, res) => {
  const me = findUserForLogin(req.user!.username)!
  if (!verifyPassword(String(req.body?.password ?? ''), me.password_hash)) return void res.status(400).json({ error: 'bad_password' })
  if (me.role === 'admin') return void res.status(400).json(bad('অ্যাডমিন অ্যাকাউন্ট এখান থেকে মোছা যায় না', 'admin'))
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1").get() as { id: number } | undefined
  if (!admin) return void res.status(500).json({ error: 'server' })
  db.exec('BEGIN')
  try {
    // ids are unique across the bank, so moving the rows cannot collide
    // questions the teacher kept private stay private
    db.prepare('UPDATE questions SET owner_id = ? WHERE owner_id = ?').run(admin.id, me.id)
    db.prepare('DELETE FROM users WHERE id = ?').run(me.id) // papers, profile, sessions and requests go with it
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  res.clearCookie('ql_session', { path: '/' })
  res.json({ ok: true })
})

// ---------- plan and subscription ----------
interface SubRow { id: number; kind: string; item_name: string; credits: number; months: number; amount: string; method: string; sender: string; trx_id: string; status: string; note: string; created_at: number; decided_at: number | null }
const subOut = (r: SubRow) => ({ id: r.id, kind: r.kind, itemName: r.item_name, credits: r.credits, months: r.months, amount: r.amount, method: r.method, sender: r.sender, trxId: r.trx_id, status: r.status, note: r.note, createdAt: r.created_at, decidedAt: r.decided_at })

account.get('/me/plan', requireUser, (req, res) => {
  const u = req.user!
  const papers = (db.prepare('SELECT COUNT(*) n FROM papers WHERE owner_id = ?').get(u.id) as { n: number }).n
  const requests = (db.prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(u.id) as unknown as SubRow[]).map(subOut)
  const req2 = db.prepare('SELECT limit_request, limit_request_at FROM users WHERE id = ?').get(u.id) as { limit_request: string; limit_request_at: number | null }
  res.json({ limitRequest: req2.limit_request_at ? { note: req2.limit_request, at: req2.limit_request_at } : null, plan: u.plan, planKind: u.planKind, until: u.planUntil, limits: limitsFor(u.id), free: ownLimits(u.id), used: { ...usedToday(u.id), papers }, prices: prices(), payment: paymentInfo(), requests,
    packages: packages(), creditPacks: creditPacks(), credits: creditsOf(u.id), package: activePackage(u.id),
    creditRate: creditRate(), creditMin: creditMinTaka(), creditMax: CUSTOM_MAX_TAKA, sharePerCredit: shareRunsPerCredit(), share: u.role === 'admin' ? null : shareProgress(u.id) })
})

// ---------- one-time notices (e.g. payment approved) ----------
account.get('/me/notices', requireUser, (req, res) => { res.json(unseenNotices(req.user!.id)) })
account.post('/me/notices/:id/seen', requireUser, (req, res) => {
  if (!markNoticeSeen(req.user!.id, Number(req.params.id))) return void res.status(404).json({ error: 'not_found' })
  res.json({ ok: true })
})

/** A free teacher asks the admin for a higher free limit (one open request at a time). */
account.post('/me/limit-request', requireUser, (req, res) => {
  const note = clean(req.body?.note, 300)
  if (!note) return void res.status(400).json(bad('কেন বেশি লিমিট দরকার, সংক্ষেপে লিখুন'))
  db.prepare('UPDATE users SET limit_request = ?, limit_request_at = ? WHERE id = ?').run(note, Date.now(), req.user!.id)
  res.json({ ok: true })
})

account.post('/me/subscribe', requireUser, (req, res) => {
  const u = req.user!
  const kind = ['package', 'credits'].includes(String(req.body?.kind)) ? String(req.body.kind) : 'unlimited'
  const months = kind === 'credits' ? 0 : Number(req.body?.months), method = String(req.body?.method ?? '')
  const trx = clean(req.body?.trxId, 30).toUpperCase(), sender = lastFour(req.body?.sender)
  // what is bought, as it is now (the admin may change prices or names later)
  let item = '', itemName = '', credits = 0, amount = prices()[String(months)] ?? ''
  if (kind === 'package') {
    const p = packages().find((x) => x.id === String(req.body?.item))
    if (!p) return void res.status(400).json(bad('প্যাকেজ বাছাই করুন'))
    item = p.id; itemName = p.name; amount = p.prices[String(months)] ?? ''
  } else if (kind === 'credits' && String(req.body?.item) === 'custom') {
    // the teacher's own amount: the credits are worked out here from the taka, never taken from the browser
    const min = creditMinTaka(), c = takaToCredits(req.body?.amount, creditRate(), min)
    if (!c) return void res.status(400).json(bad(`৳${bn(min)} থেকে ৳${bn(CUSTOM_MAX_TAKA)} এর মধ্যে টাকার পরিমাণ লিখুন`))
    item = 'custom'; itemName = 'নিজের মতো'; credits = c.credits; amount = String(c.taka)
  } else if (kind === 'credits') {
    const c = creditPacks().find((x) => x.id === String(req.body?.item))
    if (!c || !c.price) return void res.status(400).json(bad('ক্রেডিট প্যাক বাছাই করুন'))
    item = c.id; credits = c.credits; amount = c.price
  }
  if (kind !== 'credits' && !PLAN_MONTHS.includes(months as 1)) return void res.status(400).json(bad('প্ল্যান বাছাই করুন'))
  if (!amount) return void res.status(400).json(bad('এর দাম এখনো ঠিক হয়নি — পরে আবার চেষ্টা করুন'))
  // a running package is extended, not swapped: buying another one would throw away paid time
  const run = activePackage(u.id)
  if (kind === 'package' && run && run.id !== item) return void res.status(409).json(bad(`আপনার "${run.name}" প্যাকেজ এখনো চলছে — মেয়াদ শেষ হলে অন্য প্যাকেজ নিন, বা এটির মেয়াদ বাড়ান`, 'package_running'))
  if (!['bkash', 'nagad', 'upay'].includes(method) || !(paymentInfo() as Record<string, string>)[method]) return void res.status(400).json(bad('পেমেন্টের মাধ্যম বাছাই করুন'))
  if (!sender) return void res.status(400).json(bad('যে নম্বর থেকে টাকা পাঠিয়েছেন তার শেষ ৪ সংখ্যা দিন'))
  if (!/^[A-Z0-9]{6,30}$/.test(trx)) return void res.status(400).json(bad('ট্রানজেকশন আইডি (TrxID) সঠিকভাবে দিন'))
  if (db.prepare("SELECT 1 FROM subscriptions WHERE user_id = ? AND status = 'pending'").get(u.id)) return void res.status(409).json(bad('আগের অনুরোধটি এখনো যাচাই হচ্ছে — অনুমোদনের পর নতুন অনুরোধ দিন', 'pending'))
  // a TrxID is used once, for ever. The one exception: the same teacher sends it again after the admin rejected it
  // (rejected by mistake, or not found yet), as long as it was never approved and is not waiting.
  const used = db.prepare('SELECT user_id FROM trx_used WHERE trx_id = ?').get(trx) as { user_id: number | null } | undefined
  const again = used && used.user_id === u.id && !db.prepare("SELECT 1 FROM subscriptions WHERE trx_id = ? AND status != 'rejected'").get(trx)
  if (used && !again) return void res.status(409).json(bad('এই TrxID আগেই জমা দেওয়া হয়েছে', 'duplicate'))
  db.prepare('INSERT INTO subscriptions(user_id, username, kind, item, item_name, credits, months, amount, method, sender, trx_id, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(u.id, u.username, kind, item, itemName, credits, months, amount, method, sender, trx, Date.now())
  db.prepare('INSERT OR IGNORE INTO trx_used(trx_id, user_id, username, created_at) VALUES(?, ?, ?, ?)').run(trx, u.id, u.username, Date.now())
  res.json({ ok: true })
})
