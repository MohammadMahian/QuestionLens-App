// Setup, login, profile, question bank, papers, taxonomy (read).
import { Router } from 'express'
import { notifyPasswordChanged } from '../mail.ts'
import { db, getSetting, sampleKey } from '../db.ts'
import {
  hashPassword, verifyPassword, createSession, destroySession, requireUser, findUserForLogin, toUser,
  loginBlocked, noteLoginFail, clearLoginFails, endSessions, sessionToken, isSecure, verifyDummyAsync, verifyPasswordAsync, type UserRow,
} from '../auth.ts'
import { twoFaEnabled, startPending, finishPending, bindOf } from '../twofa.ts'
import { audit, alertAdmins, isNewAdminIp } from '../audit.ts'
import { canSavePaper, activePackage, limitsFor, bn, rewardSharedRuns } from '../plan.ts'
import { noteQuality } from '../ai/health.ts'
import { stemHash } from './ai.ts'
import { bankRows, filtersOf, pageOf, type QRow } from '../bankQuery.ts'
import type { Question, TaxonomyItem } from '../../shared/types.ts'

export const core = Router()

const userCount = () => (db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n

// ---------- setup / auth ----------
core.get('/setup', (_req, res) => { res.json({ needsSetup: userCount() === 0 }) })

core.post('/setup', (req, res) => {
  if (userCount() > 0) return void res.status(409).json({ error: 'already_setup' })
  const { username, password, name } = req.body ?? {}
  if (!username || !password || String(password).length < 6) return void res.status(400).json({ error: 'invalid' })
  const r = db.prepare('INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, ?, ?, ?, ?)')
    .run(String(username).trim(), String(name || username).trim(), hashPassword(String(password)), 'admin', Date.now())
  createSession(res, Number(r.lastInsertRowid), isSecure(req))
  res.json({ ok: true })
})

// password checks still running per account: the throttle only counts a failure once its check ends, so without
// this cap many guesses sent at the same moment would all slip past loginBlocked before any was counted
const checking = new Map<string, number>()

core.post('/login', async (req, res) => {
  const { username, password } = req.body ?? {}
  const name = String(username ?? '').toLowerCase().slice(0, 120)
  const key = `${name}|${req.ip}`, acct = `acct|${name}`
  if (loginBlocked(key) || loginBlocked(acct)) return void res.status(429).json({ error: 'too_many' })
  const row = findUserForLogin(String(username ?? '').slice(0, 120))
  if ((checking.get(acct) ?? 0) >= 3) return void res.status(429).json({ error: 'too_many' })
  checking.set(acct, (checking.get(acct) ?? 0) + 1)
  let ok: boolean
  try {
    // the password hashing runs off the main thread, so a rush of logins does not slow the rest of the site
    if (!row) await verifyDummyAsync(String(password ?? ''))
    ok = !!row && !!row.active && await verifyPasswordAsync(String(password ?? ''), row.password_hash)
  } finally {
    const n = (checking.get(acct) ?? 1) - 1
    if (n > 0) checking.set(acct, n); else checking.delete(acct)
  }
  if (!row || !ok) {
    noteLoginFail(key); noteLoginFail(acct)
    if (row?.role === 'admin') audit({ adminId: row.id, ip: req.ip ?? '' }, 'login_fail', row.id)
    return void res.status(401).json({ error: 'bad_login' })
  }
  clearLoginFails(key)
  // an admin with an authenticator app: the right password only opens the code step, not a session
  if (row.role === 'admin' && twoFaEnabled(row.id)) return void res.json({ need2fa: true, token: startPending(row.id, bindOf(req)) })
  createSession(res, row.id, isSecure(req), false, sessionToken(req))
  if (row.role === 'admin') adminLoggedIn(row, req.ip ?? '', req.headers['user-agent'])
  res.json({ user: toUser(row) })
})

// the code step: the token from /login (5 minutes, once, 5 tries) and the app's code or a recovery code
core.post('/login/2fa', (req, res) => {
  const b = req.body ?? {}
  const r = finishPending(b.token, bindOf(req), { code: b.code, recoveryCode: b.recoveryCode })
  if (!r.ok) {
    if (r.error === 'locked') return void res.status(429).json({ error: 'too_many', message: 'অনেকবার ভুল কোড হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।' })
    if (r.error === 'expired') return void res.status(401).json({ error: '2fa_expired', message: 'সময় শেষ — আবার পাসওয়ার্ড দিয়ে লগইন করুন।' })
    audit({ adminId: null, ip: req.ip ?? '' }, 'login_2fa_fail', '', { reason: r.error })
    return void res.status(401).json({ error: 'bad_code', message: 'কোডটি ঠিক নয়। অ্যাপে এখন যে কোড দেখাচ্ছে সেটি দিন।' })
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(r.userId) as UserRow | undefined
  if (!row) return void res.status(401).json({ error: 'bad_login' })
  createSession(res, row.id, isSecure(req), true, sessionToken(req))
  adminLoggedIn(row, req.ip ?? '', req.headers['user-agent'])
  res.json({ user: toUser(row) })
})

/** An admin is in: written to the audit log, and every admin is emailed when it is from an address never seen before. */
function adminLoggedIn(row: UserRow, ip: string, agent: string | undefined) {
  const fresh = isNewAdminIp(row.id, ip)
  audit({ adminId: row.id, ip }, 'login_ok', row.id, { agent: String(agent ?? '').slice(0, 160), newIp: fresh })
  if (fresh) alertAdmins('Admin login from a new address · নতুন ঠিকানা থেকে অ্যাডমিন লগইন', [
    `Admin "${row.username}" logged in from a new address: ${ip} (${String(agent ?? '').slice(0, 120)}) at ${new Date().toISOString()}.`,
    `অ্যাডমিন "${row.username}" নতুন একটি ঠিকানা থেকে লগইন করেছেন: ${ip}।`,
  ])
}

core.post('/logout', (req, res) => { destroySession(req, res); res.json({ ok: true }) })

core.get('/me', (req, res) => { res.json({ user: req.user ?? null }) })

core.post('/me/password', requireUser, (req, res) => {
  const { current, next } = req.body ?? {}
  const row = findUserForLogin(req.user!.username)!
  // someone holding a stolen session must not be able to guess the current password
  const key = `pw|${row.id}`
  if (loginBlocked(key)) return void res.status(429).json({ error: 'too_many', message: 'অনেকবার ভুল পাসওয়ার্ড হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।' })
  if (!verifyPassword(String(current ?? ''), row.password_hash)) { noteLoginFail(key); return void res.status(400).json({ error: 'bad_password' }) }
  clearLoginFails(key)
  if (String(next ?? '').length < 6) return void res.status(400).json({ error: 'short' })
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(next)), row.id)
  endSessions(row.id, sessionToken(req)) // other devices must log in with the new password
  notifyPasswordChanged(row)
  res.json({ ok: true })
})

