import { randomBytes } from 'node:crypto'
// Free and paid plans: what a free account may do each day, and checks used by the routes.
import { db, getSetting, setSetting } from './db.ts'
import { AiError } from './ai/providers.ts'
import type { PlanKind, User } from '../shared/types.ts'
import { CUSTOM_MAX_TAKA } from '../shared/credits.ts'

export interface PlanRow { role: string; plan_kind: string; plan_until: number | null }

/** The plan in force now: admins are never limited; a paid plan past its end is free again. */
export function planOf(r: PlanRow): PlanKind {
  if (r.role === 'admin' || r.plan_kind === 'unlimited') return 'unlimited'
  if (r.plan_kind === 'paid' && (r.plan_until ?? 0) > Date.now()) return 'paid'
  return 'free'
}

const num = (key: string, def: number) => {
  const v = getSetting(key)
  return v === undefined || v === '' ? def : Math.max(0, Number(v) || 0)
}
/** Free-plan limits (the admin can change them; 0 = not allowed at all). */
export const freeLimits = () => ({
  aiPerDay: num('free_ai_per_day', 3),
  imagesPerDay: num('free_images_per_day', 5),
  papers: num('free_papers', 1),
})

/** A limit package: higher daily limits for a set time (prices for 1, 6 and 12 months; '' = not for sale yet). */
export interface Package { id: string; name: string; ai: number; images: number; papers: number; prices: Record<string, string>; retired?: boolean }
/** A credit pack: paid once, spent only after the day's limits run out (1 AI use or 1 picture = 1 credit). */
export interface CreditPack { id: string; credits: number; price: string }

const noPrices = () => ({ '1': '', '6': '', '12': '' })
const DEFAULT_PACKAGES: Package[] = [
  { id: 'basic', name: 'বেসিক', ai: 10, images: 20, papers: 10, prices: noPrices() },
  { id: 'standard', name: 'স্ট্যান্ডার্ড', ai: 25, images: 50, papers: 30, prices: noPrices() },
]
// credits are sold by the taka: 1 taka = 1 credit = 1 AI use (the admin can change the rate)
const DEFAULT_PACKS: CreditPack[] = [{ id: 'c99', credits: 99, price: '99' }, { id: 'c199', credits: 199, price: '199' }, { id: 'c499', credits: 499, price: '499' }]
function fromSetting<T>(key: string, def: T): T {
  try { const v = getSetting(key); return v ? JSON.parse(v) as T : def } catch { return def }
}
// packs saved before credits were sold by the taka and never priced (so never on sale) become the new defaults;
// a pack the admin has priced is left as it is
{
  const saved = fromSetting<CreditPack[] | null>('credit_packs', null)
  if (Array.isArray(saved) && saved.length && saved.every((p) => !p?.price)) setSetting('credit_packs', JSON.stringify(DEFAULT_PACKS))
}
export const packages = () => fromSetting('packages', DEFAULT_PACKAGES)
/** Packages taken off sale that teachers still hold: they keep working until they end. */
export const retiredPackages = () => fromSetting<Package[]>('packages_retired', [])
const retired = retiredPackages
/** Saves the admin's list; a removed package that teachers still hold is kept as retired, not lost. */
export function savePackages(list: Package[]) {
  const ids = new Set(list.map((p) => p.id))
  const held = new Set((db.prepare('SELECT DISTINCT package_id id FROM users WHERE package_id IS NOT NULL AND package_until > ?').all(Date.now()) as { id: string }[]).map((r) => r.id))
  const keep = [...packages(), ...retired()].filter((p) => !ids.has(p.id) && held.has(p.id))
  const seen = new Set<string>()
  setSetting('packages', JSON.stringify(list))
  setSetting('packages_retired', JSON.stringify(keep.filter((p) => !seen.has(p.id) && seen.add(p.id)).map((p) => ({ ...p, retired: true }))))
}
export const creditPacks = () => fromSetting('credit_packs', DEFAULT_PACKS)

// a teacher's own amount: the credits are always worked out on the server, never taken from the browser
export { CUSTOM_MAX_TAKA, takaToCredits } from '../shared/credits.ts'
/** AI uses (credits) for each taka; the admin may set e.g. 0.5 or 2. */
export function creditRate() {
  const r = Number(asciiDigits(getSetting('credit_rate') ?? '').trim())
  return r > 0 ? Math.min(100, r) : 1
}
/** The least a teacher may pay for credits of their own amount. */
export const creditMinTaka = () => Math.min(CUSTOM_MAX_TAKA, Math.max(1, Math.floor(num('credit_min_taka', 30)) || 1))

