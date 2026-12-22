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
    expect(plan.shareProgress(u.id)!.runs).toBe(2)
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
    expect(plan.shareProgress(u.id)!.runs).toBe(0)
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

describe('share reward setting (admin)', () => {
  let setSetting: typeof import('./db.ts')['setSetting']
  beforeAll(async () => { setSetting = (await import('./db.ts')).setSetting; return () => setSetting('share_runs_per_credit', '') })
  it('defaults to 5 and follows the admin number', () => {
    setSetting('share_runs_per_credit', '')
    expect(plan.shareRunsPerCredit()).toBe(5)
    setSetting('share_runs_per_credit', '২')
    expect(plan.shareRunsPerCredit()).toBe(2)
    const u = user()
    for (let i = 0; i < 5; i++) save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(2) // 4 uses paid, 1 waiting
    expect(plan.shareProgress(u.id)).toMatchObject({ runs: 5, earned: 2, perCredit: 2, toNext: 1 })
  })
  it('a new ratio counts only uses not paid yet', () => {
    setSetting('share_runs_per_credit', '5')
    const u = user()
    for (let i = 0; i < 5; i++) save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(1)
    setSetting('share_runs_per_credit', '1') // a lower number later does not pay the old uses again
    expect(plan.rewardSharedRuns(u.id)).toBe(0)
    save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(1)
    expect(credits(u)).toBe(2)
  })
  it('0 = off: nothing is paid, and shares made while off never pay later', () => {
    setSetting('share_runs_per_credit', '0')
    const u = user()
    for (let i = 0; i < 3; i++) save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(0)
    expect(plan.shareProgress(u.id)).toBeNull()
    setSetting('share_runs_per_credit', '2')
    expect(plan.rewardSharedRuns(u.id)).toBe(0)
    save(u, aiUse(u)); save(u, aiUse(u))
    expect(plan.rewardSharedRuns(u.id)).toBe(1)
    expect(credits(u)).toBe(1)
  })
})

describe('credit settings check', () => {
  it('accepts good numbers, Bangla digits included', () => {
    expect(plan.creditSettingsError({ credit_rate: '0.5', credit_min_taka: '৩০', share_runs_per_credit: '0' })).toBeNull()
    expect(plan.creditSettingsError({})).toBeNull()
  })
  it('refuses bad ones', () => {
    expect(plan.creditSettingsError({ credit_rate: '0' })).toMatch(/০.০১/)
    expect(plan.creditSettingsError({ credit_rate: '101' })).not.toBeNull()
    expect(plan.creditSettingsError({ credit_rate: '' })).not.toBeNull()
    expect(plan.creditSettingsError({ credit_min_taka: '0' })).not.toBeNull()
    expect(plan.creditSettingsError({ credit_min_taka: '2.5' })).not.toBeNull()
    expect(plan.creditSettingsError({ credit_min_taka: String(CUSTOM_MAX_TAKA + 1) })).not.toBeNull()
    expect(plan.creditSettingsError({ share_runs_per_credit: '-1' })).not.toBeNull()
    expect(plan.creditSettingsError({ share_runs_per_credit: '101' })).not.toBeNull()
    expect(plan.creditSettingsError({ share_runs_per_credit: '' })).not.toBeNull()
  })
  it('the least amount must buy at least 1 credit', () => {
    expect(plan.creditSettingsError({ credit_rate: '0.01', credit_min_taka: '30' })).toMatch(/অন্তত ১ ক্রেডিট/)
    expect(plan.creditSettingsError({ credit_rate: '0.01', credit_min_taka: '100' })).toBeNull()
  })
})
