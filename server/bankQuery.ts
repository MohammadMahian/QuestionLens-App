// The question bank list: which questions a teacher sees, the bank page's filters and search, and paging.
// Kept apart from the route so the SQL can be tested on a throwaway database.
import type { DatabaseSync } from 'node:sqlite'

export type BankScope = 'bank' | 'mine' | 'shared' | 'all'
export interface BankFilters { q?: string; className?: string; subject?: string; type?: string; difficulty?: string }
export interface BankPage { limit: number; offset: number }

export const PAGE_DEFAULT = 100, PAGE_MAX = 500

const BN = '০১২৩৪৫৬৭৮৯'
/** "২৫" finds "25" and the other way round: Bangla digits become ASCII, letters lower case (as the bank page did). */
export const searchKey = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).toLowerCase()

/** limit/offset from the query string; null when the caller asked for no paging (the whole list, as before). */
export function pageOf(query: Record<string, unknown>): BankPage | null {
  if (query.limit === undefined && query.offset === undefined) return null
  const n = Math.floor(Number(query.limit))
  const o = Math.floor(Number(query.offset))
  return { limit: n > 0 ? Math.min(n, PAGE_MAX) : PAGE_DEFAULT, offset: o > 0 ? o : 0 }
}

/** The filters the bank page sends; a missing one does not filter. An empty difficulty means "not set". */
export function filtersOf(query: Record<string, unknown>): BankFilters {
  const f: BankFilters = {}
  for (const k of ['q', 'className', 'subject', 'type', 'difficulty'] as const) if (typeof query[k] === 'string') f[k] = String(query[k]).slice(0, 200)
  if (f.q !== undefined && !f.q.trim()) delete f.q
  for (const k of ['className', 'subject', 'type'] as const) if (f[k] === '') delete f[k]
  return f
}

// the searchable text of a question: its stem, chapter and every item, Bangla digits as ASCII, lower case
const TEXT = (() => {
  let e = "lower(COALESCE(json_extract(q.data, '$.stem'), '') || ' ' || COALESCE(json_extract(q.data, '$.meta.chapter'), '') || ' ' || COALESCE((SELECT group_concat(json_extract(i.value, '$.text'), ' ') FROM json_each(q.data, '$.items') i), ''))"
  for (let d = 0; d < 10; d++) e = `replace(${e}, '${BN[d]}', '${d}')`
  return e
})()

export function bankSql(scope: BankScope, me: number, f: BankFilters) {
  const params: Record<string, string | number> = {}
  const where = [scope === 'mine' ? '(q.owner_id = :me AND q.hidden = 0)' : scope === 'shared' ? '(q.shared = 1 AND q.owner_id != :me)'
    : scope === 'bank' ? '((q.owner_id = :me AND q.hidden = 0) OR (q.shared = 1 AND q.owner_id != :me))' : '1']
  if (scope !== 'all') params.me = me
  if (f.className !== undefined) { where.push('q.class_name = :className'); params.className = f.className }
  if (f.subject !== undefined) { where.push('q.subject = :subject'); params.subject = f.subject }
  if (f.type !== undefined) { where.push('q.type = :type'); params.type = f.type }
  if (f.difficulty !== undefined) { where.push("COALESCE(json_extract(q.data, '$.meta.difficulty'), '') = :difficulty"); params.difficulty = f.difficulty }
  if (f.q !== undefined) { where.push(`instr(${TEXT}, :needle) > 0`); params.needle = searchKey(f.q.trim()) }
  return { where: where.join(' AND '), params }
}

export interface QRow { id: string; owner_id: number; shared: number; data: string; owner_name: string }

/** Newest first. With a page: that page and the total; without: every row (the old answer). */
export function bankRows(db: DatabaseSync, scope: BankScope, me: number, f: BankFilters, page: BankPage | null): { rows: QRow[]; total: number } {
  const { where, params } = bankSql(scope, me, f)
  const from = `FROM questions q JOIN users u ON u.id = q.owner_id WHERE ${where}`
  // id breaks ties so the pages never repeat or skip a question with the same time
  const sql = `SELECT q.*, u.name owner_name ${from} ORDER BY q.updated_at DESC, q.id DESC`
  if (!page) {
    const rows = db.prepare(sql).all(params) as unknown as QRow[]
    return { rows, total: rows.length }
  }
  const rows = db.prepare(`${sql} LIMIT :limit OFFSET :offset`).all({ ...params, limit: page.limit, offset: page.offset }) as unknown as QRow[]
  const total = (db.prepare(`SELECT COUNT(*) n ${from}`).get(params) as { n: number }).n
  return { rows, total }
}