/** The admin's credit and share-reward settings, checked before anything is saved: a message for the first bad one, or null. */
export function creditSettingsError(b: Record<string, unknown>): string | null {
  const blank = (v: unknown) => asciiDigits(v).trim() === ''
  const n = (v: unknown) => Number(asciiDigits(v).trim())
  const whole = (v: unknown, lo: number, hi: number) => !blank(v) && Number.isInteger(n(v)) && n(v) >= lo && n(v) <= hi
  if (b.credit_rate !== undefined && (blank(b.credit_rate) || !(n(b.credit_rate) >= 0.01 && n(b.credit_rate) <= 100)))
    return '১ টাকায় কত বার AI — ০.০১ থেকে ১০০ এর মধ্যে দিন'
  if (b.credit_min_taka !== undefined && !whole(b.credit_min_taka, 1, CUSTOM_MAX_TAKA))
    return `নিজের মতো কেনার সর্বনিম্ন টাকা ১ থেকে ${bn(CUSTOM_MAX_TAKA)} এর মধ্যে পূর্ণ সংখ্যা দিন`
  if (b.share_runs_per_credit !== undefined && !whole(b.share_runs_per_credit, 0, 100))
    return 'শেয়ার পুরস্কার: ০ থেকে ১০০ এর মধ্যে পূর্ণ সংখ্যা দিন (০ = বন্ধ)'
  // the least amount must buy at least 1 credit, or no teacher could buy their own amount
  const rate = b.credit_rate !== undefined ? n(b.credit_rate) : creditRate()
  const min = b.credit_min_taka !== undefined ? n(b.credit_min_taka) : creditMinTaka()
  if (Math.floor(min * rate + 1e-9) < 1) return 'সর্বনিম্ন টাকায় অন্তত ১ ক্রেডিট হতে হবে — হার বা সর্বনিম্ন টাকা বাড়ান'
  return null
}

