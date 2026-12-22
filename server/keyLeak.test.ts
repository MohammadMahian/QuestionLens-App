// An AI service's error that repeats the key must never reach the teacher, the usage log (ai_usage.error) or
// the server log. The AI call is replaced by a fake that throws a made-up key back; nothing leaves this computer.
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'

const file = join(tmpdir(), `ql-keyleak-${process.pid}-${Date.now()}.db`)
process.env.QL_DB = file
// made up; slashes, plus and equals so the general "looks like a key" patterns cannot hide it by luck
const FAKE_KEY = 'fake/KEY+value=9q8w7e'
const FAKE_URL = 'https://ai.example.test/v1'

vi.mock('./ai/providers.ts', async (orig) => {
  const real = await orig<typeof import('./ai/providers.ts')>()
  // a plain Error (not an AiError), the path that used to copy the message as it was
  return { ...real, callAi: vi.fn(async () => { throw new Error(`upstream refused key ${FAKE_KEY} at ${FAKE_URL}/chat`) }) }
})

let base = ''
let db: typeof import('./db.ts')['db']
beforeAll(async () => {
  ;({ db } = await import('./db.ts'))
  const { encrypt } = await import('./auth.ts')
  const { ai } = await import('./routes/ai.ts')
  const express = (await import('express')).default
  const uid = Number(db.prepare("INSERT INTO users(username, name, password_hash, role, created_at) VALUES('adm', 'A', 'x', 'admin', ?)").run(Date.now()).lastInsertRowid)
  db.prepare("INSERT INTO providers(name, kind, base_url, api_key_enc, model, created_at) VALUES('Fake', 'custom', ?, ?, 'fake-model', ?)").run(FAKE_URL, encrypt(FAKE_KEY), Date.now())
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => { req.user = { id: uid, role: 'admin', username: 'adm', name: 'A', plan: 'unlimited' } as never; next() })
  app.use('/api/ai', ai)
  const server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return () => { server.close(); try { db.close(); rmSync(file, { force: true }) } catch { /* left for the OS */ } }
})

describe('AI keys never leak through errors', () => {
  it('the answer, ai_usage.error and the console hold no part of the key or the address', async () => {
    const logged: string[] = []
    const spies = (['log', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logged.push(a.map(String).join(' ')) }))
    try {
      const r = await fetch(`${base}/api/ai/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: 'generate', request: { className: '', subject: 'Bangla', chapter: '', type: 'mcq', counts: { easy: 1, medium: 0, hard: 0 }, notes: '' }, job: 'j1' }) })
      const body = await r.text()
      expect(body).toMatch(/error/)
      const stored = (db.prepare('SELECT COALESCE(error, \'\') e FROM ai_usage').all() as { e: string }[]).map((x) => x.e).join('\n')
      expect(stored.length).toBeGreaterThan(0)
      for (const text of [body, stored, logged.join('\n')]) {
        expect(text).not.toContain(FAKE_KEY)
        expect(text).not.toContain('9q8w7e')
        expect(text).not.toContain('ai.example.test')
      }
    } finally { spies.forEach((s) => s.mockRestore()) }
  }, 30_000)
})
