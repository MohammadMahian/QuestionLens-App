// One-time notices for a teacher (shown once on the site, then marked seen), and the greeting sent when a payment is approved.
import { db } from './db.ts'
import { packages, retiredPackages } from './plan.ts'
import { mailReady, sendMail, approvedMail, type Approved } from './mail.ts'

export interface UserNotice { id: number; kind: string; data: unknown; createdAt: number }

export function addNotice(userId: number, kind: string, data: unknown) {
  db.prepare('INSERT INTO user_notices(user_id, kind, data, created_at) VALUES(?, ?, ?, ?)').run(userId, kind, JSON.stringify(data), Date.now())
}

/** A teacher's own notices not seen yet, oldest first. */
export function unseenNotices(userId: number): UserNotice[] {
  const rows = db.prepare('SELECT id, kind, data, created_at FROM user_notices WHERE user_id = ? AND seen_at IS NULL ORDER BY id LIMIT 20').all(userId) as { id: number; kind: string; data: string; created_at: number }[]
  return rows.map((r) => ({ id: r.id, kind: r.kind, data: JSON.parse(r.data), createdAt: r.created_at }))
}

/** Marks one notice seen; only its owner can. Returns false when it is not theirs (or does not exist). */
export function markNoticeSeen(userId: number, id: number): boolean {
  return Number(db.prepare('UPDATE user_notices SET seen_at = COALESCE(seen_at, ?) WHERE id = ? AND user_id = ?').run(Date.now(), id, userId).changes) > 0
}

/** What an approved request turned on, read after the change was saved. Null when the request or teacher is gone. */
export function approvedInfo(subId: number): { userId: number; name: string; email: string; info: Approved } | null {
  const s = db.prepare('SELECT user_id, kind, item, item_name, credits, trx_id FROM subscriptions WHERE id = ?').get(subId) as { user_id: number | null; kind: string; item: string; item_name: string; credits: number; trx_id: string } | undefined
  if (!s?.user_id) return null
  const u = db.prepare('SELECT name, email, credits, package_until, plan_until FROM users WHERE id = ?').get(s.user_id) as { name: string; email: string; credits: number; package_until: number | null; plan_until: number | null } | undefined
  if (!u) return null
  let info: Approved
  if (s.kind === 'package') {
    const name = s.item_name || [...packages(), ...retiredPackages()].find((p) => p.id === s.item)?.name || s.item
    info = { kind: 'package', name, until: u.package_until, trx: s.trx_id }
  } else if (s.kind === 'credits') info = { kind: 'credits', added: s.credits, balance: u.credits, trx: s.trx_id } // a pack or the teacher's own amount ('custom')
  else info = { kind: 'unlimited', until: u.plan_until, trx: s.trx_id }
  return { userId: s.user_id, name: u.name, email: u.email, info }
}

/** After an approval is saved: a notice on the site and, when mail is set up, a thank-you mail. Never throws. */
export function greetApproved(subId: number) {
  try {
    const a = approvedInfo(subId)
    if (!a) return
    addNotice(a.userId, 'payment_approved', a.info)
    if (!a.email || !mailReady()) return
    const m = approvedMail(a.name, a.info)
    sendMail(a.email, m.subject, m.text, m.html).catch((e) => console.error('payment greeting mail failed:', (e as Error).message))
  } catch (e) { console.error('payment greeting failed:', (e as Error).message) }
}