const int = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.floor(Number(v)) || 0))
/** Bangla digits typed on a Bangla keyboard count the same as 0-9. */
export const asciiDigits = (v: unknown) => String(v ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
const price = (v: unknown) => asciiDigits(v).replace(/[^0-9]/g, '').slice(0, 7)
const slug = (v: unknown, i: number, p: string) => String(v ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || `${p}${i + 1}`
/** The admin's package list, checked: at most 6, names required, ids unique. */
export function cleanPackages(v: unknown): Package[] {
  if (!Array.isArray(v)) return packages()
  const seen = new Set<string>()
  return v.slice(0, 6).map((p, i) => {
    // a new package gets a new random id, never the id of an old one that teachers may still hold
    let id = String(p?.id ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || `p${randomBytes(4).toString('hex')}`; while (seen.has(id)) id += 'x'; seen.add(id)
    return { id, name: String(p?.name ?? '').trim().slice(0, 40) || `প্যাকেজ ${i + 1}`, ai: int(p?.ai, 10000), images: int(p?.images, 10000), papers: int(p?.papers, 10000),
      prices: Object.fromEntries(PLAN_MONTHS.map((m) => [String(m), price(p?.prices?.[m])])) }
  })
}
export function cleanPacks(v: unknown): CreditPack[] {
  if (!Array.isArray(v)) return creditPacks()
  const seen = new Set<string>()
  return v.slice(0, 6).map((p, i) => {
    // 'custom' is kept for the teacher's own amount
    let id = slug(p?.id, i, 'c'); while (seen.has(id) || id === 'custom') id += 'x'; seen.add(id)
    return { id, credits: Math.max(1, int(p?.credits, 100000)), price: price(p?.price) }
  })
}

/** The teacher's package while it runs (a package the admin has since removed no longer counts). */
export function activePackage(userId: number): (Package & { until: number }) | null {
  const u = db.prepare('SELECT package_id, package_until FROM users WHERE id = ?').get(userId) as { package_id: string | null; package_until: number | null } | undefined
  if (!u?.package_id || (u.package_until ?? 0) <= Date.now()) return null
  const p = packages().find((x) => x.id === u.package_id) ?? retired().find((x) => x.id === u.package_id)
  return p ? { ...p, until: u.package_until! } : null
}
export const creditsOf = (userId: number) => (db.prepare('SELECT credits FROM users WHERE id = ?').get(userId) as { credits: number } | undefined)?.credits ?? 0

/** The limits for one teacher: the admin's own numbers for them, else the site's; a running package raises them. */
/** The teacher's free-plan limits, before any package: the admin's own numbers for them, else the site's. */
export function ownLimits(userId: number) {
  const base = freeLimits()
  const u = db.prepare('SELECT free_ai, free_images, free_papers FROM users WHERE id = ?').get(userId) as { free_ai: number | null; free_images: number | null; free_papers: number | null } | undefined
  return { aiPerDay: u?.free_ai ?? base.aiPerDay, imagesPerDay: u?.free_images ?? base.imagesPerDay, papers: u?.free_papers ?? base.papers }
}
export function limitsFor(userId: number) {
  const own = ownLimits(userId)
  const pk = activePackage(userId)
  return pk ? { aiPerDay: Math.max(own.aiPerDay, pk.ai), imagesPerDay: Math.max(own.imagesPerDay, pk.images), papers: Math.max(own.papers, pk.papers) } : own
}

/** Bangladesh time is UTC+6 all year (no daylight saving): the day starts at Dhaka midnight, wherever the server runs. */
const BD = 6 * 3600_000
export const startOfDay = (now = Date.now()) => { const d = now + BD; return d - (d % 86400_000) - BD }
export const bn = (n: number) => String(n).replace(/[0-9]/g, (x) => '০১২৩৪৫৬৭৮৯'[Number(x)])

/** AI jobs and pages used today. A job is one teacher action, even when it takes several AI calls. */
export function usedToday(userId: number) {
  const since = startOfDay()
  const row = db.prepare(`SELECT COUNT(DISTINCT COALESCE(NULLIF(run, ''), NULLIF(job, ''), 'r' || id)) jobs, COALESCE(SUM(images), 0) images
    FROM ai_usage WHERE user_id = ? AND ok IN (1, 2) AND created_at >= ?`).get(userId, since) as { jobs: number; images: number }
  return { ai: row.jobs, images: row.images }
}

/** The most questions one teacher action may ask for, across all its calls (a full board paper is 80). */
export const JOB_QUESTIONS = 80
/**
 * A job id is usable for 20 minutes and 15 calls, for question-making tasks only, and its calls together may ask
 * for at most JOB_QUESTIONS questions: one id cannot stand for a whole day of work.
 */
function jobOpen(userId: number, job: string, task = 'generate', questions = 0): boolean {
  if (task !== 'generate' && task !== 'analyze') return false
  const r = db.prepare('SELECT MIN(created_at) first, COUNT(*) n, COALESCE(SUM(questions), 0) q FROM ai_usage WHERE user_id = ? AND job = ? AND ok IN (1, 2)').get(userId, job) as { first: number | null; n: number; q: number }
  return r.first !== null && Date.now() - r.first < 20 * 60_000 && r.n < 15 && r.q + questions <= JOB_QUESTIONS
}

/** Throws when this AI call is over the teacher's limits. `pages` = pictures or pages sent. */
export function checkAiLimits(user: User, job: string, pages: number, jobPages = 0, task = 'generate', questions = 0) {
  // the admin's own per-teacher daily limit applies to every plan
  const personal = user.dailyAiLimit ?? Number(getSetting('default_ai_limit') ?? 0)
  const used = usedToday(user.id)
  const continuing = !!job && jobOpen(user.id, job, task, questions)
  if (personal && !continuing && used.ai >= personal)
    throw new AiError('limit', `আজকের AI ব্যবহারের সীমা (${bn(personal)} বার) শেষ। কাল আবার চেষ্টা করুন।`)
  if (user.plan !== 'free') return
  const lim = limitsFor(user.id)
  const where = activePackage(user.id) ? 'আপনার প্যাকেজে' : 'ফ্রি প্ল্যানে'
  // parts of one job run at the same time: the first check covers the pages of the whole job
  const need = continuing ? pages : Math.max(pages, jobPages)
  // past the day's limits, credits pay: 1 for the AI use, 1 for each extra picture
  const aiCost = !continuing && used.ai >= lim.aiPerDay ? 1 : 0
  const imgCost = need ? Math.max(0, Math.min(need, used.images + need - lim.imagesPerDay)) : 0
  const credits = creditsOf(user.id)
  if (aiCost + imgCost <= credits) return
  const more = credits ? ` আপনার ${bn(credits)} ক্রেডিট আছে, এই কাজে দরকার ${bn(aiCost + imgCost)}।` : ''
  if (aiCost)
    throw new AiError('plan_limit', `${where} দিনে ${bn(lim.aiPerDay)} বার AI ব্যবহার করা যায়। আজকের সীমা শেষ।${more} আরো ব্যবহারের জন্য সাবস্ক্রিপশন পাতা থেকে প্যাকেজ বা ক্রেডিট নিন।`)
  throw new AiError('plan_limit', `${where} দিনে ${bn(lim.imagesPerDay)}টি ছবি/পাতা দেওয়া যায়। আজ আর ${bn(Math.max(0, lim.imagesPerDay - used.images))}টি বাকি।${more} আরো ব্যবহারের জন্য সাবস্ক্রিপশন পাতা থেকে প্যাকেজ বা ক্রেডিট নিন।`)
}

/**
 * Books an AI call before it runs, in the same step as checkAiLimits (no await in between), so calls sent at
 * the same moment cannot all pass the limit: the use is counted and credits are taken now.
 * release() gives the booking back when the call fails.
 */
export function reserveAi(user: User, task: string, job: string, pages: number, questions = 0) {
  let cost = 0
  const isNew = !job || !jobOpen(user.id, job, task, questions)
  if (user.plan === 'free') {
    const lim = limitsFor(user.id), used = usedToday(user.id)
    cost = (isNew && used.ai >= lim.aiPerDay ? 1 : 0) + Math.max(0, Math.min(pages, used.images + pages - lim.imagesPerDay))
    if (cost && db.prepare('UPDATE users SET credits = credits - ? WHERE id = ? AND credits >= ?').run(cost, user.id, cost).changes !== 1)
      throw new AiError('plan_limit', 'ক্রেডিট যথেষ্ট নেই। সাবস্ক্রিপশন পাতা থেকে ক্রেডিট নিন।')
  }
  // the run id names one AI use (all calls of one job share it); questions carry it, so sharing them can be rewarded
  const prev = isNew ? undefined : db.prepare('SELECT run FROM ai_usage WHERE user_id = ? AND job = ? AND run IS NOT NULL ORDER BY id LIMIT 1').get(user.id, job) as { run: string } | undefined
  const run = prev?.run ?? randomBytes(12).toString('hex')
  const id = Number(db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, created_at, job, images, questions, run) VALUES(?, NULL, ?, 2, ?, ?, ?, ?, ?)')
    .run(user.id, task, Date.now(), job || null, pages, questions, run).lastInsertRowid)
  return {
    id, cost, run,
    release() {
      db.prepare('DELETE FROM ai_usage WHERE id = ? AND ok = 2').run(id)
      if (cost) db.prepare('UPDATE users SET credits = credits + ? WHERE id = ?').run(cost, user.id)
    },
  }
}

/** Free accounts keep a limited number of saved papers. Saving an existing paper is always allowed. */
export function canSavePaper(user: User, paperId: string): boolean {
  if (user.plan !== 'free') return true
  if (db.prepare('SELECT 1 FROM papers WHERE id = ? AND owner_id = ?').get(paperId, user.id)) return true
  const n = (db.prepare('SELECT COUNT(*) n FROM papers WHERE owner_id = ?').get(user.id) as { n: number }).n
  return n < limitsFor(user.id).papers
}

/** Plan lengths on offer and their prices (prices are set by the admin; '' = not set yet). */
export const PLAN_MONTHS = [1, 6, 12] as const
export function prices(): Record<string, string> {
  return Object.fromEntries(PLAN_MONTHS.map((m) => [String(m), getSetting(`price_${m}`) ?? '']))
}
export function paymentInfo() {
  return { bkash: getSetting('pay_bkash') ?? '', nagad: getSetting('pay_nagad') ?? '', upay: getSetting('pay_upay') ?? '', note: getSetting('pay_note') ?? '' }
}

/** Adds months without running past the end of a short month (31 Jan + 1 month = 28/29 Feb, not 3 Mar). */
export function addMonths(from: number, months: number) {
  const d = new Date(from), day = d.getDate()
  d.setDate(1); d.setMonth(d.getMonth() + months)
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return d.getTime()
}

/** Approving a package adds its months (from today, or from the current end of the same package). */
export function extendPackage(userId: number, pkgId: string, months: number) {
  const u = db.prepare('SELECT package_id, package_until FROM users WHERE id = ?').get(userId) as { package_id: string | null; package_until: number | null } | undefined
  if (!u) return
  const from = Math.max(Date.now(), u.package_id === pkgId ? u.package_until ?? 0 : 0)
  db.prepare('UPDATE users SET package_id = ?, package_until = ? WHERE id = ?').run(pkgId, addMonths(from, months), userId)
}
export const addCredits = (userId: number, n: number) => db.prepare('UPDATE users SET credits = credits + ? WHERE id = ?').run(n, userId)

/** Approving a request adds its months to the plan (from today, or from the current end if later). */
export function extendPlan(userId: number, months: number) {
  const u = db.prepare('SELECT plan_kind, plan_until FROM users WHERE id = ?').get(userId) as { plan_kind: string; plan_until: number | null } | undefined
  if (!u || u.plan_kind === 'unlimited') return
  const from = Math.max(Date.now(), u.plan_kind === 'paid' ? u.plan_until ?? 0 : 0)
  db.prepare("UPDATE users SET plan_kind = 'paid', plan_until = ? WHERE id = ?").run(addMonths(from, months), userId)
}

// ---------- share reward ----------
/** Default for the admin's share reward: sharing the questions of this many different AI uses earns 1 credit. */
export const SHARE_RUNS_PER_CREDIT = 5
/** The admin's share reward setting: AI uses shared for 1 credit, 0 = reward off, at most 100. */
export function shareRunsPerCredit() {
  const v = getSetting('share_runs_per_credit')
  if (v === undefined || v.trim() === '') return SHARE_RUNS_PER_CREDIT
  const n = Math.floor(Number(asciiDigits(v).trim()))
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : SHARE_RUNS_PER_CREDIT
}
// share_runs_paid = shared uses already turned into credits (or passed over while the reward was off), so a new
// ratio only counts uses shared after the last credit; before this column the ratio was always 5
{
  const cols = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!cols.has('share_runs_paid')) {
    db.exec('ALTER TABLE users ADD COLUMN share_runs_paid INTEGER NOT NULL DEFAULT 0')
    db.prepare('UPDATE users SET share_runs_paid = share_credited * ?').run(SHARE_RUNS_PER_CREDIT)
  }
}
const shareRuns = (userId: number) => (db.prepare('SELECT COUNT(*) n FROM share_rewards WHERE user_id = ?').get(userId) as { n: number }).n
/**
 * Counts the AI uses whose questions this teacher has shared, and adds 1 credit for every shareRunsPerCredit().
 * Only real uses count: the run id on a shared question must be one the server gave this same teacher for a
 * question-making call that finished. A use counts once, for ever (also after unshare, delete or sharing again).
 * Uses shared while the reward is off (0) never pay. Admins are left out. Returns the credits added now.
 */
export function rewardSharedRuns(userId: number): number {
  const u = db.prepare('SELECT role, share_runs_paid FROM users WHERE id = ?').get(userId) as { role: string; share_runs_paid: number } | undefined
  if (!u || u.role === 'admin') return 0
  db.prepare(`INSERT OR IGNORE INTO share_rewards(user_id, run_id, created_at)
    SELECT DISTINCT q.owner_id, a.run, ? FROM questions q
    JOIN ai_usage a ON a.run = json_extract(q.data, '$.aiRun') AND a.user_id = q.owner_id AND a.ok = 1 AND a.task IN ('generate', 'analyze')
    WHERE q.owner_id = ? AND q.shared = 1 AND json_extract(q.data, '$.aiRun') IS NOT NULL`).run(Date.now(), userId)
  const runs = shareRuns(userId), per = shareRunsPerCredit()
  if (!per) {
    db.prepare('UPDATE users SET share_runs_paid = ? WHERE id = ? AND share_runs_paid < ?').run(runs, userId, runs)
    return 0
  }
  const due = Math.floor((runs - u.share_runs_paid) / per)
  if (due <= 0) return 0
  // the guard on share_runs_paid keeps two saves at once from paying the same credit twice
  const r = db.prepare('UPDATE users SET credits = credits + ?, share_credited = share_credited + ?, share_runs_paid = share_runs_paid + ? WHERE id = ? AND share_runs_paid = ?')
    .run(due, due, due * per, userId, u.share_runs_paid)
  return r.changes ? due : 0
}
/** How far the teacher is from the next share credit; null while the admin has the reward off. */
export function shareProgress(userId: number) {
  const per = shareRunsPerCredit()
  if (!per) return null
  const runs = shareRuns(userId)
  const u = db.prepare('SELECT share_credited n, share_runs_paid paid FROM users WHERE id = ?').get(userId) as { n: number; paid: number } | undefined
  return { runs, earned: u?.n ?? 0, perCredit: per, toNext: per - (Math.max(0, runs - (u?.paid ?? 0)) % per) }
}
