// Admin panel API: users, AI providers, taxonomy, memory, usage, stats.
import { Router } from 'express'
import { db, getSetting, sampleKey, setSetting } from '../db.ts'
import { requireUser, requireAdmin, hashPassword, encrypt, decrypt, verifyPasswordAsync, loginBlocked, noteLoginFail, clearLoginFails, endSessions, sessionToken } from '../auth.ts'
import { stepUpBlock, requireStepUp, twoFaStatus, beginSetup, enableTwoFa, disableTwoFa, checkCode, checkSecond, newRecoveryCodes, markVerified, twoFaLocked, noteTwoFaFail, clearTwoFaFails, STEP_UP_MS } from '../twofa.ts'
import { callAi, listModels, AiError, redactSecrets } from '../ai/providers.ts'
import { PROVIDER_CATEGORIES } from '../../shared/types.ts'
import type { ProviderInfo, MemoryRule, MemoryExample, MemoryCorrection, Question } from '../../shared/types.ts'
import { modelReport } from '../ai/health.ts'
import { aiLive } from './ai.ts'
import { extendPlan, extendPackage, addCredits, packages, retiredPackages, creditPacks, cleanPackages, cleanPacks, savePackages, startOfDay, asciiDigits, PLAN_MONTHS, creditRate, creditMinTaka, CUSTOM_MAX_TAKA, creditSettingsError, shareRunsPerCredit } from '../plan.ts'
import { mailReady, sendMail, testMail } from '../mail.ts'
import { baseUrlProblem } from '../netguard.ts'
import { audit, alertAdmins, listAudit, auditActions } from '../audit.ts'
import { spendState, SPEND_CAP_MAX } from '../spend.ts'
import { greetApproved } from '../notices.ts'

export const admin = Router()
admin.use(requireUser, requireAdmin)

const now = () => Date.now()
const fail = (res: import('express').Response, code: string, status = 400) => void res.status(status).json({ error: code })
/** Sensitive actions (keys, money, admin accounts) need a 2FA code from the last 10 minutes; false = refused and answered. */
function stepUpOk(req: import('express').Request, res: import('express').Response): boolean {
  const block = stepUpBlock(req.user!.id, req.twoFaAt)
  if (block) res.status(403).json(block)
  return !block
}

// ---------- two-factor sign-in (authenticator app) ----------
admin.get('/2fa', (req, res) => {
  const at = req.twoFaAt ?? 0
  res.set('Cache-Control', 'no-store').json({ ...twoFaStatus(req.user!.id), verifiedUntil: at && at + STEP_UP_MS > now() ? at + STEP_UP_MS : null })
})

/** The current password again (someone at an unlocked computer must not set up their own phone); throttled like login. */
async function passwordOk(req: import('express').Request, res: import('express').Response): Promise<boolean> {
  const key = `pw|${req.user!.id}`
  if (loginBlocked(key)) { res.status(429).json({ error: 'too_many', message: 'অনেকবার ভুল পাসওয়ার্ড হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।' }); return false }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string }
  if (!(await verifyPasswordAsync(String(req.body?.password ?? ''), row.password_hash))) { noteLoginFail(key); fail(res, 'bad_password'); return false }
  clearLoginFails(key)
  return true
}
/** A code check that counts wrong codes toward the 15-minute lock. */
function codeOk(req: import('express').Request, res: import('express').Response, recoveryAllowed: boolean): boolean {
  const id = req.user!.id
  if (twoFaLocked(id)) { res.status(429).json({ error: 'too_many', message: 'অনেকবার ভুল কোড হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।' }); return false }
  const b = req.body ?? {}
  const ok = recoveryAllowed ? checkSecond(id, { code: b.code, recoveryCode: b.recoveryCode }) : checkCode(id, b.code)
  if (!ok) { noteTwoFaFail(id); audit(req, '2fa_fail', id); res.status(400).json({ error: 'bad_code', message: 'কোডটি ঠিক নয়। অ্যাপে এখন যে কোড দেখাচ্ছে সেটি দিন।' }); return false }
  clearTwoFaFails(id)
  return true
}

// setting up is always allowed (it is how an admin meets the "2FA required" rule); the secret is shown once
admin.post('/2fa/setup', async (req, res) => {
  if (!(await passwordOk(req, res))) return
  const s = beginSetup(req.user!.id)
  if (!s) return void res.status(409).json({ error: 'already_on', message: 'দুই-ধাপের যাচাই আগেই চালু আছে' })
  audit(req, '2fa_setup', req.user!.id)
  res.set('Cache-Control', 'no-store').json(s)
})
admin.post('/2fa/enable', (req, res) => {
  const id = req.user!.id
  if (twoFaLocked(id)) return void res.status(429).json({ error: 'too_many', message: 'অনেকবার ভুল কোড হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।' })
  const codes = enableTwoFa(id, req.body?.code)
  if (!codes) { noteTwoFaFail(id); return void res.status(400).json({ error: 'bad_code', message: 'কোডটি মেলেনি। অ্যাপে এখন যে কোড দেখাচ্ছে সেটি দিন (ফোনের সময় ঠিক আছে কিনা দেখুন)।' }) }
  clearTwoFaFails(id)
  const token = sessionToken(req)
  markVerified(token)
  endSessions(id, token) // other devices must log in again, now with the code
  audit(req, '2fa_enable', id)
  alertAdmins('Two-step sign-in turned on · দুই-ধাপের যাচাই চালু হয়েছে', [`Admin "${req.user!.username}" turned on two-step sign-in from ${req.ip ?? '?'}.`, `অ্যাডমিন "${req.user!.username}" দুই-ধাপের যাচাই চালু করেছেন (${req.ip ?? '?'})।`])
  res.set('Cache-Control', 'no-store').json({ codes })
})
/** Step-up: a fresh code makes sensitive actions work for the next 10 minutes of this session. */
admin.post('/2fa/verify', (req, res) => {
  if (!codeOk(req, res, true)) return
  markVerified(sessionToken(req))
  res.json({ ok: true, verifiedUntil: now() + STEP_UP_MS })
})
admin.post('/2fa/disable', async (req, res) => {
  if (!(await passwordOk(req, res))) return
  if (!codeOk(req, res, true)) return
  const token = sessionToken(req)
  disableTwoFa(req.user!.id)
  db.prepare('UPDATE sessions SET totp_verified_at = NULL WHERE token = ?').run(token ?? '')
  endSessions(req.user!.id, token)
  audit(req, '2fa_disable', req.user!.id)
  alertAdmins('Two-step sign-in turned OFF · দুই-ধাপের যাচাই বন্ধ করা হয়েছে', [`Admin "${req.user!.username}" turned off two-step sign-in from ${req.ip ?? '?'}.`, `অ্যাডমিন "${req.user!.username}" দুই-ধাপের যাচাই বন্ধ করেছেন (${req.ip ?? '?'})।`])
  res.json({ ok: true })
})
admin.post('/2fa/recovery-codes', (req, res) => {
  if (!twoFaStatus(req.user!.id).enabled) return void res.status(409).json({ error: '2fa_off' })
  // only the app's code: a recovery code must not be able to mint new ones
  if (!codeOk(req, res, false)) return
  markVerified(sessionToken(req))
  audit(req, '2fa_recovery_codes', req.user!.id)
  res.set('Cache-Control', 'no-store').json({ codes: newRecoveryCodes(req.user!.id) })
})