// Institution profile (name, address, logo) reused in every paper.
core.get('/profile', requireUser, (req, res) => {
  const row = db.prepare('SELECT data FROM profiles WHERE user_id = ?').get(req.user!.id) as { data: string } | undefined
  res.json(row ? JSON.parse(row.data) : {})
})
core.put('/profile', requireUser, (req, res) => {
  // only the paper header fields; a logo is a small raster picture
  const b = req.body ?? {}
  const logo = String(b.logo ?? '')
  if (logo && (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 700_000))
    return void res.status(400).json({ error: 'invalid', message: 'লোগো PNG/JPG ছবি হতে হবে, ৫০০ KB-এর কম' })
  const data: Record<string, string> = {}
  for (const k of ['institution', 'address', 'logo'] as const) if (b[k] !== undefined) data[k] = k === 'logo' ? logo : String(b[k]).slice(0, 300)
  req.body = data
  db.prepare('INSERT INTO profiles(user_id, data) VALUES(?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data')
    .run(req.user!.id, JSON.stringify(req.body ?? {}))
  res.json({ ok: true })
})

// ---------- taxonomy ----------
core.get('/taxonomy', requireUser, (_req, res) => {
  const rows = db.prepare('SELECT * FROM taxonomy ORDER BY kind, sort, id').all() as { id: number; kind: TaxonomyItem['kind']; name: string; parent_id: number | null; mixed: number; sort: number }[]
  res.json(rows.map((r): TaxonomyItem => ({ id: r.id, kind: r.kind, name: r.name, parentId: r.parent_id, mixed: !!r.mixed, sort: r.sort })))
})

