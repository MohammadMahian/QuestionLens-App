// Question bank paging, filters and search, on an in-memory database.
import { describe, it, expect, beforeAll } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { bankRows, bankSql, filtersOf, pageOf, searchKey, PAGE_DEFAULT, PAGE_MAX } from './bankQuery.ts'

const db = new DatabaseSync(':memory:')
const ME = 1, OTHER = 2

beforeAll(() => {
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE questions(id TEXT PRIMARY KEY, owner_id INTEGER, shared INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, created_at INTEGER, updated_at INTEGER);
    INSERT INTO users VALUES(1, 'Me'), (2, 'Other');`)
  const ins = db.prepare('INSERT INTO questions VALUES(?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
  const q = (id: string, owner: number, shared: number, hidden: number, at: number, o: { stem?: string; cls?: string; sub?: string; type?: string; diff?: string; items?: string[]; chapter?: string } = {}) =>
    ins.run(id, owner, shared, hidden, JSON.stringify({ id, type: o.type ?? 'mcq', stem: o.stem ?? `প্রশ্ন ${id}`, items: (o.items ?? []).map((text, k) => ({ id: `i${k}`, text })),
      meta: { className: o.cls ?? 'নবম', subject: o.sub ?? 'গণিত', chapter: o.chapter ?? '', difficulty: o.diff ?? '' } }), o.cls ?? 'নবম', o.sub ?? 'গণিত', o.type ?? 'mcq', at)
  // 250 of my own, all at the same time (paging must still not repeat or skip one)
  for (let i = 0; i < 250; i++) q(`m${String(i).padStart(3, '0')}`, ME, 0, 0, 1000)
  q('hidden', ME, 1, 1, 2000)
  q('o-shared', OTHER, 1, 0, 3000, { stem: 'ত্রিভুজের কোণ ১৮০ ডিগ্রি', cls: 'দশম', sub: 'জ্যামিতি', type: 'cq', diff: 'hard', chapter: 'ত্রিভুজ' })
  q('o-private', OTHER, 0, 0, 4000, { stem: 'গোপন' })
  q('m-search', ME, 0, 0, 5000, { stem: 'Area of a Circle', items: ['πr²', '25 cm'], diff: 'easy' })
})

describe('bank paging', () => {
  it('reads limit/offset only when asked, with a default and a ceiling', () => {
    expect(pageOf({})).toBeNull()
    expect(pageOf({ scope: 'bank' })).toBeNull()
    expect(pageOf({ limit: '50', offset: '100' })).toEqual({ limit: 50, offset: 100 })
    expect(pageOf({ limit: 'x' })).toEqual({ limit: PAGE_DEFAULT, offset: 0 })
    expect(pageOf({ offset: '-5' })).toEqual({ limit: PAGE_DEFAULT, offset: 0 })
    expect(pageOf({ limit: '100000' })).toEqual({ limit: PAGE_MAX, offset: 0 })
  })

  it('without paging returns the whole list, newest first, as before', () => {
    const { rows, total } = bankRows(db, 'bank', ME, {}, null)
    expect(total).toBe(252) // 250 + search one (mine, not hidden) + the other teacher's shared one
    expect(rows[0].id).toBe('m-search')
    expect(rows.map((r) => r.id)).not.toContain('hidden')
    expect(rows.map((r) => r.id)).not.toContain('o-private')
  })

  it('pages through every question once, with the total', () => {
    const seen: string[] = []
    for (let off = 0; ; off += 100) {
      const { rows, total } = bankRows(db, 'mine', ME, {}, { limit: 100, offset: off })
      expect(total).toBe(251)
      seen.push(...rows.map((r) => r.id))
      if (rows.length < 100) break
    }
    expect(seen.length).toBe(251)
    expect(new Set(seen).size).toBe(251)
  })

  it('keeps the scopes apart', () => {
    expect(bankRows(db, 'shared', ME, {}, null).rows.map((r) => r.id)).toEqual(['o-shared'])
    expect(bankRows(db, 'all', ME, {}, { limit: 1, offset: 0 }).total).toBe(254)
    expect(bankSql('all', ME, {}).params).toEqual({})
  })

  it('filters by class, subject, type and difficulty (empty difficulty = not set)', () => {
    const ids = (f: Parameters<typeof bankRows>[3]) => bankRows(db, 'bank', ME, f, null).rows.map((r) => r.id)
    expect(ids({ className: 'দশম', subject: 'জ্যামিতি', type: 'cq', difficulty: 'hard' })).toEqual(['o-shared'])
    expect(ids({ difficulty: 'easy' })).toEqual(['m-search'])
    expect(ids({ difficulty: '' }).length).toBe(250)
  })

  it('searches stem, chapter and options, Bangla and ASCII digits alike, any case', () => {
    const ids = (q: string) => bankRows(db, 'bank', ME, { q }, null).rows.map((r) => r.id)
    expect(ids('circle')).toEqual(['m-search'])
    expect(ids('২৫ CM')).toEqual(['m-search'])
    expect(ids('180 ডিগ্রি')).toEqual(['o-shared'])
    expect(ids('ত্রিভুজ')).toEqual(['o-shared'])
    expect(ids('নেই এমন')).toEqual([])
    expect(searchKey('২৫ AB')).toBe('25 ab')
  })

  it('reads the filters from the query string and ignores empty ones', () => {
    expect(filtersOf({ q: '  ', className: '', subject: 'গণিত', difficulty: '', type: ['x'] })).toEqual({ subject: 'গণিত', difficulty: '' })
  })
})
