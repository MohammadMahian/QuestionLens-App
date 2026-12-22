// Payment-approved greeting: the mail text for each kind, what an approval turned on, and notices only their owner can see or close.
// Runs on a throwaway database file, never the real one; no mail is sent (mail is not set up here).
import { describe, it, expect, beforeAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-notices-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

let db: typeof import('./db.ts')['db']
let mail: typeof import('./mail.ts')
let notices: typeof import('./notices.ts')
let uid = 0
const user = (email = '') => Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at, plan_kind, email) VALUES(?, 'Rahim', 'x', 'teacher', ?, 'free', ?)").run(`n${++uid}`, Date.now(), email).lastInsertRowid)
const sub = (userId: number, kind: string, item = '', itemName = '', credits = 0) => Number(db.prepare("INSERT INTO subscriptions(user_id, username, kind, item, item_name, credits, months, amount, method, sender, trx_id, status, created_at) VALUES(?, '', ?, ?, ?, ?, 1, '100', 'bkash', '1234', ?, 'approved', ?)")
  .run(userId, kind, item, itemName, credits, `TRX${uid}${kind.toUpperCase()}`, Date.now()).lastInsertRowid)
const until = Date.UTC(2027, 0, 15, 6)

beforeAll(async () => {
  db = (await import('./db.ts')).db
  mail = await import('./mail.ts')
  notices = await import('./notices.ts')
  return () => { try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

describe('approved mail text', () => {
  it('package: name, end date and TrxID, Bangla before English', () => {
    const m = mail.approvedMail('Rahim', { kind: 'package', name: 'Standard', until, trx: 'AB12CD34' })
    expect(m.text).toContain('প্রিয় Rahim,')
    expect(m.text).toContain('"Standard" প্যাকেজ')
    expect(m.text).toContain('the "Standard" package, valid until 15 January 2027')
    expect(m.text).toContain('AB12CD34')
    expect(m.text.indexOf('পেমেন্ট অনুমোদিত')).toBeLessThan(m.text.indexOf('Payment approved'))
    expect(m.html.indexOf('প্রিয় Rahim')).toBeLessThan(m.html.indexOf('Hi Rahim'))
    expect(m.html).toContain('<html lang="bn">')
    expect(m.subject).toContain('Payment approved')
  })
  it('credits: added and new balance, Bangla digits in the Bangla part', () => {
    const m = mail.approvedMail('Rahim', { kind: 'credits', added: 120, balance: 135, trx: 'X1' })
    expect(m.text).toContain('Added: 120 credits. Your balance is now 135 credits.')
    expect(m.text).toContain('যোগ হয়েছে: ১২০ ক্রেডিট। এখন আপনার মোট ক্রেডিট ১৩৫।')
  })
  it('unlimited: end date, or none when there is none', () => {
    expect(mail.approvedMail('R', { kind: 'unlimited', until, trx: 'X2' }).text).toContain('the unlimited plan, valid until 15 January 2027.')
    expect(mail.approvedMail('R', { kind: 'unlimited', until: null, trx: 'X2' }).text).toContain('Activated: the unlimited plan.')
  })
  it('escapes HTML in names and has no link button', () => {
    const m = mail.approvedMail('<b>x</b>', { kind: 'credits', added: 1, balance: 1, trx: 'X3' })
    expect(m.html).not.toContain('<b>x</b>')
    expect(m.html).not.toMatch(/<a href="[^"]*#\//)
  })
})

describe('approval info', () => {
  it('reads each kind after the change is saved (own amount credits too)', () => {
    const u = user()
    db.prepare('UPDATE users SET credits = 135, package_until = ?, plan_until = ? WHERE id = ?').run(until, until, u)
    expect(notices.approvedInfo(sub(u, 'credits', 'custom', 'নিজের মতো', 120))?.info).toEqual({ kind: 'credits', added: 120, balance: 135, trx: expect.any(String) })
    expect(notices.approvedInfo(sub(u, 'package', 'p1', 'Standard'))?.info).toMatchObject({ kind: 'package', name: 'Standard', until })
    expect(notices.approvedInfo(sub(u, 'unlimited'))?.info).toMatchObject({ kind: 'unlimited', until })
  })
  it('is null when the teacher is gone', () => {
    const id = sub(user(), 'credits', 'c1', '', 10)
    db.prepare('UPDATE subscriptions SET user_id = NULL WHERE id = ?').run(id)
    expect(notices.approvedInfo(id)).toBeNull()
  })
})

describe('notices', () => {
  it('greeting adds one notice for the teacher, without mail set up', () => {
    const u = user('t@example.com')
    notices.greetApproved(sub(u, 'credits', 'c1', '', 10))
    const list = notices.unseenNotices(u)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'payment_approved', data: { kind: 'credits', added: 10 } })
  })
  it('only the owner sees and closes a notice', () => {
    const a = user(), b = user()
    notices.addNotice(a, 'payment_approved', { kind: 'credits', added: 5, balance: 5, trx: 'T' })
    const [n] = notices.unseenNotices(a)
    expect(notices.unseenNotices(b)).toEqual([])
    expect(notices.markNoticeSeen(b, n.id)).toBe(false)
    expect(notices.unseenNotices(a)).toHaveLength(1)
    expect(notices.markNoticeSeen(a, n.id)).toBe(true)
    expect(notices.unseenNotices(a)).toEqual([])
    expect(notices.markNoticeSeen(a, 999999)).toBe(false)
  })
})