// ---------- question bank ----------
const rowToQ = (r: QRow) => ({ ...(JSON.parse(r.data) as Question), ownerId: r.owner_id, ownerName: r.owner_name, shared: !!r.shared })

core.get('/questions', requireUser, (req, res) => {
  // bank: the teacher's own questions (not the shared ones they removed) plus every question other teachers shared
  const s = String(req.query.scope ?? '')
  const scope = s === 'shared' || s === 'mine' || s === 'bank' ? s : s === 'all' && req.user!.role === 'admin' ? 'all' : 'bank'
  // the bank page asks a page at a time (limit/offset) with its filters and search done here; without
  // limit/offset the answer is the whole list as before (the auto paper picker and the admin page use that)
  const page = pageOf(req.query)
  const { rows, total } = bankRows(db, scope, req.user!.id, filtersOf(req.query), page)
  res.json(page ? { items: rows.map(rowToQ), total } : rows.map(rowToQ))
})

const TYPES = new Set(['mcq', 'cq', 'short', 'broad', 'fill', 'tf'])
/** A question from the browser, made safe to store: a known type, an id, a meta object and lists where lists belong. */
function cleanQuestion(q: unknown): Question | null {
  const x = q as Question | null
  if (!x || typeof x !== 'object' || !x.id || !TYPES.has(String(x.type))) return null
  const m = (x.meta && typeof x.meta === 'object' ? x.meta : {}) as Partial<Question['meta']>
  return { ...x, ...(x.style ? { style: String(x.style).slice(0, 40) } : {}), ...(x.aiRun ? { aiRun: String(x.aiRun).slice(0, 40) } : {}), id: String(x.id).slice(0, 80), stem: String(x.stem ?? ''), items: Array.isArray(x.items) ? x.items : [],
    meta: { ...m, className: String(m.className ?? ''), subject: String(m.subject ?? ''), chapter: String(m.chapter ?? '') } as Question['meta'] }
}