// ---------- users ----------
admin.get('/users', (_req, res) => {
  const rows = db.prepare(`SELECT u.id, u.username, u.name, u.role, u.active, u.daily_ai_limit, u.created_at, u.phone, u.email, u.plan_kind, u.plan_until, u.free_ai, u.free_images, u.free_papers, u.limit_request, u.limit_request_at, u.package_id, u.package_until, u.credits,
      (SELECT COUNT(*) FROM questions q WHERE q.owner_id = u.id) questions,
      (SELECT COUNT(DISTINCT COALESCE(a.job, 'r' || a.id)) FROM ai_usage a WHERE a.user_id = u.id AND a.ok = 1 AND a.created_at >= ?) ai_today,
      (SELECT COUNT(*) FROM ai_usage a WHERE a.user_id = u.id AND a.ok = 1) ai_total
    FROM users u ORDER BY u.id`).all(startOfDay()) as Record<string, number | string>[]
  const names = new Map([...packages(), ...retiredPackages()].map((p) => [p.id, p.name]))
  res.json(rows.map((r) => ({ id: r.id, username: r.username, name: r.name, role: r.role, active: !!r.active, dailyAiLimit: r.daily_ai_limit, createdAt: r.created_at, questions: r.questions, aiToday: r.ai_today, aiTotal: r.ai_total, phone: r.phone, email: r.email, planKind: r.plan_kind, planUntil: r.plan_until, freeAi: r.free_ai, freeImages: r.free_images, freePapers: r.free_papers, limitRequest: r.limit_request_at ? { note: r.limit_request, at: r.limit_request_at } : null,
    packageId: r.package_id ?? null, packageName: r.package_id ? names.get(String(r.package_id)) ?? String(r.package_id) : null, packageUntil: r.package_until ?? null, credits: r.credits ?? 0 })))
})

/** A teacher's daily AI limit: empty means the site default, 0 means no limit, never negative. */
const limitOf = (v: unknown) => (v === null || v === undefined || v === '' ? null : Math.max(0, Math.floor(Number(v)) || 0))
/** Plan fields from the admin's form: kind and, for a paid plan, its end date (ms). */
function planOfBody(b: Record<string, unknown>): { kind: string; until: number | null } | null {
  if (b.planKind === undefined) return null
  const kind = ['free', 'paid', 'unlimited'].includes(String(b.planKind)) ? String(b.planKind) : 'free'
  const until = kind === 'paid' ? Number(b.planUntil) || null : null
  return { kind, until }
}

admin.post('/users', (req, res) => {
  const { username, name, password, role, dailyAiLimit } = req.body ?? {}
  if (!String(username ?? '').trim()) return fail(res, 'username_required')
  if (String(password ?? '').length < 6) return fail(res, 'short')
  if (role === 'admin' && !stepUpOk(req, res)) return
  try {
    const r = db.prepare('INSERT INTO users(username, name, password_hash, role, daily_ai_limit, created_at) VALUES(?, ?, ?, ?, ?, ?)')
      .run(String(username).trim(), String(name || username).trim(), hashPassword(String(password)), role === 'admin' ? 'admin' : 'teacher', limitOf(dailyAiLimit), now())
    const plan = planOfBody(req.body ?? {})
    if (plan) db.prepare('UPDATE users SET plan_kind = ?, plan_until = ? WHERE id = ?').run(plan.kind, plan.until, Number(r.lastInsertRowid))
    else db.prepare("UPDATE users SET plan_kind = 'unlimited' WHERE id = ?").run(Number(r.lastInsertRowid))
    audit(req, 'user_create', Number(r.lastInsertRowid), { username: String(username).trim(), role: role === 'admin' ? 'admin' : 'teacher', plan: plan?.kind ?? 'unlimited', dailyAiLimit: limitOf(dailyAiLimit) })
    res.json({ id: Number(r.lastInsertRowid) })
  } catch { fail(res, 'username_taken', 409) }
})

admin.put('/users/:id', (req, res) => {
  const id = Number(req.params.id)
  const { name, role, active, dailyAiLimit, password } = req.body ?? {}
  if (id === req.user!.id && (active === false || role === 'teacher')) return fail(res, 'self')
  // check everything before writing anything
  if (password && String(password).length < 6) return fail(res, 'short')
  if (name !== undefined && !String(name).trim()) return fail(res, 'name_required')
  if (role !== undefined && role !== 'admin' && role !== 'teacher') return fail(res, 'invalid')
  const cur = db.prepare('SELECT role, plan_kind, plan_until, package_id, package_until, credits FROM users WHERE id = ?').get(id) as
    { role: string; plan_kind: string; plan_until: number | null; package_id: string | null; package_until: number | null; credits: number } | undefined
  if (!cur) return fail(res, 'not_found', 404)
  // package and credits: the admin can correct a wrong approval or give some back
  const pkg = req.body?.packageId
  if (pkg !== undefined && pkg !== null && pkg !== '' && ![...packages(), ...retiredPackages()].some((p) => p.id === pkg)) return fail(res, 'invalid')
  // a fresh 2FA code for: any change to an admin account, a role change, or giving plans, packages or credits
  const plan0 = planOfBody(req.body ?? {})
  const roleChange = role !== undefined && role !== cur.role
  const money = (plan0 && (plan0.kind !== cur.plan_kind || (plan0.until ?? null) !== (cur.plan_until ?? null)))
    || (pkg !== undefined && ((pkg || null) !== cur.package_id || (pkg && (Number(req.body?.packageUntil) || null) !== cur.package_until)))
    || (req.body?.credits !== undefined && Math.min(1_000_000, Math.max(0, Math.floor(Number(req.body.credits)) || 0)) !== cur.credits)
  if ((cur.role === 'admin' || roleChange || money) && !stepUpOk(req, res)) return
  db.prepare('UPDATE users SET name = COALESCE(?, name), role = COALESCE(?, role), active = COALESCE(?, active) WHERE id = ?')
    .run(name === undefined ? null : String(name).trim(), role ?? null, active === undefined ? null : active ? 1 : 0, id)
  // the teacher's own AI limit changes only when the admin sends it
  if (dailyAiLimit !== undefined) db.prepare('UPDATE users SET daily_ai_limit = ? WHERE id = ?').run(limitOf(dailyAiLimit), id)
  const plan = planOfBody(req.body ?? {})
  if (plan) db.prepare('UPDATE users SET plan_kind = ?, plan_until = ? WHERE id = ?').run(plan.kind, plan.until, id)
  // this teacher's own free limits (empty = the site's); saving them answers any open request
  if (req.body?.freeAi !== undefined)
    db.prepare("UPDATE users SET free_ai = ?, free_images = ?, free_papers = ?, limit_request = '', limit_request_at = NULL WHERE id = ?")
      .run(limitOf(req.body.freeAi), limitOf(req.body.freeImages), limitOf(req.body.freePapers), id)
  if (password) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(password)), id)
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  }
  if (pkg !== undefined) {
    const until = pkg ? Number(req.body?.packageUntil) || null : null
    db.prepare('UPDATE users SET package_id = ?, package_until = ? WHERE id = ?').run(pkg || null, pkg ? until : null, id)
  }
  if (req.body?.credits !== undefined) db.prepare('UPDATE users SET credits = ? WHERE id = ?').run(Math.min(1_000_000, Math.max(0, Math.floor(Number(req.body.credits)) || 0)), id)
  // a new role starts with a new login (an admin session is shorter and may need the 2FA step)
  if (active === false || roleChange) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  const b0 = req.body ?? {}
  audit(req, 'user_update', id, {
    ...(roleChange ? { role: { from: cur.role, to: role } } : {}), ...(active !== undefined ? { active: !!active } : {}),
    ...(plan ? { plan: { from: cur.plan_kind, to: plan.kind, until: plan.until } } : {}), ...(pkg !== undefined ? { package: { from: cur.package_id, to: pkg || null } } : {}),
    ...(b0.credits !== undefined ? { credits: { from: cur.credits, to: Math.min(1_000_000, Math.max(0, Math.floor(Number(b0.credits)) || 0)) } } : {}),
    ...(dailyAiLimit !== undefined ? { dailyAiLimit: limitOf(dailyAiLimit) } : {}), ...(b0.freeAi !== undefined ? { freeAi: limitOf(b0.freeAi), freeImages: limitOf(b0.freeImages), freePapers: limitOf(b0.freePapers) } : {}),
    ...(password ? { passwordReset: true } : {}), ...(name !== undefined ? { name: String(name).trim() } : {}),
  })
  res.json({ ok: true })
})

