// Free and paid plans: what a free account may do each day, and checks used by the routes.
import { db, getSetting } from './db.ts'
import { AiError } from './ai/providers.ts'
import type { PlanKind, User } from '../shared/types.ts'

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

/** The free limits for one teacher: the admin's own numbers for them, else the site's. */
export function limitsFor(userId: number) {
  const base = freeLimits()
  const u = db.prepare('SELECT free_ai, free_images, free_papers FROM users WHERE id = ?').get(userId) as { free_ai: number | null; free_images: number | null; free_papers: number | null } | undefined
  return { aiPerDay: u?.free_ai ?? base.aiPerDay, imagesPerDay: u?.free_images ?? base.imagesPerDay, papers: u?.free_papers ?? base.papers }
}

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }
const bn = (n: number) => String(n).replace(/[0-9]/g, (x) => '০১২৩৪৫৬৭৮৯'[Number(x)])

/** AI jobs and pages used today. A job is one teacher action, even when it takes several AI calls. */
export function usedToday(userId: number) {
  const since = startOfDay()
  const row = db.prepare(`SELECT COUNT(DISTINCT COALESCE(job, 'r' || id)) jobs, COALESCE(SUM(images), 0) images
    FROM ai_usage WHERE user_id = ? AND ok = 1 AND created_at >= ?`).get(userId, since) as { jobs: number; images: number }
  return { ai: row.jobs, images: row.images }
}

/** A job id is usable for 20 minutes and 15 calls, so one id cannot stand for a whole day of work. */
function jobOpen(userId: number, job: string): boolean {
  const r = db.prepare('SELECT MIN(created_at) first, COUNT(*) n FROM ai_usage WHERE user_id = ? AND job = ? AND ok = 1').get(userId, job) as { first: number | null; n: number }
  return r.first !== null && Date.now() - r.first < 20 * 60_000 && r.n < 15
}

/** Throws when this AI call is over the teacher's limits. `pages` = pictures or pages sent. */
export function checkAiLimits(user: User, job: string, pages: number, jobPages = 0) {
  // the admin's own per-teacher daily limit applies to every plan
  const personal = user.dailyAiLimit ?? Number(getSetting('default_ai_limit') ?? 0)
  const used = usedToday(user.id)
  const continuing = !!job && jobOpen(user.id, job)
  if (personal && !continuing && used.ai >= personal)
    throw new AiError('limit', `আজকের AI ব্যবহারের সীমা (${bn(personal)} বার) শেষ — কাল আবার চেষ্টা করুন`)
  if (user.plan !== 'free') return
  const lim = limitsFor(user.id)
  if (!continuing && used.ai >= lim.aiPerDay)
    throw new AiError('plan_limit', `ফ্রি প্ল্যানে দিনে ${bn(lim.aiPerDay)} বার AI ব্যবহার করা যায় — আজকের সীমা শেষ। আনলিমিটেড ব্যবহারের জন্য সাবস্ক্রিপশন নিন।`)
  // parts of one job run at the same time: the first check covers the pages of the whole job
  const need = continuing ? pages : Math.max(pages, jobPages)
  if (need && used.images + need > lim.imagesPerDay)
    throw new AiError('plan_limit', `ফ্রি প্ল্যানে দিনে ${bn(lim.imagesPerDay)}টি ছবি/পাতা দেওয়া যায় — আজ আর ${bn(Math.max(0, lim.imagesPerDay - used.images))}টি বাকি। আনলিমিটেড ব্যবহারের জন্য সাবস্ক্রিপশন নিন।`)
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
  return { bkash: getSetting('pay_bkash') ?? '', nagad: getSetting('pay_nagad') ?? '', note: getSetting('pay_note') ?? '' }
}

/** Approving a request adds its months to the plan (from today, or from the current end if later). */
export function extendPlan(userId: number, months: number) {
  const u = db.prepare('SELECT plan_kind, plan_until FROM users WHERE id = ?').get(userId) as { plan_kind: string; plan_until: number | null } | undefined
  if (!u || u.plan_kind === 'unlimited') return
  const from = Math.max(Date.now(), u.plan_kind === 'paid' ? u.plan_until ?? 0 : 0)
  const d = new Date(from); d.setMonth(d.getMonth() + months)
  db.prepare("UPDATE users SET plan_kind = 'paid', plan_until = ? WHERE id = ?").run(d.getTime(), userId)
}
