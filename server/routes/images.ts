// Free pictures for slides: a search on Wikimedia Commons (freely licensed files only) and a small
// proxy that fetches the chosen picture, so the page and the PowerPoint/PDF files can use it without
// the browser talking to another site. The proxy only ever fetches from Wikimedia's own image hosts.
import { Router, type Request, type Response } from 'express'
import { requireUser } from '../auth.ts'
import { UA, MAX_BYTES, allowedImageUrl, readCommons, readOpenverse, openverseUrl, searchUrl, type ImageHit } from '../commons.ts'

const SEARCH_TTL = 60 * 60_000

// a few requests a minute per teacher is plenty: a deck has at most 26 pictures
function limiter(max: number) {
  const hits = new Map<number, { at: number; n: number }>()
  return (id: number) => {
    const now = Date.now(), h = hits.get(id)
    if (!h || now - h.at > 60_000) { hits.set(id, { at: now, n: 1 }); if (hits.size > 5000) hits.clear(); return true }
    return ++h.n <= max
  }
}
const searchOk = limiter(40), fetchOk = limiter(120)
const cache = new Map<string, { at: number; hits: ImageHit[] }>()

// Commons refuses parallel searches from one client ("cirrussearch-too-busy-error"), so the whole
// server sends them one after another, and a busy answer is tried again after a short wait.
let chain: Promise<unknown> = Promise.resolve()
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job)
  chain = run.catch(() => undefined)
  return run
}
type CommonsBody = { error?: { code?: string } } | null
async function searchCommons(q: string): Promise<CommonsBody> {
  let body: CommonsBody = null
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 800 * i))
    const r = await fetch(searchUrl(q), { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) })
    body = r.ok ? await r.json() as CommonsBody : null
    if (body && !body.error) return body
    if (body?.error?.code !== 'cirrussearch-too-busy-error' && r.status !== 429 && r.status < 500) return body
  }
  return body
}

export const images = Router()
images.use(requireUser)

images.get('/search', async (req: Request, res: Response) => {
  const q = String(req.query.q ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!q) return void res.status(400).json({ error: 'bad_request' })
  const key = q.toLowerCase()
  const c = cache.get(key)
  if (c && Date.now() - c.at < SEARCH_TTL) return void res.json({ results: c.hits })
  if (!searchOk(req.user!.id)) return void res.status(429).json({ error: 'too_many' })
  try {
    const body = await oneAtATime(() => searchCommons(q))
    // Commons answers 200 with an "error" when its search is too busy: then Openverse (same free files)
    let hits = body && !body.error ? readCommons(body) : null
    if (!hits) {
      const r = await fetch(openverseUrl(q), { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) }).catch(() => null)
      const ov = r?.ok ? await r.json().catch(() => null) : null
      if (ov) hits = readOpenverse(ov)
    }
    // a busy answer is not a real empty result, so it is not kept
    if (!hits) return void res.status(502).json({ error: 'upstream', message: 'ছবি খোঁজা যায়নি, পরে আবার চেষ্টা করুন' })
    if (cache.size > 500) cache.clear()
    cache.set(key, { at: Date.now(), hits })
    res.json({ results: hits })
  } catch {
    res.status(502).json({ error: 'upstream', message: 'ছবি খোঁজা যায়নি, পরে আবার চেষ্টা করুন' })
  }
})

images.get('/fetch', async (req: Request, res: Response) => {
  const url = String(req.query.url ?? '')
  if (!allowedImageUrl(url)) return void res.status(400).json({ error: 'bad_request' })
  if (!fetchOk(req.user!.id)) return void res.status(429).json({ error: 'too_many' })
  try {
    // no redirects: a redirect could point anywhere
    const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'error', signal: AbortSignal.timeout(20_000) })
    const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    // raster pictures only: an SVG served from this site could carry script
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return void res.status(502).json({ error: 'upstream' })
    if (Number(r.headers.get('content-length') ?? 0) > MAX_BYTES) return void res.status(413).json({ error: 'too_large' })
    const chunks: Uint8Array[] = []
    let size = 0
    for await (const ch of r.body as unknown as AsyncIterable<Uint8Array>) {
      size += ch.byteLength
      if (size > MAX_BYTES) return void res.status(413).json({ error: 'too_large' })
      chunks.push(ch)
    }
    res.setHeader('Content-Type', type)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.send(Buffer.concat(chunks))
  } catch {
    if (!res.headersSent) res.status(502).json({ error: 'upstream' })
  }
})
