import { describe, it, expect, beforeEach, vi } from 'vitest'
import { research, researchKey, readGrounded, clearResearchCache, type ResearchInput } from './research.ts'

const key = { apiKey: 'test-key', model: 'gemini-test' }
const input: ResearchInput = { kind: 'slides', topic: 'Photosynthesis', subject: 'Biology', className: 'Class 9', language: 'en', description: 'for a science fair' }

const grounded = {
  candidates: [{
    content: { parts: [{ text: '- Plants make glucose from CO2 and water.' }] },
    groundingMetadata: { groundingChunks: [
      { web: { uri: 'https://example.org/a', title: 'example.org' } },
      { web: { uri: 'https://example.org/a', title: 'dup' } },
      { web: { uri: 'javascript:alert(1)', title: 'bad' } },
      { web: { uri: 'https://example.com/b' } },
    ] },
  }],
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => clearResearchCache())

describe('research', () => {
  it('returns the notes and the de-duplicated web sources', async () => {
    const f = vi.fn(async () => ok(grounded))
    const r = await research(key, input, { fetchImpl: f as unknown as typeof fetch })
    expect(r?.notes).toContain('glucose')
    expect(r?.sources).toEqual([{ title: 'example.org', url: 'https://example.org/a' }, { title: 'https://example.com/b', url: 'https://example.com/b' }])
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/models/gemini-test:generateContent')
    // the key goes in a header, never in the address
    expect(url).not.toContain('test-key')
    expect(JSON.parse(String(init.body)).tools).toEqual([{ google_search: {} }])
  })

  it('reuses the answer for the same topic instead of searching again', async () => {
    const f = vi.fn(async () => ok(grounded))
    await research(key, input, { fetchImpl: f as unknown as typeof fetch })
    await research(key, { ...input, topic: '  photosynthesis ' }, { fetchImpl: f as unknown as typeof fetch })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('shares one search between calls made at the same time', async () => {
    const f = vi.fn(async () => ok(grounded))
    const [a, b] = await Promise.all([research(key, input, { fetchImpl: f as unknown as typeof fetch }), research(key, input, { fetchImpl: f as unknown as typeof fetch })])
    expect(a).toEqual(b)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('gives null on 429 (quota used up) and does not retry at once', async () => {
    const f = vi.fn(async () => new Response('{"error":{"code":429}}', { status: 429 }))
    expect(await research(key, input, { fetchImpl: f as unknown as typeof fetch })).toBeNull()
    expect(await research(key, input, { fetchImpl: f as unknown as typeof fetch })).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('gives null when the search takes too long', async () => {
    const f = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_ok, fail) => {
      init.signal!.addEventListener('abort', () => fail(new DOMException('timed out', 'TimeoutError')))
    }))
    const t0 = Date.now()
    expect(await research(key, input, { fetchImpl: f as unknown as typeof fetch, timeoutMs: 50 })).toBeNull()
    expect(Date.now() - t0).toBeLessThan(2000)
  })

  it('gives null when the network fails or there is no Gemini model', async () => {
    const f = vi.fn(async () => { throw new TypeError('fetch failed') })
    expect(await research(key, input, { fetchImpl: f as unknown as typeof fetch })).toBeNull()
    expect(await research(null, { ...input, topic: 'Other' })).toBeNull()
  })

  it('a stopped job is forgotten, so the next one searches again', async () => {
    const c = new AbortController(); c.abort()
    const f = vi.fn(async (_u: string, init: RequestInit) => { if (init.signal?.aborted) throw new DOMException('stopped', 'AbortError'); return ok(grounded) })
    expect(await research(key, input, { fetchImpl: f as unknown as typeof fetch, signal: c.signal })).toBeNull()
    expect(await research(key, input, { fetchImpl: f as unknown as typeof fetch })).not.toBeNull()
  })
})

describe('readGrounded / researchKey', () => {
  it('no text means no facts; thought parts are skipped', () => {
    expect(readGrounded({ candidates: [{ content: { parts: [] } }] })).toBeNull()
    expect(readGrounded({ candidates: [{ content: { parts: [{ text: 'hidden', thought: true }, { text: 'fact' }] } }] })?.notes).toBe('fact')
  })
  it('questions and documents on the same topic are kept apart', () => {
    expect(researchKey({ ...input, kind: 'questions' })).not.toBe(researchKey(input))
  })
})