admin.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id)
  if (id === req.user!.id) return fail(res, 'self')
  if ((db.prepare('SELECT role FROM users WHERE id = ?').get(id) as { role: string } | undefined)?.role === 'admin' && !stepUpOk(req, res)) return
  // the teacher's questions stay in the bank, with the admin, shared or private as they were;
  // their payment history stays too (it keeps the username). All or nothing.
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE questions SET owner_id = ? WHERE owner_id = ?').run(req.user!.id, id)
    db.prepare("UPDATE subscriptions SET username = (SELECT username FROM users WHERE id = ?) WHERE user_id = ? AND username = ''").run(id, id)
    db.prepare('DELETE FROM users WHERE id = ?').run(id)
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  audit(req, 'user_delete', id)
  res.json({ ok: true })
})

// ---------- AI providers ----------
interface PRow { id: number; name: string; kind: ProviderInfo['kind']; base_url: string; api_key_enc: string; model: string; vision: number; enabled: number; is_default: number; auto_off_at?: number | null; auto_off_reason?: string; tier: string; category: string; max_parallel: number; rpm: number; rpd: number; limit_scope: string }
const tierOf = (v: unknown, d = 'free') => (v === 'free' || v === 'paid' ? v : d)
const catOf = (v: unknown, d = 'text') => ((PROVIDER_CATEGORIES as readonly string[]).includes(String(v)) ? String(v) : d)
const toInfo = (r: PRow): ProviderInfo => ({ id: r.id, name: r.name, kind: r.kind, baseUrl: r.base_url, model: r.model, vision: !!r.vision, enabled: !!r.enabled, isDefault: !!r.is_default, hasKey: !!r.api_key_enc, autoOffAt: r.enabled ? null : r.auto_off_at ?? null, autoOffReason: r.auto_off_reason ?? '', tier: tierOf(r.tier) as ProviderInfo['tier'], category: catOf(r.category) as ProviderInfo['category'], maxParallel: r.max_parallel ?? 4, rpm: r.rpm ?? 0, rpd: r.rpd ?? 0, limitScope: r.limit_scope === 'account' ? 'account' : 'model' })
/**
 * The line limits from the form: whole numbers, calls at once 1-100, calls per minute 0-10000, calls per day 0-1000000,
 * and whether they are for the model or the whole account; null when out of range.
 */
export function gateLimits(b: { maxParallel?: unknown; rpm?: unknown; rpd?: unknown; limitScope?: unknown }, d: { max_parallel: number; rpm: number; rpd: number; limit_scope: string }) {
  const num = (v: unknown, def: number) => (v === undefined || v === null || v === '' ? def : Number(v))
  const maxParallel = num(b.maxParallel, d.max_parallel), rpm = num(b.rpm, d.rpm), rpd = num(b.rpd, d.rpd)
  if (!Number.isInteger(maxParallel) || maxParallel < 1 || maxParallel > 100 || !Number.isInteger(rpm) || rpm < 0 || rpm > 10000) return null
  if (!Number.isInteger(rpd) || rpd < 0 || rpd > 1_000_000) return null
  const limitScope = b.limitScope === undefined ? d.limit_scope : b.limitScope
  if (limitScope !== 'model' && limitScope !== 'account') return null
  return { maxParallel, rpm, rpd, limitScope }
}
const badLimits = (res: import('express').Response) =>
  void res.status(400).json({ error: 'invalid', message: 'একসাথে কল ১–১০০, মিনিটে কল ০–১০০০০ ও দিনে কল ০–১০০০০০০ এর মধ্যে পূর্ণ সংখ্যা দিন; সীমা মডেলের না অ্যাকাউন্টের তা ঠিক করে দিন' })
const getP = (id: number) => db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as unknown as PRow | undefined

/** The key is write-only: the admin sees only that one is set and its last 4 characters (none of a short key). */
export function keyHint(enc: string): string {
  if (!enc) return ''
  let k = ''
  try { k = decrypt(enc) } catch { return '(?)' }
  return k.length >= 16 ? `••••${k.slice(-4)}` : '••••'
}
admin.get('/providers', (_req, res) => {
  res.set('Cache-Control', 'no-store').json((db.prepare('SELECT * FROM providers ORDER BY is_default DESC, priority, id').all() as unknown as PRow[]).map((r) => ({ ...toInfo(r), keyHint: keyHint(r.api_key_enc) })))
})

admin.post('/providers', requireStepUp, (req, res) => {
  const b = req.body ?? {}
  if (!b.name || !b.model || !['anthropic', 'openai', 'gemini', 'custom'].includes(b.kind)) return fail(res, 'invalid')
  if (b.kind === 'custom' && !b.baseUrl) return fail(res, 'base_url')
  { const why = baseUrlProblem(String(b.baseUrl ?? '')); if (why) return void res.status(400).json({ error: 'base_url', message: why }) }
  const lim = gateLimits(b, { max_parallel: 4, rpm: 0, rpd: 0, limit_scope: 'model' }); if (!lim) return badLimits(res)
  const first = (db.prepare('SELECT COUNT(*) n FROM providers').get() as { n: number }).n === 0
  const r = db.prepare('INSERT INTO providers(name, kind, base_url, api_key_enc, model, vision, enabled, is_default, created_at, tier, category, priority, max_parallel, rpm, rpd, limit_scope) VALUES(?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, (SELECT COALESCE(MAX(priority), 0) + 1 FROM providers), ?, ?, ?, ?)')
    .run(String(b.name).slice(0, 80), b.kind, String(b.baseUrl ?? '').slice(0, 300), encrypt(String(b.apiKey ?? '')), String(b.model).slice(0, 120), b.vision === false ? 0 : 1, first ? 1 : 0, now(), tierOf(b.tier), catOf(b.category), lim.maxParallel, lim.rpm, lim.rpd, lim.limitScope)
  const pid = Number(r.lastInsertRowid)
  audit(req, 'provider_create', pid, { name: String(b.name).slice(0, 80), kind: b.kind, model: String(b.model).slice(0, 120), baseUrl: String(b.baseUrl ?? ''), apiKey: !!b.apiKey })
  if (b.apiKey) keyAlert(req, 'added', String(b.name).slice(0, 80))
  res.json({ id: pid })
})

