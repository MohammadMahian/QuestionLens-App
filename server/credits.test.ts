// Credits by the taka (own amount) and the share reward (questions of 5 different AI uses shared = 1 credit).
// Runs on a throwaway database file, never the real one.
import { describe, it, expect, beforeAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import { takaToCredits, CUSTOM_MAX_TAKA } from '../shared/credits.ts'

const file = join(tmpdir(), `ql-credits-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

type Plan = typeof import('./plan.ts')
let plan: Plan
let db: typeof import('./db.ts')['db']
let uid = 0
const user = (role: 'teacher' | 'admin' = 'teacher') => {
  const id = Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at, plan_kind) VALUES(?, 'T', 'x', ?, ?, 'free')").run(`c${++uid}`, role, Date.now()).lastInsertRowid)
  return { id, plan: role === 'admin' ? 'unlimited' : 'free', role, dailyAiLimit: null } as never as Parameters<Plan['reserveAi']>[0]
}
/** One finished AI use; returns its run id. */
const aiUse = (u: ReturnType<typeof user>, task = 'generate', job = '') => {
  const b = plan.reserveAi(u, task, job, 0)
  db.prepare('UPDATE ai_usage SET ok = 1 WHERE id = ?').run(b.id)
  return b.run
}
let qid = 0
/** A question saved by the teacher, carrying a run id, shared or not. */
const save = (u: ReturnType<typeof user>, run: string | undefined, shared = 1) => {
  const id = `q${++qid}`
  db.prepare('INSERT INTO questions(id, owner_id, shared, data, class_name, subject, type, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, u.id, shared, JSON.stringify({ id, type: 'mcq', stem: 's', items: [], ...(run ? { aiRun: run } : {}) }), '', '', 'mcq', Date.now(), Date.now())
  return id
}
const credits = (u: ReturnType<typeof user>) => plan.creditsOf(u.id)

beforeAll(async () => {
  const m = await import('./db.ts'); db = m.db
  m.setSetting('free_ai_per_day', '1000') // the uses here are about sharing, not daily limits
  plan = await import('./plan.ts')
  return () => { try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

describe('own amount: taka to credits', () => {
  it('reads Bangla and ASCII digits, commas and spaces', () => {
    expect(takaToCredits('৯৯', 1, 30)).toEqual({ taka: 99, credits: 99 })
    expect(takaToCredits('1,000', 1, 30)).toEqual({ taka: 1000, credits: 1000 })
    expect(takaToCredits(' ১২০ ', 1, 30)).toEqual({ taka: 120, credits: 120 })
    expect(takaToCredits(50, 1, 30)).toEqual({ taka: 50, credits: 50 })
  })
  it('keeps to the minimum and maximum', () => {
    expect(takaToCredits('29', 1, 30)).toBeNull()
    expect(takaToCredits('30', 1, 30)).toEqual({ taka: 30, credits: 30 })
    expect(takaToCredits(String(CUSTOM_MAX_TAKA), 1, 30)).not.toBeNull()
    expect(takaToCredits(String(CUSTOM_MAX_TAKA + 1), 1, 30)).toBeNull()
  })
  it('refuses what is not a whole sum', () => {
    for (const v of ['', 'abc', '50.5', '-50', '1e3', null, undefined, '৫০টাকা']) expect(takaToCredits(v, 1, 30)).toBeNull()
  })
  it('follows the rate', () => {
    expect(takaToCredits('100', 2, 30)?.credits).toBe(200)
    expect(takaToCredits('45', 0.5, 30)?.credits).toBe(22)
    expect(takaToCredits('30', 0.01, 30)).toBeNull() // less than 1 credit
  })
})

describe('share reward', () => {
  it('gives 1 credit for questions of 5 different AI uses', () => {
    const u = user()
    for (let i = 0; i < 4; i++) save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(0)
    expect(plan.shareProgress(u.id)).toMatchObject({ runs: 4, toNext: 1 })
    save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(1)
    expect(credits(u)).toBe(1)
    expect(plan.shareProgress(u.id)).toMatchObject({ runs: 5, earned: 1, toNext: 5 })
  })
  it('counts many questions of one AI use once, and all calls of one job as one use', () => {
    const u = user()
    const run = aiUse(u)
    for (let i = 0; i < 20; i++) save(u, run)
    const a = aiUse(u, 'generate', 'job-1'), b = aiUse(u, 'generate', 'job-1')
    expect(a).toBe(b)
    save(u, a); save(u, b)
    plan.rewardSharedRuns(u.id)
    expect(plan.shareProgress(u.id).runs).toBe(2)
    expect(credits(u)).toBe(0)
  })
  it('never counts a use twice: not on saving again, nor after unshare and share again', () => {
    const u = user()
    const runs = Array.from({ length: 5 }, () => aiUse(u))
    const ids = runs.map((r) => save(u, r))
    expect(plan.rewardSharedRuns(u.id)).toBe(1)
    expect(plan.rewardSharedRuns(u.id)).toBe(0)
    db.prepare('UPDATE questions SET shared = 0 WHERE owner_id = ?').run(u.id)
    db.prepare('UPDATE questions SET shared = 1 WHERE owner_id = ?').run(u.id)
    for (const r of runs) save(u, r) // the same uses on new copies
    db.prepare(`DELETE FROM questions WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids)
    expect(plan.rewardSharedRuns(u.id)).toBe(0)
    expect(credits(u)).toBe(1)
  })
  it('counts only real, finished question-making uses of the same teacher, shared', () => {
    const u = user(), other = user()
    save(u, aiUse(other)) // another teacher's use
    save(u, 'made-up-run') // not from the server
    save(u, aiUse(u, 'slides')) // not a question-making task
    save(u, aiUse(u), 0) // not shared
    save(u, undefined) // not AI-made
    const failed = plan.reserveAi(u, 'generate', '', 0) // still running / failed
    save(u, failed.run)
    plan.rewardSharedRuns(u.id)
    expect(plan.shareProgress(u.id).runs).toBe(0)
  })
  it('leaves admins out', () => {
    const a = user('admin')
    for (let i = 0; i < 5; i++) save(a, aiUse(a))
    expect(plan.rewardSharedRuns(a.id)).toBe(0)
    expect(credits(a)).toBe(0)
  })
})

describe('credit settings', () => {
  it('defaults to 1 use per taka and at least 30 taka', () => {
    expect(plan.creditRate()).toBe(1)
    expect(plan.creditMinTaka()).toBe(30)
    expect(plan.creditPacks().map((c) => [c.credits, c.price])).toEqual([[99, '99'], [199, '199'], [499, '499']])
  })
})
