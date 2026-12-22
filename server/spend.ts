// Spend guard: a cap on all AI calls of the whole site in one (Bangladesh) day, across every model, so a bug,
// an abuser or a leaked account cannot run up the bill of a paid key. Setting ai_daily_call_cap (0 = no cap).
// The admins get one email at 80% and one at 100% each day; at 100% new AI runs are refused.
import { db, getSetting, setSetting } from './db.ts'
import { startOfDay } from './plan.ts'
import { alertAdmins } from './audit.ts'

export const SPEND_CAP_MAX = 10_000_000

/** 0 below 80%, 80 from 80%, 100 at or over the cap; always 0 when there is no cap. */
export function spendLevel(used: number, cap: number): 0 | 80 | 100 {
  if (!cap || cap <= 0) return 0
  if (used >= cap) return 100
  return used >= Math.ceil(cap * 0.8) ? 80 : 0
}

export const spendCap = () => { const n = Math.floor(Number(getSetting('ai_daily_call_cap') ?? 0)); return n > 0 ? n : 0 }

// the count is read at most once a second: many teachers starting at once do not each count the day again
let cached: { at: number; day: number; used: number } | null = null
/** Model calls made today (each try on each model, failed ones too). */
export function callsToday(now = Date.now()): number {
  const day = startOfDay(now)
  if (cached && cached.day === day && now - cached.at < 1000) return cached.used
  const used = (db.prepare('SELECT COUNT(*) n FROM ai_usage WHERE created_at >= ? AND provider_id IS NOT NULL AND ok IN (0, 1)').get(day) as { n: number }).n
  cached = { at: now, day, used }
  return used
}
/** A call was just written down: the next check counts again. */
export const forgetSpendCount = () => { cached = null }

export function spendState(now = Date.now()) {
  const cap = spendCap(), used = callsToday(now)
  return { cap, used, level: spendLevel(used, cap) }
}

/** Sends the 80% / 100% email once per level per day. */
function alertOnce(level: 80 | 100, used: number, cap: number, now: number) {
  const day = startOfDay(now)
  const [d, l] = String(getSetting('spend_alert') ?? '').split(':').map(Number)
  if (d === day && l >= level) return
  setSetting('spend_alert', `${day}:${level}`)
  const bn = (n: number) => String(n).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[Number(x)])
  alertAdmins(level === 100 ? 'Daily AI cap reached · আজকের মোট AI সীমা শেষ' : 'Daily AI cap 80% used · আজকের AI সীমার ৮০% শেষ', [
    `AI calls today: ${used} of the daily cap ${cap}.${level === 100 ? ' New AI runs are refused until tomorrow (Bangladesh time) or until you raise the cap.' : ''}`,
    `আজ AI কল: ${bn(used)} / ${bn(cap)}।${level === 100 ? ' আগামীকাল পর্যন্ত (বা সীমা বাড়ানো পর্যন্ত) নতুন AI কাজ বন্ধ থাকবে।' : ''}`,
    'Admin ▸ Dashboard ▸ "Daily AI cap for the whole site". · অ্যাডমিন ▸ ড্যাশবোর্ড ▸ "সারা সাইটের দৈনিক AI কল সীমা"।',
  ])
}

/** Checks the cap (and emails at 80% / 100%). True when the day's cap is used up: no new AI run may start. */
export function spendBlocked(now = Date.now()): boolean {
  const s = spendState(now)
  if (s.level) alertOnce(s.level, s.used, s.cap, now)
  return s.level === 100
}