admin.put('/providers/:id', (req, res) => {
  const p = getP(Number(req.params.id)); if (!p) return fail(res, 'not_found', 404)
  const b = req.body ?? {}
  if (b.baseUrl !== undefined && String(b.baseUrl) !== p.base_url) { const why = baseUrlProblem(String(b.baseUrl)); if (why) return void res.status(400).json({ error: 'base_url', message: why }) }
  // a saved key goes only to its own address: moving it to a new address needs the key typed again
  if (b.baseUrl !== undefined && String(b.baseUrl) !== p.base_url && !b.apiKey && p.api_key_enc) return void res.status(400).json({ error: 'invalid', message: 'নতুন ঠিকানার জন্য API key আবার দিন' })
  // a new key, address or model needs a fresh 2FA code; switching on/off, order and limits do not
  const keyChange = !!b.apiKey || (b.baseUrl !== undefined && String(b.baseUrl) !== p.base_url) || (b.model !== undefined && String(b.model) !== p.model)
  if (keyChange && !stepUpOk(req, res)) return
  const lim = gateLimits(b, p); if (!lim) return badLimits(res)
  db.prepare('UPDATE providers SET tier = ?, category = ?, max_parallel = ?, rpm = ?, rpd = ?, limit_scope = ? WHERE id = ?').run(tierOf(b.tier, p.tier), catOf(b.category, p.category), lim.maxParallel, lim.rpm, lim.rpd, lim.limitScope, p.id)
  db.prepare('UPDATE providers SET name = ?, base_url = ?, model = ?, vision = ?, enabled = ?, api_key_enc = ? WHERE id = ?')
    .run(String(b.name ?? p.name).slice(0, 80), String(b.baseUrl ?? p.base_url).slice(0, 300), String(b.model ?? p.model).slice(0, 120), b.vision === undefined ? p.vision : b.vision ? 1 : 0, b.enabled === undefined ? p.enabled : b.enabled ? 1 : 0,
      b.apiKey ? encrypt(String(b.apiKey)) : p.api_key_enc, p.id)
  if (b.enabled === true && !p.enabled) db.prepare('UPDATE providers SET auto_off_at = NULL, auto_off_reason = \'\', stats_from = ? WHERE id = ?').run(now(), p.id)
  if (b.isDefault) {
    db.prepare('UPDATE providers SET is_default = 0').run()
    db.prepare('UPDATE providers SET is_default = 1, enabled = 1 WHERE id = ?').run(p.id)
  }
  const changed: Record<string, unknown> = {}
  for (const [k, col] of [['name', 'name'], ['baseUrl', 'base_url'], ['model', 'model']] as const)
    if (b[k] !== undefined && String(b[k]) !== String(p[col])) changed[k] = { from: p[col], to: String(b[k]) }
  if (b.enabled !== undefined && !!b.enabled !== !!p.enabled) changed.enabled = !!b.enabled
  if (b.isDefault) changed.isDefault = true
  if (lim.maxParallel !== p.max_parallel || lim.rpm !== p.rpm || lim.rpd !== p.rpd || lim.limitScope !== p.limit_scope) changed.limits = lim
  if (b.apiKey) changed.apiKey = true
  if (Object.keys(changed).length) audit(req, b.apiKey ? 'provider_key_change' : 'provider_update', p.id, changed)
  if (b.apiKey) keyAlert(req, 'changed', p.name)
  res.json({ ok: true })
})

/** Each model's line right now: calls running and waiting, calls in the last minute and 24 hours, limits, and why it is skipped. */
admin.get('/ai/live', (_req, res) => {
  res.set('Cache-Control', 'no-store').json(aiLive())
})

/** Set the failover order: ids in the order they should be tried. */
admin.post('/providers/order', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : []
  const up = db.prepare('UPDATE providers SET priority = ? WHERE id = ?')
  ids.forEach((id: number, i: number) => up.run(i + 1, id))
  audit(req, 'provider_order', '', { ids: ids.slice(0, 20) })
  res.json({ ok: true })
})

admin.delete('/providers/:id', requireStepUp, (req, res) => {
  const p = getP(Number(req.params.id))
  db.prepare('DELETE FROM providers WHERE id = ?').run(Number(req.params.id))
  if (p) { audit(req, 'provider_delete', p.id, { name: p.name, model: p.model }); if (p.api_key_enc) keyAlert(req, 'deleted', p.name) }
  res.json({ ok: true })
})

/** Any AI key added, changed or removed: every admin hears of it at once by email. */
function keyAlert(req: import('express').Request, what: 'added' | 'changed' | 'deleted', name: string) {
  const bn = { added: 'যোগ করা হয়েছে', changed: 'বদলানো হয়েছে', deleted: 'মুছে ফেলা হয়েছে' }[what]
  alertAdmins(`AI key ${what} · AI key ${bn}`, [
    `The API key of AI model "${name}" was ${what} by admin "${req.user!.username}" from ${req.ip ?? '?'} at ${new Date().toISOString()}.`,
    `AI মডেল "${name}"-এর API key ${bn} — অ্যাডমিন "${req.user!.username}", ঠিকানা ${req.ip ?? '?'}।`,
  ])
}

/** List models. Works for a saved provider (id) or a new one being filled in (kind/baseUrl/apiKey). */
admin.post('/providers/models', async (req, res) => {
  const b = req.body ?? {}
  const p = b.id ? getP(Number(b.id)) : undefined
  try {
    // a saved key goes only to its own saved address; a new address needs the key typed again
    const baseUrl = String(b.baseUrl ?? p?.base_url ?? '')
    if (p && !b.apiKey && baseUrl !== p.base_url) return void res.status(400).json({ error: 'invalid', message: 'নতুন ঠিকানার জন্য API key আবার দিন' })
    { const why = baseUrlProblem(baseUrl); if (why) return void res.status(400).json({ error: 'invalid', message: why }) }
    const models = await listModels({
      kind: p?.kind ?? b.kind, baseUrl,
      apiKey: b.apiKey || (p ? decrypt(p.api_key_enc) : ''), model: '',
    })
    res.json({ models })
  } catch (e) { res.status(502).json({ error: (e as AiError).code, message: redactSecrets((e as Error).message, String(req.body?.apiKey ?? ''), String(req.body?.baseUrl ?? '')) }) }
})

admin.post('/providers/:id/test', async (req, res) => {
  const p = getP(Number(req.params.id)); if (!p) return fail(res, 'not_found', 404)
  const started = now()
  try {
    await callAi({ kind: p.kind, baseUrl: p.base_url, apiKey: decrypt(p.api_key_enc), model: p.model },
      { system: 'শুধু JSON দাও।', text: 'একটি সহজ বহুনির্বাচনি প্রশ্ন দাও: ২ + ২ = কত? difficulty "easy"।', images: [] })
    res.json({ ok: true, ms: now() - started })
  } catch (e) { res.json({ ok: false, error: (e as AiError).code, message: redactSecrets((e as Error).message, decrypt(p.api_key_enc), p.base_url) }) }
})

// ---------- taxonomy ----------
admin.post('/taxonomy', (req, res) => {
  const { kind, name, parentId, mixed } = req.body ?? {}
  if (!['class', 'subject', 'chapter'].includes(kind) || !String(name ?? '').trim()) return fail(res, 'invalid')
  if (db.prepare('SELECT 1 FROM taxonomy WHERE kind = ? AND COALESCE(parent_id, 0) = ? AND name = ?').get(kind, Number(parentId ?? 0), String(name).trim())) return fail(res, 'duplicate', 409)
  const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 s FROM taxonomy WHERE kind = ?').get(kind) as { s: number }).s
  const r = db.prepare('INSERT INTO taxonomy(kind, name, parent_id, mixed, sort) VALUES(?, ?, ?, ?, ?)').run(kind, String(name).trim(), parentId ?? null, mixed ? 1 : 0, sort)
  res.json({ id: Number(r.lastInsertRowid) })
})
admin.put('/taxonomy/:id', (req, res) => {
  const { name, mixed, sort } = req.body ?? {}
  db.prepare('UPDATE taxonomy SET name = COALESCE(?, name), mixed = COALESCE(?, mixed), sort = COALESCE(?, sort) WHERE id = ?')
    .run(name ?? null, mixed === undefined ? null : mixed ? 1 : 0, sort ?? null, Number(req.params.id))
  res.json({ ok: true })
})
admin.delete('/taxonomy/:id', (req, res) => {
  db.prepare('DELETE FROM taxonomy WHERE id = ?').run(Number(req.params.id))
  res.json({ ok: true })
})

