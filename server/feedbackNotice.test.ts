// The admin's reply or "done" on a teacher's feedback becomes a one-time notice for that teacher.
// Runs on a throwaway database file, never the real one.
import { describe, it, expect, beforeAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const file = join(tmpdir(), `ql-feedback-test-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file

let replyNotice: typeof import('./routes/feedback.ts')['replyNotice']
beforeAll(async () => {
  const { db } = await import('./db.ts')
  replyNotice = (await import('./routes/feedback.ts')).replyNotice
  return () => { try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

const before = { id: 7, title: 'Word file breaks', status: 'new', reply: '' }
describe('feedback reply notice', () => {
  it('a new reply is told', () => {
    expect(replyNotice(before, { status: 'seen', reply: 'Fixed, please try again' })).toEqual({ id: 7, title: 'Word file breaks', status: 'seen', reply: 'Fixed, please try again' })
  })
  it('marking done is told, even with no reply', () => {
    expect(replyNotice(before, { status: 'done', reply: '' })).toMatchObject({ status: 'done' })
  })
  it('nothing new is not told again', () => {
    expect(replyNotice(before, { status: 'seen', reply: '' })).toBeNull()
    expect(replyNotice({ ...before, status: 'done', reply: 'ok' }, { status: 'done', reply: 'ok ' })).toBeNull()
  })
  it('a changed reply is told', () => {
    expect(replyNotice({ ...before, reply: 'old' }, { status: 'new', reply: 'new answer' })).not.toBeNull()
  })
})
