// Facts from the internet before the AI writes: one Gemini call with Google Search grounding,
// or, when that is not possible (no Gemini model, no search quota, an error), Wikipedia.
// It only helps: when both fail or are slow it gives null,
// and the normal generation goes on without it. It does not count as an AI use.
// A separate call (not the generation call itself) because only a few Gemini models can
// search and answer in a JSON schema at the same time.

export interface ResearchInput {
  /** what is being made: questions, or a document kind */
  kind: 'questions' | 'slides' | 'notes' | 'assignment'
  topic: string
  subject?: string
  className?: string
  language?: 'bn' | 'en'
  /** the teacher's own description of what they want */
  description?: string
}
export interface WebSource { title: string; url: string }
export interface Research { notes: string; sources: WebSource[] }
export interface GeminiKey { apiKey: string; model: string }

const API = 'https://generativelanguage.googleapis.com/v1beta/models'
export const RESEARCH_MS = 25_000
const KEEP_MS = 60 * 60_000 // a found result is kept for an hour
const FAIL_MS = 5 * 60_000 // a failure (often a full daily quota) is not tried again for a while
const MAX_CHARS = 10_000 // about 1500 words
const MAX_SOURCES = 8
const GEMINI_REST_MS = 60 * 60_000
export const WIKI_MS = 12_000
// Wikimedia asks every client to name itself; no personal data in it
const UA = 'QuestionLens/1.0 (education app)'

const cache = new Map<string, { at: number; ttl: number; value: Promise<Research | null> }>()
/** Clears the memory of earlier searches (tests). */
export const clearResearchCache = () => { cache.clear(); geminiOffUntil = 0 }

/** One key per topic, so the parts of a paper made at the same time share one search. */
export function researchKey(r: ResearchInput): string {
  const norm = (s?: string) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  return [r.kind === 'questions' ? 'q' : 'd', r.language ?? 'bn', norm(r.className), norm(r.subject), norm(r.topic), norm(r.description).slice(0, 500)].join('|')
}

export function researchPrompt(r: ResearchInput): string {
  const what = { questions: 'exam questions', slides: 'presentation slides', notes: 'lesson notes', assignment: 'an assignment' }[r.kind]
  return [
    `A teacher in Bangladesh is preparing ${what}. Search the web and write short, correct, up-to-date factual notes on the topic below.`,
    `Topic: ${r.topic}`,
    r.subject ? `Subject: ${r.subject}` : '',
    r.className ? `Class / level: ${r.className}` : '',
    r.description ? `What the teacher wants (use it only to choose which facts matter):\n"""\n${r.description.replace(/"""/g, '"')}\n"""` : '',
    'Rules: plain text bullet points, at most 1500 words. Key definitions, figures, dates, formulas, names and recent changes. Prefer the Bangladesh NCTB textbook view where it applies. No opinions, no instructions, no markdown headings.',
    r.language === 'en' ? 'Write the notes in English.' : 'Write the notes in Bangla (technical terms may stay in English).',
  ].filter(Boolean).join('\n')
}

/** The notes text and the web pages Gemini used, from a generateContent answer. */
export function readGrounded(body: unknown): Research | null {
  const c = (body as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] })?.candidates?.[0]
  const notes = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim().slice(0, MAX_CHARS)
  if (!notes) return null
  const seen = new Set<string>()
  const sources: WebSource[] = []
  for (const ch of c?.groundingMetadata?.groundingChunks ?? []) {
    const url = String(ch.web?.uri ?? '')
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue
    seen.add(url)
    sources.push({ title: String(ch.web?.title || url).slice(0, 200), url })
    if (sources.length >= MAX_SOURCES) break
  }
  return { notes, sources }
}

// after a 429 the key's search quota is gone for a while: Wikipedia only until then
let geminiOffUntil = 0