// ---------- memory ----------
interface RRow { id: number; scope_kind: MemoryRule['scopeKind']; scope_value: string; text: string; enabled: number; created_at: number }
const toRule = (r: RRow): MemoryRule => ({ id: r.id, scopeKind: r.scope_kind, scopeValue: r.scope_value, text: r.text, enabled: !!r.enabled, createdAt: r.created_at })

admin.get('/memory', (_req, res) => {
  const rules = (db.prepare('SELECT * FROM memory_rules ORDER BY id').all() as unknown as RRow[]).map(toRule)
  const examples = (db.prepare('SELECT * FROM memory_examples ORDER BY id DESC').all() as { id: number; question: string; note: string; created_at: number }[])
    .map((r): MemoryExample => ({ id: r.id, question: JSON.parse(r.question), note: r.note, createdAt: r.created_at }))
  const corrections = (db.prepare('SELECT c.*, u.name user_name FROM memory_corrections c LEFT JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 200').all() as { id: number; before: string; after: string; note: string; status: 'pending' | 'kept'; created_at: number; user_name: string | null }[])
    .map((r): MemoryCorrection => ({ id: r.id, userName: r.user_name ?? '—', before: JSON.parse(r.before), after: JSON.parse(r.after), note: r.note, status: r.status, createdAt: r.created_at }))
  res.json({ rules, examples, corrections, autoLearn: getSetting('auto_learn') !== '0' })
})

admin.post('/memory/rules', (req, res) => {
  const { scopeKind, scopeValue, text } = req.body ?? {}
  if (!String(text ?? '').trim()) return fail(res, 'text_required')
  if (scopeKind && scopeKind !== 'global' && !String(scopeValue ?? '').trim()) return fail(res, 'scope_required')
  const r = db.prepare('INSERT INTO memory_rules(scope_kind, scope_value, text, enabled, created_at) VALUES(?, ?, ?, 1, ?)')
    .run(['global', 'subject', 'type', 'class'].includes(scopeKind) ? scopeKind : 'global', String(scopeValue ?? ''), String(text).trim(), now())
  res.json({ id: Number(r.lastInsertRowid) })
})
admin.put('/memory/rules/:id', (req, res) => {
  const { text, enabled, scopeKind, scopeValue } = req.body ?? {}
  if (text !== undefined && !String(text).trim()) return fail(res, 'text_required')
  if (scopeKind && scopeKind !== 'global' && !String(scopeValue ?? '').trim()) return fail(res, 'scope_required')
  db.prepare('UPDATE memory_rules SET text = COALESCE(?, text), enabled = COALESCE(?, enabled), scope_kind = COALESCE(?, scope_kind), scope_value = COALESCE(?, scope_value) WHERE id = ?')
    .run(text ?? null, enabled === undefined ? null : enabled ? 1 : 0, scopeKind ?? null, scopeValue ?? null, Number(req.params.id))
  res.json({ ok: true })
})
admin.delete('/memory/rules/:id', (req, res) => { db.prepare('DELETE FROM memory_rules WHERE id = ?').run(Number(req.params.id)); res.json({ ok: true }) })

admin.post('/memory/examples', (req, res) => {
  const q = req.body?.question as Question | undefined
  if (!q?.type) return fail(res, 'invalid')
  const key = sampleKey(q)
  db.prepare('INSERT OR IGNORE INTO memory_examples(question, subject, type, note, created_at, qkey) VALUES(?, ?, ?, ?, ?, ?)')
    .run(JSON.stringify(q), q.meta?.subject ?? '', q.type, String(req.body?.note ?? ''), now(), key)
  res.json({ id: (db.prepare('SELECT id FROM memory_examples WHERE qkey = ?').get(key) as { id: number }).id })
})
/** ids of the questions that are memory samples, so the admin's ☆ can show and toggle them */
admin.get('/memory/sample-ids', (_req, res) => {
  res.json((db.prepare("SELECT substr(qkey, 4) id FROM memory_examples WHERE qkey LIKE 'id:%'").all() as { id: string }[]).map((r) => r.id))
})
admin.delete('/memory/samples/by-question/:qid', (req, res) => { db.prepare('DELETE FROM memory_examples WHERE qkey = ?').run('id:' + req.params.qid); res.json({ ok: true }) })
admin.delete('/memory/examples/:id', (req, res) => { db.prepare('DELETE FROM memory_examples WHERE id = ?').run(Number(req.params.id)); res.json({ ok: true }) })

admin.put('/memory/corrections/:id', (req, res) => {
  const { status, note } = req.body ?? {}
  db.prepare('UPDATE memory_corrections SET status = COALESCE(?, status), note = COALESCE(?, note) WHERE id = ?')
    .run(status === 'kept' || status === 'pending' ? status : null, note ?? null, Number(req.params.id))
  res.json({ ok: true })
})
admin.delete('/memory/corrections/:id', (req, res) => { db.prepare('DELETE FROM memory_corrections WHERE id = ?').run(Number(req.params.id)); res.json({ ok: true }) })

admin.get('/memory/export', (_req, res) => {
  const data = {
    app: 'questionlens', kind: 'memory', version: 1, exportedAt: new Date().toISOString(),
    rules: db.prepare('SELECT scope_kind, scope_value, text, enabled FROM memory_rules').all(),
    examples: db.prepare('SELECT question, subject, type, note FROM memory_examples').all(),
    corrections: db.prepare("SELECT before, after, subject, type, note FROM memory_corrections WHERE status = 'kept'").all(),
  }
  res.setHeader('Content-Disposition', `attachment; filename="questionlens-memory-${new Date().toISOString().slice(0, 10)}.json"`)
  res.json(data)
})

admin.post('/memory/import', (req, res) => {
  const d = req.body ?? {}
  if (d.app !== 'questionlens' || d.kind !== 'memory') return fail(res, 'invalid_file')
  const t = now()
  db.exec('BEGIN')
  try {
    // replace keeps the corrections still waiting for review: the export does not carry them
    if (d.replace) db.exec("DELETE FROM memory_rules; DELETE FROM memory_examples; DELETE FROM memory_corrections WHERE status = 'kept';")
    // adding skips anything that is already there, so importing the same file twice changes nothing
    const hasRule = db.prepare('SELECT 1 FROM memory_rules WHERE scope_kind = ? AND scope_value = ? AND text = ?')
    const r1 = db.prepare('INSERT INTO memory_rules(scope_kind, scope_value, text, enabled, created_at) VALUES(?, ?, ?, ?, ?)')
    for (const r of d.rules ?? []) if (!hasRule.get(r.scope_kind, r.scope_value ?? '', r.text)) r1.run(r.scope_kind, r.scope_value ?? '', r.text, r.enabled ? 1 : 0, t)
    const r2 = db.prepare('INSERT OR IGNORE INTO memory_examples(question, subject, type, note, created_at, qkey) VALUES(?, ?, ?, ?, ?, ?)')
    for (const e of d.examples ?? []) r2.run(e.question, e.subject ?? '', e.type, e.note ?? '', t, sampleKey(JSON.parse(e.question)))
    const hasCorr = db.prepare('SELECT 1 FROM memory_corrections WHERE before = ? AND after = ?')
    const r3 = db.prepare("INSERT INTO memory_corrections(before, after, subject, type, note, status, created_at) VALUES(?, ?, ?, ?, ?, 'kept', ?)")
    for (const c of d.corrections ?? []) if (!hasCorr.get(c.before, c.after)) r3.run(c.before, c.after, c.subject ?? '', c.type, c.note ?? '', t)
    db.exec('COMMIT')
  } catch { db.exec('ROLLBACK'); return fail(res, 'invalid_file') }
  audit(req, 'memory_import', '', { replace: !!d.replace, rules: (d.rules ?? []).length, examples: (d.examples ?? []).length, corrections: (d.corrections ?? []).length })
  res.json({ ok: true })
})

