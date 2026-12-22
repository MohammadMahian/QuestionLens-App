// What admins did, for later checking: logins, key and money changes, settings. Never a key, password or code.
// Also the emails that tell the admins at once about a login from a new address and about any AI key change.
import type { Request } from 'express'
import { db, getSetting } from './db.ts'
import { mailReady, sendMail } from './mail.ts'

/** Field names whose values are never written down (only that they were sent). */
const SECRET = /(key|pass|secret|token|code|otp|totp|cookie|auth)/i

/**
 * A key typed inside a value (an AI address pasted with "?key=…", "user:pass@" in a URL, a "Bearer …" or a
 * well-known key prefix) is blanked too: the field name alone does not catch those.
 */
export const hideInlineSecrets = (s: string) => s
  .replace(/([?&#](?:key|api[_-]?key|apikey|token|access_token|secret|password|pass|auth)=)[^&#\s"']+/gi, '$1***')
  .replace(/(\/\/)[^/@\s:]+:[^/@\s]+@/g, '$1***@')
  .replace(/(bearer\s+)[A-Za-z0-9._~+/-]{8,}/gi, '$1***')
  .replace(/\b(sk|pk|rk|gsk|xai|nvapi|hf|or)[-_][A-Za-z0-9_\-.]{6,}/gi, '***')
  .replace(/\bAIza[0-9A-Za-z_-]{10,}/g, '***')

/** The detail made safe to keep: secret fields become true/false, long text is cut, at most 2,000 characters in all. */
export function cleanDetail(d: unknown, depth = 0): unknown {
  if (d === null || d === undefined || typeof d === 'number' || typeof d === 'boolean') return d
  if (typeof d === 'string') { const s = hideInlineSecrets(d); return s.length > 200 ? s.slice(0, 200) + '…' : s }
  if (depth > 3) return '…'
  if (Array.isArray(d)) return d.slice(0, 20).map((x) => cleanDetail(x, depth + 1))
  if (typeof d === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(d as Record<string, unknown>).slice(0, 40))
      out[k] = SECRET.test(k) ? (v === undefined || v === null || v === '' ? false : true) : cleanDetail(v, depth + 1)
    return out
  }
  return String(d).slice(0, 200)
}
const detailJson = (d: unknown) => { const s = JSON.stringify(cleanDetail(d ?? {})); return s.length > 2000 ? s.slice(0, 2000) : s }

export interface AuditRow { id: number; adminId: number | null; adminName: string | null; action: string; target: string; ip: string; createdAt: number; detail: unknown }

/** One line in the audit log. `who` is the request (its admin and address) or an explicit admin id and address. */
export function audit(who: Request | { adminId: number | null; ip: string }, action: string, target: string | number = '', detail: unknown = {}) {
  const adminId = 'adminId' in who ? who.adminId : who.user?.id ?? null
  const ip = 'adminId' in who ? who.ip : who.ip ?? ''
  try {
    db.prepare('INSERT INTO admin_audit(admin_id, action, target, ip, created_at, detail) VALUES(?, ?, ?, ?, ?, ?)')
      .run(adminId, action.slice(0, 60), String(target).slice(0, 200), String(ip).slice(0, 64), Date.now(), detailJson(detail))
  } catch (e) { console.error('audit write failed:', (e as Error).message) }
}

export function listAudit(action = '', limit = 200): AuditRow[] {
  const rows = db.prepare(`SELECT a.*, u.name admin_name FROM admin_audit a LEFT JOIN users u ON u.id = a.admin_id
    ${action ? 'WHERE a.action = ?' : ''} ORDER BY a.id DESC LIMIT ?`).all(...(action ? [action, limit] : [limit])) as
    { id: number; admin_id: number | null; admin_name: string | null; action: string; target: string; ip: string; created_at: number; detail: string }[]
  return rows.map((r) => ({ id: r.id, adminId: r.admin_id, adminName: r.admin_name, action: r.action, target: r.target, ip: r.ip, createdAt: r.created_at, detail: (() => { try { return JSON.parse(r.detail) } catch { return {} } })() }))
}
export const auditActions = () => (db.prepare('SELECT DISTINCT action FROM admin_audit ORDER BY action').all() as { action: string }[]).map((r) => r.action)

/** True when this admin has never logged in from this address before (checked before the new login is written). */
export const isNewAdminIp = (adminId: number, ip: string) =>
  !db.prepare("SELECT 1 FROM admin_audit WHERE admin_id = ? AND action = 'login_ok' AND ip = ? LIMIT 1").get(adminId, ip)

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Emails every active admin with an address (when mail is set up). Never waits, never fails the caller. */
export function alertAdmins(subject: string, lines: string[]) {
  if (!mailReady()) return
  const to = (db.prepare("SELECT email FROM users WHERE role = 'admin' AND active = 1 AND email != ''").all() as { email: string }[]).map((r) => r.email)
  if (!to.length) return
  const brand = (getSetting('mail_from') || 'QuestionLens').replace(/["\r\n]/g, '')
  const text = [...lines, '', 'If this was not you, change the admin password and check AI keys now. · আপনি না হলে এখনই অ্যাডমিন পাসওয়ার্ড বদলান ও AI key দেখুন।'].join('\n')
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a">${lines.map((l) => `<p>${esc(l)}</p>`).join('')}<p style="color:#b91c1c">If this was not you, change the admin password and check AI keys now.<br>আপনি না হলে এখনই অ্যাডমিন পাসওয়ার্ড বদলান ও AI key দেখুন।</p></div>`
  for (const addr of to) sendMail(addr, `${brand} — ${subject}`, text, html).catch((e) => console.error('admin alert mail failed:', (e as Error).message))
}