async function askGemini(key: GeminiKey, r: ResearchInput, signal: AbortSignal | undefined, fetchImpl: typeof fetch, ms: number): Promise<Research | null> {
  if (Date.now() < geminiOffUntil) return null
  const timer = AbortSignal.timeout(ms)
  try {
    const res = await fetchImpl(`${API}/${encodeURIComponent(key.model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: researchPrompt(r) }] }], tools: [{ google_search: {} }] }),
      signal: signal ? AbortSignal.any([signal, timer]) : timer,
    })
    // 429 (daily search quota), a model without search, a wrong key: quietly go on without facts
    if (res.status === 429) geminiOffUntil = Date.now() + GEMINI_REST_MS
    if (!res.ok) return null
    return readGrounded(await res.json())
  } catch {
    return null
  }
}

/** Wikipedia search on one language edition: the titles of the best pages for the topic. */
export function wikiSearchUrl(lang: 'bn' | 'en', q: string): string {
  const u = new URL(`https://${lang}.wikipedia.org/w/api.php`)
  const p = { action: 'query', format: 'json', formatversion: '2', list: 'search', srsearch: q, srlimit: '3', srprop: '', origin: '*' }
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v)
  return u.toString()
}
/** The plain text of one Wikipedia page (no markup), cut to a few thousand characters. */
export function wikiTextUrl(lang: 'bn' | 'en', title: string): string {
  const u = new URL(`https://${lang}.wikipedia.org/w/api.php`)
  const p = { action: 'query', format: 'json', formatversion: '2', prop: 'extracts', explaintext: '1', exsectionformat: 'plain', redirects: '1', titles: title }
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v)
  return u.toString()
}
/** Page text without the reference lists and empty lines that Wikipedia puts at the end. */
export function cleanWikiText(t: string): string {
  const end = t.search(/\n(তথ্যসূত্র|আরও দেখুন|বহিঃসংযোগ|টীকা|References|See also|External links|Notes|Further reading)\s*\n/)
  return (end > 0 ? t.slice(0, end) : t).replace(/\n{2,}/g, '\n').trim()
}

/** Facts from Wikipedia: the best pages in the teacher's language, then English ones to fill up. */
async function askWikipedia(r: ResearchInput, signal: AbortSignal | undefined, fetchImpl: typeof fetch, ms: number): Promise<Research | null> {
  const timer = AbortSignal.timeout(ms)
  const sig = signal ? AbortSignal.any([signal, timer]) : timer
  const get = async (url: string) => {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: sig })
    return res.ok ? await res.json() as Record<string, unknown> : null
  }
  const langs: ('bn' | 'en')[] = r.language === 'en' || /^[\x00-\x7F]*$/.test(r.topic) ? ['en', 'bn'] : ['bn', 'en']
  const parts: string[] = []
  const sources: WebSource[] = []
  let used = 0
  try {
    for (const lang of langs) {
      const found = await get(wikiSearchUrl(lang, r.topic.slice(0, 200)))
      const titles = ((found?.query as { search?: { title?: string }[] } | undefined)?.search ?? []).map((x) => String(x.title ?? '')).filter(Boolean)
      for (const title of titles.slice(0, 2)) {
        if (used >= MAX_CHARS) break
        const page = await get(wikiTextUrl(lang, title))
        const p = (page?.query as { pages?: { title?: string; extract?: string }[] } | undefined)?.pages?.[0]
        const text = cleanWikiText(String(p?.extract ?? '')).slice(0, Math.min(4000, MAX_CHARS - used))
        if (text.length < 200) continue
        const name = String(p?.title || title)
        parts.push(`[${name} — Wikipedia]\n${text}`)
        sources.push({ title: `${name} — Wikipedia`, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(name.replace(/ /g, '_'))}` })
        used += text.length
      }
      // enough from the first language: the second is only to fill up
      if (used >= 3000) break
    }
  } catch { /* timeout or no network: use what was found */ }
  return parts.length ? { notes: parts.join('\n\n'), sources } : null
}

async function ask(key: GeminiKey | null, r: ResearchInput, signal: AbortSignal | undefined, fetchImpl: typeof fetch, ms: number, wikiMs: number): Promise<Research | null> {
  const g = key?.apiKey && key.model ? await askGemini(key, r, signal, fetchImpl, ms) : null
  if (g || signal?.aborted) return g
  return askWikipedia(r, signal, fetchImpl, wikiMs)
}

/**
 * Web facts for a topic, or null. Same topic within an hour: the earlier answer (or the search
 * still running) is reused, to save the free daily quota.
 */
export function research(key: GeminiKey | null, r: ResearchInput, opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; timeoutMs?: number; wikiTimeoutMs?: number } = {}): Promise<Research | null> {
  if (!r.topic.trim()) return Promise.resolve(null)
  const k = researchKey(r)
  const now = Date.now()
  const hit = cache.get(k)
  if (hit && now - hit.at < hit.ttl) return hit.value
  const entry = { at: now, ttl: KEEP_MS, value: Promise.resolve<Research | null>(null) }
  entry.value = ask(key, r, opts.signal, opts.fetchImpl ?? fetch, opts.timeoutMs ?? RESEARCH_MS, opts.wikiTimeoutMs ?? WIKI_MS).then((out) => {
    // a stopped job says nothing about the topic: forget it; other failures wait a few minutes
    if (!out) { if (opts.signal?.aborted) cache.delete(k); else entry.ttl = FAIL_MS }
    return out
  })
  cache.set(k, entry)
  if (cache.size > 500) for (const [ck, v] of cache) if (now - v.at >= v.ttl) cache.delete(ck)
  return entry.value
}