// ---------- usage & stats ----------
/** Every one of the last 14 days, today included; days without AI use get zeros so the chart has no gaps. */
function last14Days(rows: { day: string; ok: number; failed: number }[]) {
  const by = new Map(rows.map((r) => [r.day, r]))
  const out: { day: string; ok: number; failed: number }[] = []
  for (let i = 13; i >= 0; i--) {
    // days are Bangladesh days (UTC+6), the same as the daily limits
    const day = new Date(Date.now() - i * 86400000 + 21600_000).toISOString().slice(0, 10)
    out.push(by.get(day) ?? { day, ok: 0, failed: 0 })
  }
  return out
}

admin.get('/stats', (_req, res) => {
  const n = (sql: string, ...a: (string | number)[]) => (db.prepare(sql).get(...a) as { n: number }).n
  res.json({
    users: n('SELECT COUNT(*) n FROM users'),
    activeUsers: n('SELECT COUNT(*) n FROM users WHERE active = 1'),
    questions: n('SELECT COUNT(*) n FROM questions'),
    sharedQuestions: n('SELECT COUNT(*) n FROM questions WHERE shared = 1'),
    papers: n('SELECT COUNT(*) n FROM papers'),
    aiToday: n('SELECT COUNT(*) n FROM ai_usage WHERE ok = 1 AND created_at >= ?', startOfDay()),
    aiFailedToday: n('SELECT COUNT(*) n FROM ai_usage WHERE ok = 0 AND created_at >= ?', startOfDay()),
    // runs refused (limits, email, too busy) or stopped by the teacher today: not uses, not model failures
    aiStoppedToday: n('SELECT COUNT(*) n FROM ai_usage WHERE ok = 3 AND created_at >= ?', startOfDay()),
    bySubject: db.prepare("SELECT subject, COUNT(*) n FROM questions GROUP BY subject ORDER BY n DESC LIMIT 12").all(),
    byType: db.prepare('SELECT type, COUNT(*) n FROM questions GROUP BY type ORDER BY n DESC').all(),
    aiByDay: last14Days(db.prepare(`SELECT date(created_at / 1000 + 21600, 'unixepoch') day, SUM(ok) ok, SUM(1 - ok) failed
      FROM ai_usage WHERE ok IN (0, 1) AND created_at >= ? GROUP BY day ORDER BY day`).all(now() - 14 * 86400000) as { day: string; ok: number; failed: number }[]),
    defaultAiLimit: Number(getSetting('default_ai_limit') ?? 0),
    // what needs the admin's eye: unread feedback, models the system switched off, users with no AI model
    newFeedback: n("SELECT COUNT(*) n FROM feedback WHERE status = 'new'"),
    autoOff: db.prepare('SELECT name, model, auto_off_reason reason FROM providers WHERE enabled = 0 AND auto_off_at IS NOT NULL ORDER BY auto_off_at DESC LIMIT 5').all(),
    // switched-on models that have failed every call for more than 2 days (since their last success, or ever)
    stuck: db.prepare(`SELECT p.name, p.model, f.since,
        (SELECT substr(error, 1, 120) FROM ai_usage WHERE provider_id = p.id AND ok = 0 ORDER BY created_at DESC LIMIT 1) error
      FROM providers p
      JOIN (SELECT u.provider_id, MIN(u.created_at) since FROM ai_usage u
            WHERE u.ok = 0 AND u.created_at > COALESCE((SELECT MAX(created_at) FROM ai_usage WHERE provider_id = u.provider_id AND ok = 1), 0)
            GROUP BY u.provider_id) f ON f.provider_id = p.id
      WHERE p.enabled = 1 AND f.since < ? ORDER BY f.since`).all(now() - 2 * 86400000),
    enabledProviders: n('SELECT COUNT(*) n FROM providers WHERE enabled = 1'),
    pendingSubs: n("SELECT COUNT(*) n FROM subscriptions WHERE status = 'pending'"),
    limitRequests: n('SELECT COUNT(*) n FROM users WHERE limit_request_at IS NOT NULL'),
  })
})

/**
 * Everything the admin should know about, one item per thing, grouped by card. Each item has a key that
 * changes when the thing changes, so "seen" hides it only until something new happens.
 */
type Notice = { key: string; cat: 'pay' | 'ai' | 'limit' | 'feedback' | 'expiry' | 'setup'; tone: 'red' | 'amber' | 'brand'; kind: string; at: number | null; data: Record<string, unknown> }
const seenKeys = (): string[] => { try { return JSON.parse(getSetting('notice_seen') ?? '[]') } catch { return [] } }

