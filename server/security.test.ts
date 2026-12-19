// Server checks for the money and security rules: limits, credits, packages, PDF page cleaning.
// Runs on a throwaway database file, never the real one.
import { describe, it, expect, beforeAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

type Plan = typeof import('./plan.ts')
let plan: Plan
let db: typeof import('./db.ts')['db']
let setSetting: typeof import('./db.ts')['setSetting']
let stripNavigation: typeof import('./routes/export.ts')['stripNavigation']
let uid = 0
const teacher = () => {
  const id = Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, 'T', 'x', 'teacher', ?)").run(`t${++uid}`, Date.now()).lastInsertRowid)
  return { id, plan: 'free', role: 'teacher', dailyAiLimit: null } as never as Parameters<Plan['checkAiLimits']>[0]
}
/** One AI call the way the route does it: check and book in one step, then finish or give back. */
const call = (u: ReturnType<typeof teacher>, job: string, pages: number, ok = true) => {
  plan.checkAiLimits(u, job, pages)
  const b = plan.reserveAi(u, 'generate', job, pages)
  if (ok) db.prepare('UPDATE ai_usage SET ok = 1 WHERE id = ?').run(b.id)
  else b.release()
}
const throws = (f: () => void) => { try { f(); return false } catch { return true } }

beforeAll(async () => {
  ;({ db, setSetting } = await import('./db.ts'))
  plan = await import('./plan.ts')
  ;({ stripNavigation } = await import('./routes/export.ts'))
  setSetting('free_ai_per_day', '1'); setSetting('free_images_per_day', '2')
  return () => { try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

describe('AI limits and credits', () => {
  it('blocks a second AI use on the free plan', () => {
    const u = teacher()
    call(u, 'a', 0)
    expect(throws(() => call(u, 'b', 0))).toBe(true)
  })
  it('counts a call as soon as it is booked, so calls sent together cannot all pass', () => {
    const u = teacher()
    plan.checkAiLimits(u, 'x1', 0); plan.reserveAi(u, 'generate', 'x1', 0) // still running, not finished
    expect(throws(() => { plan.checkAiLimits(u, 'x2', 0); plan.reserveAi(u, 'generate', 'x2', 0) })).toBe(true)
  })
  it('takes credits when booking and gives them back when the call fails', () => {
    const u = teacher()
    call(u, 'a', 0)
    plan.addCredits(u.id, 2)
    call(u, 'b', 0, false)
    expect(plan.creditsOf(u.id)).toBe(2)
    call(u, 'b', 0)
    expect(plan.creditsOf(u.id)).toBe(1)
    call(u, 'b', 0) // same job: no new charge
    expect(plan.creditsOf(u.id)).toBe(1)
    expect(throws(() => call(u, 'c', 3))).toBe(true) // 1 AI + 1 picture over the limit of 2 = 2, only 1 left
  })
  it('never lets credits go below zero', () => {
    const u = teacher()
    call(u, 'a', 0)
    plan.addCredits(u.id, 1)
    expect(throws(() => call(u, 'b', 3))).toBe(true)
    expect(plan.creditsOf(u.id)).toBe(1)
  })
})

describe('packages', () => {
  it('raises limits while it runs and survives being taken off sale', () => {
    const u = teacher()
    plan.extendPackage(u.id, 'basic', 1)
    expect(plan.limitsFor(u.id).aiPerDay).toBe(10)
    plan.savePackages(plan.cleanPackages([{ name: 'New', ai: 5, images: 5, papers: 5, prices: {} }]))
    expect(plan.activePackage(u.id)?.name).toBe('বেসিক')
    expect(plan.packages().some((p) => p.id === 'basic')).toBe(false)
  })
  it('gives a new package a fresh id, not an old one', () => {
    const [a] = plan.cleanPackages([{ name: 'A' }])
    expect(a.id).not.toBe('p1')
    expect(a.id).toMatch(/^p[0-9a-f]{8}$/)
  })
  it('cleans the admin input', () => {
    const [p] = plan.cleanPackages([{ id: 'x', name: '', ai: -5, images: '7', papers: 1, prices: { 1: '৳99x' } }])
    expect([p.ai, p.images, p.prices['1']]).toEqual([0, 7, '99'])
    expect(p.name).not.toBe('')
  })
})

describe('PDF page cleaning', () => {
  it('removes everything that could send the browser elsewhere', () => {
    const out = stripNavigation(`<meta http-equiv="refresh" content="0;url=http://127.0.0.1:8787/x"><base href="http://evil/">
      <link rel="prefetch" href="http://169.254.169.254/"><script>location='http://x'</script><iframe src="http://x"></iframe>
      <a href="http://x">a</a><svg><a xlink:href="http://x"><text>t</text></a></svg><form action="http://x"><button formaction="http://y">b</button></form><p>ok</p>`)
    expect(out).not.toMatch(/http:\/\//)
    expect(out).toContain('<p>ok</p>')
  })
})

describe('AI key never shown', () => {
  it('blanks the key, its parts, the private address and key-like text', async () => {
    const { redactSecrets } = await import('./ai/providers.ts')
    const key = 'test-only-key-1234567890abcdef'
    const out = redactSecrets(`Incorrect API key provided: test-onl...abcdef at https://my.private/v1?key=${key} Bearer abcdefgh12345678 sk-proj-AAAAAAAA AIzaSyDUMMYDUMMYDUMMY`, key, 'https://my.private/v1')
    expect(out).not.toMatch(/test-onl|abcdef|my\.private|abcdefgh12345678|sk-proj|AIzaSy/)
  })
})