core.post('/questions', requireUser, (req, res) => {
  // rows that are not questions (a broken import) are skipped, not allowed to fail the whole batch
  const list = (Array.isArray(req.body?.questions) ? req.body.questions : []).map(cleanQuestion).filter(Boolean) as Question[]
  // new questions are shared by default; the teacher can turn that off in the account page
  const shared = (req.body?.shared ?? req.user!.autoShare) ? 1 : 0
  const ins = db.prepare(`INSERT INTO questions(id, owner_id, shared, data, class_name, subject, type, created_at, updated_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data, shared = MAX(questions.shared, excluded.shared), hidden = 0, class_name = excluded.class_name, subject = excluded.subject, type = excluded.type, updated_at = excluded.updated_at
    WHERE questions.owner_id = excluded.owner_id`)
  // Self-learning (admin can switch it off): an AI question saved without any change becomes a sample of
  // good work. A teacher's fix waits for the admin (it goes into every teacher's prompts), unless the admin made it.
  // Only questions the AI really wrote here count: the "AI original" the browser sends must match one.
  const autoLearn = getSetting('auto_learn') !== '0'
  const corr = db.prepare('INSERT INTO memory_corrections(user_id, before, after, subject, type, status, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)')
  const sample = db.prepare("INSERT OR IGNORE INTO memory_examples(question, subject, type, note, created_at, qkey) VALUES(?, ?, ?, 'নিজে শেখা: শিক্ষক অপরিবর্তিত রেখে সংরক্ষণ করেছেন', ?, ?)")
  const known = db.prepare('SELECT data FROM questions WHERE id = ?')
  // auto: AI questions saved by themselves right after they are made; the teacher has not looked yet,
  // so nothing is learned now — the teacher's own first save later still counts
  const auto = !!req.body?.auto
  const now = Date.now()
  db.exec('BEGIN')
  try {
    for (const q of list) {
      if (!q?.id || !q.type) continue
      // Learn from corrections: an AI question the teacher changed before saving.
      // only the first save of an AI question counts: saving it again must not score or learn twice
      const row = known.get(q.id) as { data: string } | undefined
      const firstLook = !row || (JSON.parse(row.data) as { aiPending?: boolean }).aiPending
      let before: Question | null = null
      try { before = q.aiOriginal ? JSON.parse(q.aiOriginal) as Question : null } catch { before = null }
      const real = !!before?.stem && !!db.prepare('SELECT 1 FROM ai_outputs WHERE hash = ?').get(stemHash(String(before.stem)))
      if (before && real && firstLook && !auto) {
        const changed = before.stem !== q.stem || JSON.stringify((before.items ?? []).map((i) => i.text)) !== JSON.stringify((q.items ?? []).map((i) => i.text))
        noteQuality(q.source, changed ? 'edited' : 'kept')
        if (changed) corr.run(req.user!.id, String(q.aiOriginal), JSON.stringify({ ...q, aiOriginal: undefined }), q.meta.subject, q.type, autoLearn && req.user!.role === 'admin' ? 'kept' : 'pending', now)
        else if (autoLearn) sample.run(JSON.stringify({ ...q, aiOriginal: undefined }), q.meta.subject, q.type, now, sampleKey(q))
      }
      const clean = { ...q, aiOriginal: undefined, aiPending: auto && q.aiOriginal ? true : undefined, updatedAt: now }
      ins.run(q.id, req.user!.id, shared, JSON.stringify(clean), q.meta.className, q.meta.subject, q.type, q.createdAt || now, now)
    }
    // keep the self-learned samples from growing without limit: newest 300 stay
    if (autoLearn) db.prepare("DELETE FROM memory_examples WHERE note LIKE 'নিজে শেখা:%' AND id NOT IN (SELECT id FROM memory_examples WHERE note LIKE 'নিজে শেখা:%' ORDER BY id DESC LIMIT 300)").run()
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  // sharing AI questions earns credits (questions of 5 different AI uses = 1 credit)
  const rewarded = rewardSharedRuns(req.user!.id)
  res.json({ ok: true, count: list.length, rewarded })
})

core.put('/questions/:id', requireUser, (req, res) => {
  const q = cleanQuestion({ ...req.body, id: req.params.id }) as (Question & { shared?: boolean }) | null
  if (!q) return void res.status(400).json({ error: 'bad_request', message: 'প্রশ্নটি ঠিকমতো আসেনি' })
  // a question once shared stays shared
  const r = db.prepare(`UPDATE questions SET data = ?, shared = MAX(shared, ?), class_name = ?, subject = ?, type = ?, updated_at = ?
    WHERE id = ? AND (owner_id = ? OR ? = 'admin')`)
    .run(JSON.stringify({ ...q, shared: undefined, ownerId: undefined, ownerName: undefined, updatedAt: Date.now() }), q.shared ? 1 : 0, q.meta.className, q.meta.subject, q.type, Date.now(), String(req.params.id), req.user!.id, req.user!.role)
  const rewarded = r.changes ? rewardSharedRuns(req.user!.id) : 0
  res.json({ ok: r.changes > 0, rewarded })
})

core.post('/questions/delete', requireUser, (req, res) => {
  const ids = (req.body?.ids ?? []) as string[]
  // A shared question is never deleted: it only leaves its owner's list and stays in the bank for
  // everyone else. Questions that were never shared are deleted. The admin can still delete anything.
  const isAdmin = req.user!.role === 'admin'
  const del = db.prepare(`DELETE FROM questions WHERE id = ? AND (${isAdmin ? '1' : 'owner_id = ? AND shared = 0'}) RETURNING data`)
  const hide = db.prepare('UPDATE questions SET hidden = 1 WHERE id = ? AND owner_id = ? AND shared = 1 RETURNING data')
  let n = 0
  for (const id of ids) {
    const row = (isAdmin ? del.get(String(id)) : (del.get(String(id), req.user!.id) ?? hide.get(String(id), req.user!.id))) as { data: string } | undefined
    if (!row) continue
    n++
    // a deleted AI question counts against the model that wrote it
    try { noteQuality((JSON.parse(row.data) as Question).source, 'deleted') } catch { /* old row */ }
  }
  res.json({ ok: true, count: n })
})

core.post('/questions/share', requireUser, (req, res) => {
  const ids = (req.body?.ids ?? []) as string[]
  // sharing cannot be undone (shared questions belong to the whole bank); only the admin can unshare
  const on = req.body?.shared ? 1 : 0
  if (!on && req.user!.role !== 'admin') return void res.status(400).json({ error: 'bad_request', message: 'শেয়ার করা প্রশ্ন আর ব্যক্তিগত করা যায় না' })
  const up = db.prepare("UPDATE questions SET shared = ? WHERE id = ? AND (owner_id = ? OR ? = 'admin')")
  for (const id of ids) up.run(on, String(id), req.user!.id, req.user!.role)
  res.json({ ok: true, rewarded: on ? rewardSharedRuns(req.user!.id) : 0 })
})

// ---------- papers ----------
core.get('/papers', requireUser, (req, res) => {
  const rows = db.prepare('SELECT id, title, updated_at FROM papers WHERE owner_id = ? ORDER BY updated_at DESC').all(req.user!.id)
  res.json(rows)
})
core.get('/papers/:id', requireUser, (req, res) => {
  const row = db.prepare('SELECT data FROM papers WHERE id = ? AND owner_id = ?').get(String(req.params.id), req.user!.id) as { data: string } | undefined
  if (!row) return void res.status(404).json({ error: 'not_found' })
  res.json(JSON.parse(row.data))
})
core.put('/papers/:id', requireUser, (req, res) => {
  if (!canSavePaper(req.user!, String(req.params.id)))
    return void res.status(402).json({ error: 'plan_papers', message: `${activePackage(req.user!.id) ? 'আপনার প্যাকেজে' : 'ফ্রি প্ল্যানে'} সর্বোচ্চ ${bn(limitsFor(req.user!.id).papers)}টি প্রশ্নপত্র সংরক্ষণ করা যায়। আগের একটি মুছুন, অথবা সাবস্ক্রিপশন পাতা থেকে প্যাকেজ নিন।` })
  const title = String(req.body?.title ?? 'প্রশ্নপত্র')
  db.prepare(`INSERT INTO papers(id, owner_id, title, data, updated_at) VALUES(?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, data = excluded.data, updated_at = excluded.updated_at WHERE papers.owner_id = excluded.owner_id`)
    .run(String(req.params.id), req.user!.id, title.slice(0, 200), JSON.stringify(req.body ?? {}), Date.now())
  // an id that belongs to another teacher is not overwritten: say so instead of pretending it was saved
  if (!db.prepare('SELECT 1 FROM papers WHERE id = ? AND owner_id = ?').get(String(req.params.id), req.user!.id)) return void res.status(409).json({ error: 'conflict' })
  res.json({ ok: true })
})
core.delete('/papers/:id', requireUser, (req, res) => {
  db.prepare('DELETE FROM papers WHERE id = ? AND owner_id = ?').run(String(req.params.id), req.user!.id)
  res.json({ ok: true })
})