function notices(): Notice[] {
  const out: Notice[] = []
  const all = <T,>(sql: string, ...a: (string | number)[]) => db.prepare(sql).all(...a) as T[]
  for (const p of all<{ id: number; user: string; item_name: string; kind: string; months: number; amount: string; method: string; trx_id: string; sender: string; credits: number; created_at: number }>(
    "SELECT s.id, u.name user, s.item_name, s.kind, s.months, s.amount, s.method, s.trx_id, s.sender, s.credits, s.created_at FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE s.status = 'pending' ORDER BY s.created_at"))
    out.push({ key: `pay:${p.id}`, cat: 'pay', tone: 'brand', kind: 'payment', at: p.created_at, data: p })
  if (!(db.prepare('SELECT COUNT(*) n FROM providers WHERE enabled = 1').get() as { n: number }).n)
    out.push({ key: 'ai:none', cat: 'ai', tone: 'red', kind: 'no_model', at: null, data: {} })
  for (const m of all<{ id: number; name: string; model: string; since: number; error: string | null }>(`SELECT p.id, p.name, p.model, f.since,
      (SELECT substr(error, 1, 120) FROM ai_usage WHERE provider_id = p.id AND ok = 0 ORDER BY created_at DESC LIMIT 1) error
    FROM providers p JOIN (SELECT u.provider_id, MIN(u.created_at) since FROM ai_usage u
      WHERE u.ok = 0 AND u.created_at > COALESCE((SELECT MAX(created_at) FROM ai_usage WHERE provider_id = u.provider_id AND ok = 1), 0)
      GROUP BY u.provider_id) f ON f.provider_id = p.id
    WHERE p.enabled = 1 AND f.since < ? ORDER BY f.since`, now() - 2 * 86400000))
    out.push({ key: `ai-stuck:${m.id}:${m.since}`, cat: 'ai', tone: 'red', kind: 'stuck', at: m.since, data: { name: m.name, model: m.model, error: (m.error ?? '').split(':')[0] } })
  for (const m of all<{ id: number; name: string; model: string; auto_off_at: number; reason: string | null }>('SELECT id, name, model, auto_off_at, auto_off_reason reason FROM providers WHERE enabled = 0 AND auto_off_at IS NOT NULL ORDER BY auto_off_at DESC LIMIT 10'))
    out.push({ key: `ai-off:${m.id}:${m.auto_off_at}`, cat: 'ai', tone: 'amber', kind: 'auto_off', at: m.auto_off_at, data: { name: m.name, model: m.model, reason: m.reason ?? '' } })
  const failed = (db.prepare('SELECT COUNT(*) n FROM ai_usage WHERE ok = 0 AND created_at >= ?').get(startOfDay()) as { n: number }).n
  if (failed >= 3) out.push({ key: `ai-fail:${startOfDay()}`, cat: 'ai', tone: 'amber', kind: 'failed_today', at: null, data: { n: failed } })
  for (const u of all<{ id: number; name: string; username: string; limit_request: string; limit_request_at: number }>('SELECT id, name, username, limit_request, limit_request_at FROM users WHERE limit_request_at IS NOT NULL ORDER BY limit_request_at'))
    out.push({ key: `limit:${u.id}:${u.limit_request_at}`, cat: 'limit', tone: 'brand', kind: 'limit_request', at: u.limit_request_at, data: { name: u.name, username: u.username, text: u.limit_request } })
  for (const x of all<{ id: number; kind: string; title: string; user: string | null; created_at: number }>("SELECT f.id, f.kind, f.title, u.name user, f.created_at FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.status = 'new' ORDER BY f.created_at DESC LIMIT 50"))
    out.push({ key: `fb:${x.id}`, cat: 'feedback', tone: x.kind === 'problem' ? 'amber' : 'brand', kind: 'feedback', at: x.created_at, data: x })
  // plans that end in the next 7 days, or ended in the last 7
  const names = new Map([...packages(), ...retiredPackages()].map((p) => [p.id, p.name]))
  const from = now() - 7 * 86400000, to = now() + 7 * 86400000
  for (const u of all<{ id: number; name: string; plan_kind: string; plan_until: number | null; package_id: string | null; package_until: number | null }>(
    "SELECT id, name, plan_kind, plan_until, package_id, package_until FROM users WHERE role = 'teacher' AND active = 1 AND ((plan_kind = 'unlimited' AND plan_until BETWEEN ? AND ?) OR (package_id IS NOT NULL AND package_until BETWEEN ? AND ?))", from, to, from, to)) {
    const unl = u.plan_kind === 'unlimited' && u.plan_until && u.plan_until >= from && u.plan_until <= to
    const until = (unl ? u.plan_until : u.package_until)!
    out.push({ key: `exp:${u.id}:${until}`, cat: 'expiry', tone: until < now() ? 'amber' : 'brand', kind: until < now() ? 'expired' : 'expiring', at: until,
      data: { name: u.name, plan: unl ? 'unlimited' : names.get(u.package_id ?? '') ?? u.package_id, until } })
  }
  // site settings that stop something from working
  if (!mailReady()) out.push({ key: 'set:mail', cat: 'setup', tone: 'red', kind: 'mail', at: null, data: {} })
  if (!(getSetting('site_url') || process.env.QL_SITE_URL)) out.push({ key: 'set:site', cat: 'setup', tone: 'amber', kind: 'site_url', at: null, data: {} })
  const pays = ['pay_bkash', 'pay_nagad', 'pay_upay'].filter((k) => !getSetting(k))
  if (pays.length === 3) out.push({ key: 'set:pay', cat: 'setup', tone: 'red', kind: 'no_pay', at: null, data: {} })
  else if (pays.length) out.push({ key: `set:pay:${pays.join(',')}`, cat: 'setup', tone: 'amber', kind: 'some_pay', at: null, data: { missing: pays.map((k) => k.slice(4)) } })
  if (getSetting('signup_open') === '0') out.push({ key: 'set:signup', cat: 'setup', tone: 'amber', kind: 'signup_closed', at: null, data: {} })
  return out
}

admin.get('/notices', (_req, res) => {
  const items = notices()
  // forget "seen" marks for things that are gone, so the list stays small
  const live = new Set(items.map((x) => x.key))
  const seen = seenKeys().filter((k) => live.has(k))
  setSetting('notice_seen', JSON.stringify(seen))
  const s = new Set(seen)
  res.json(items.map((x) => ({ ...x, seen: s.has(x.key) })))
})

admin.post('/notices/seen', (req, res) => {
  const keys = (Array.isArray(req.body?.keys) ? req.body.keys : []).map(String).filter((k: string) => /^[\w:,.-]{1,80}$/.test(k)).slice(0, 200)
  const seen = new Set(seenKeys())
  for (const k of keys) req.body?.seen === false ? seen.delete(k) : seen.add(k)
  setSetting('notice_seen', JSON.stringify([...seen].slice(-500)))
  res.json({ ok: true })
})

admin.get('/usage/models', (req, res) => {
  res.json(modelReport(Math.min(365, Math.max(1, Number(req.query.days) || 30))))
})

admin.get('/usage', (_req, res) => {
  res.json(db.prepare(`SELECT a.id, a.task, a.ok, a.tokens_in, a.tokens_out, a.ms, a.error, a.created_at, u.name user_name, p.name provider_name, p.model
    FROM ai_usage a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN providers p ON p.id = a.provider_id ORDER BY a.id DESC LIMIT 300`).all())
})

