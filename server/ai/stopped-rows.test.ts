// Rows written for refused or stopped runs (ok = 3) and resends of a finished job must never count as uses.
// Runs on a throwaway database file, never the real one.
import { describe, it, expect, beforeAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-test-stopped-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

let plan: typeof import('../plan.ts')
let db: typeof import('../db.ts')['db']

beforeAll(async () => {
  ;({ db } = await import('../db.ts'))
  plan = await import('../plan.ts')
  db.prepare("INSERT INTO settings(key, value) VALUES('free_ai_per_day', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run()
  return () => { try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

const teacher = () => {
  const id = Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, 'T', 'x', 'teacher', ?)").run(`s${Math.random()}`, Date.now()).lastInsertRowid)
  return { id, plan: 'free', role: 'teacher', dailyAiLimit: null } as never as Parameters<typeof plan.checkAiLimits>[0]
}

describe('refused and stopped runs', () => {
  it('are not counted as uses', () => {
    const u = teacher()
    for (const code of ['limit', 'plan_limit', 'aborted', 'email', 'busy'])
      db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, error, created_at) VALUES(?, NULL, ?, 3, ?, ?)').run(u.id, 'generate', `${code}: x`, Date.now())
    expect(plan.usedToday(u.id).ai).toBe(0)
    expect(() => plan.checkAiLimits(u, '', 0)).not.toThrow()
  })
  it('a resend booked on the same job and run counts once', () => {
    const u = teacher()
    const b = plan.reserveAi(u, 'slides', 'doc1', 0)
    db.prepare('UPDATE ai_usage SET ok = 1 WHERE id = ?').run(b.id)
    // what the route books for a resend of the same finished job
    db.prepare("INSERT INTO ai_usage(user_id, provider_id, task, ok, created_at, job, images, questions, run) VALUES(?, NULL, 'slides', 1, ?, 'doc1', 0, 0, ?)").run(u.id, Date.now(), b.run)
    expect(plan.usedToday(u.id).ai).toBe(1)
  })
})