// the only settings that may change without a fresh 2FA code: everything else is money, mail or payment
const PLAIN_SETTINGS = new Set(['autoLearn', 'defaultAiLimit'])
admin.put('/settings', (req, res) => {
  const b = req.body ?? {}
  if (Object.keys(b).some((k) => !PLAIN_SETTINGS.has(k)) && !stepUpOk(req, res)) return
  // credit and share-reward numbers are checked first, so a bad one saves nothing
  const bad = creditSettingsError(b)
  if (bad) return void res.status(400).json({ error: 'invalid', message: bad })
  // the site's address goes into reset links: a plain https:// address (http only for a test on this computer)
  if (b.site_url !== undefined && String(b.site_url).trim() && !/^https:\/\/[a-z0-9.-]+(:\d{1,5})?\/?$/i.test(String(b.site_url).trim()) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/?$/i.test(String(b.site_url).trim()))
    return void res.status(400).json({ error: 'invalid', message: 'ওয়েবসাইটের ঠিকানা https:// দিয়ে দিন, যেমন https://questionlens.com' })
  // all AI calls of the whole site in one day (0 = no cap): a guard on what the paid keys can cost
  const cap = b.ai_daily_call_cap === undefined ? undefined : Number(asciiDigits(String(b.ai_daily_call_cap)).trim())
  if (cap !== undefined && (!Number.isInteger(cap) || cap < 0 || cap > SPEND_CAP_MAX))
    return void res.status(400).json({ error: 'invalid', message: `সারা সাইটের দৈনিক AI কলের সীমা ০ থেকে ${SPEND_CAP_MAX} এর মধ্যে পূর্ণ সংখ্যা দিন (০ = সীমা নেই)` })
  // every check above passed: only now is anything written (a refused form changes nothing, the 2FA rule included)
  if (cap !== undefined) setSetting('ai_daily_call_cap', String(cap))
  if (b.requireAdmin2fa !== undefined) setSetting('require_admin_2fa', b.requireAdmin2fa ? '1' : '0')
  const what = Object.keys(b)
  audit(req, what.some((k) => k.startsWith('mail_')) ? 'mail_settings' : what.some((k) => k.startsWith('pay_')) ? 'payment_settings' : 'settings_change', '', b)
  if (b.autoLearn !== undefined) setSetting('auto_learn', b.autoLearn ? '1' : '0')
  if (b.defaultAiLimit !== undefined) setSetting('default_ai_limit', String(Math.max(0, Number(b.defaultAiLimit) || 0)))
  // sign-up, free plan and payment settings
  if (b.signupOpen !== undefined) setSetting('signup_open', b.signupOpen ? '1' : '0')
  for (const k of ['free_ai_per_day', 'free_images_per_day', 'free_papers'] as const)
    if (b[k] !== undefined) setSetting(k, String(Math.max(0, Math.floor(Number(b[k])) || 0)))
  if (b.packages !== undefined) savePackages(cleanPackages(b.packages))
  if (b.credit_packs !== undefined) setSetting('credit_packs', JSON.stringify(cleanPacks(b.credit_packs)))
  // credits by the taka: AI uses for each taka (0.01 to 100), and the least a teacher may pay for their own amount
  if (b.credit_rate !== undefined) { const r = Number(asciiDigits(b.credit_rate).trim()); if (r > 0) setSetting('credit_rate', String(Math.min(100, Math.round(r * 100) / 100) || 0.01)) }
  if (b.credit_min_taka !== undefined) setSetting('credit_min_taka', String(Math.min(CUSTOM_MAX_TAKA, Math.max(1, Math.floor(Number(asciiDigits(b.credit_min_taka).replace(/[^0-9]/g, ''))) || 1))))
  // share reward: AI uses whose questions are shared for 1 credit (0 = off)
  if (b.share_runs_per_credit !== undefined) setSetting('share_runs_per_credit', String(Math.floor(Number(asciiDigits(b.share_runs_per_credit).trim()))))
  for (const m of PLAN_MONTHS) if (b[`price_${m}`] !== undefined) setSetting(`price_${m}`, asciiDigits(b[`price_${m}`]).replace(/[^0-9]/g, '').slice(0, 7))
  for (const k of ['pay_bkash', 'pay_nagad', 'pay_upay', 'pay_note', 'site_url', 'mail_from'] as const)
    if (b[k] !== undefined) setSetting(k, String(b[k]).trim().slice(0, k === 'pay_note' ? 500 : 120))
  if (b.mail_user !== undefined) setSetting('mail_user', String(b.mail_user).trim().slice(0, 120))
  // the app password is stored encrypted and never sent back; '' leaves it as it is
  if (b.mail_pass) setSetting('mail_pass', encrypt(String(b.mail_pass).replace(/\s+/g, '')))
  // the first time mail works, teachers who signed up before could not have checked their email:
  // count their addresses as checked, so AI does not stop for all of them at once
  if (mailReady() && !getSetting('mail_since')) {
    setSetting('mail_since', String(Date.now()))
    db.prepare("UPDATE users SET email_verified = 1 WHERE email != ''").run()
  }
  res.json({ ok: true })
})

admin.get('/plan-settings', (_req, res) => {
  const g = (k: string, d = '') => getSetting(k) ?? d
  res.json({
    signupOpen: g('signup_open', '1') !== '0',
    free_ai_per_day: g('free_ai_per_day', '3'), free_images_per_day: g('free_images_per_day', '5'), free_papers: g('free_papers', '1'),
    ...Object.fromEntries(PLAN_MONTHS.map((m) => [`price_${m}`, g(`price_${m}`)])),
    packages: packages(), credit_packs: creditPacks(), credit_rate: String(creditRate()), credit_min_taka: String(creditMinTaka()), share_runs_per_credit: String(shareRunsPerCredit()),
    pay_bkash: g('pay_bkash'), pay_nagad: g('pay_nagad'), pay_upay: g('pay_upay'), pay_note: g('pay_note'),
    site_url: g('site_url'), mail_from: g('mail_from'), mail_user: g('mail_user'), mailPassSet: !!getSetting('mail_pass'), mailReady: mailReady(),
    ai_daily_call_cap: String(spendState().cap),
  })
})

admin.post('/mail-test', async (req, res) => {
  const to = String(req.body?.to ?? '').trim() || (getSetting('mail_user') ?? '')
  try {
    const m = testMail('Admin')
    await sendMail(to, `${getSetting('mail_from') || 'QuestionLens'} — Test email · পরীক্ষামূলক ইমেইল`, m.text, m.html)
    res.json({ ok: true })
  } catch (e) {
    // Gmail's own reason (wrong app password, 2-step off…) helps the admin fix it; no secret is in it
    let pass = ''
    try { pass = decrypt(getSetting('mail_pass') ?? '') } catch { /* nothing to hide */ }
    res.status(400).json({ error: 'mail_failed', message: redactSecrets(`ইমেইল পাঠানো যায়নি: ${(e as Error).message}`, pass).slice(0, 300) })
  }
})

// ---------- subscription requests ----------
admin.get('/subscriptions', (_req, res) => {
  res.json(db.prepare(`SELECT s.*, COALESCE(u.name, '') user_name, COALESCE(u.username, s.username) username, COALESCE(u.phone, '') user_phone, u.plan_kind, u.plan_until FROM subscriptions s LEFT JOIN users u ON u.id = s.user_id
    ORDER BY (s.status = 'pending') DESC, s.id DESC LIMIT 300`).all())
})
admin.post('/subscriptions/:id', requireStepUp, (req, res) => {
  const id = Number(req.params.id), action = String(req.body?.action ?? '')
  const row = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(id) as { user_id: number | null; kind: string; item: string; credits: number; months: number; status: string } | undefined
  if (!row) return fail(res, 'not_found', 404)
  if (row.status !== 'pending') return fail(res, 'done', 409)
  if (!['approve', 'reject'].includes(action)) return fail(res, 'invalid')
  if (action === 'approve' && row.user_id === null) return fail(res, 'user_gone', 409)
  // a package the admin has since removed for good cannot be given
  if (action === 'approve' && row.kind === 'package' && ![...packages(), ...retiredPackages()].some((p) => p.id === row.item)) return fail(res, 'package_gone', 409)
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE subscriptions SET status = ?, note = ?, decided_at = ? WHERE id = ?').run(action === 'approve' ? 'approved' : 'rejected', String(req.body?.note ?? '').slice(0, 300), now(), id)
    if (action === 'approve') {
      if (row.kind === 'package') extendPackage(row.user_id!, row.item, row.months)
      else if (row.kind === 'credits') addCredits(row.user_id!, row.credits)
      else extendPlan(row.user_id!, row.months)
    }
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  audit(req, action === 'approve' ? 'payment_approve' : 'payment_reject', id, { userId: row.user_id, kind: row.kind, item: row.item, months: row.months, credits: row.credits })
  // the teacher gets a thank-you notice on the site and by email; it never holds up or fails the approval
  if (action === 'approve') greetApproved(id)
  res.json({ ok: true })
})

// ---------- audit log: what admins did (latest 200, or one kind of action) ----------
admin.get('/audit', (req, res) => {
  const action = String(req.query.action ?? '').slice(0, 60)
  res.set('Cache-Control', 'no-store').json({ rows: listAudit(action, 200), actions: auditActions() })
})

/** Today's AI calls on the whole site against the admin's daily cap. */
admin.get('/spend', (_req, res) => { res.set('Cache-Control', 'no-store').json(spendState()) })
