// Facts from the internet before the AI writes: one Gemini call with Google Search grounding.
// It only helps: no Gemini model, a full quota, an error or a slow answer all give null,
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

const cache = new Map<string, { at: number; ttl: number; value: Promise<Research | null> }>()
/** Clears the memory of earlier searches (tests). */
export const clearResearchCache = () => cache.clear()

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

async function ask(key: GeminiKey, r: ResearchInput, signal: AbortSignal | undefined, fetchImpl: typeof fetch, ms: number): Promise<Research | null> {
  const timer = AbortSignal.timeout(ms)
  try {
    const res = await fetchImpl(`${API}/${encodeURIComponent(key.model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: researchPrompt(r) }] }], tools: [{ google_search: {} }] }),
      signal: signal ? AbortSignal.any([signal, timer]) : timer,
    })
    // 429 (daily search quota), a model without search, a wrong key: quietly go on without facts
    if (!res.ok) return null
    return readGrounded(await res.json())
  } catch {
    return null
  }
}

/**
 * Web facts for a topic, or null. Same topic within an hour: the earlier answer (or the search
 * still running) is reused, to save the free daily quota.
 */
export function research(key: GeminiKey | null, r: ResearchInput, opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<Research | null> {
  if (!key?.apiKey || !key.model || !r.topic.trim()) return Promise.resolve(null)
  const k = researchKey(r)
  const now = Date.now()
  const hit = cache.get(k)
  if (hit && now - hit.at < hit.ttl) return hit.value
  const entry = { at: now, ttl: KEEP_MS, value: Promise.resolve<Research | null>(null) }
  entry.value = ask(key, r, opts.signal, opts.fetchImpl ?? fetch, opts.timeoutMs ?? RESEARCH_MS).then((out) => {
    // a stopped job says nothing about the topic: forget it; other failures wait a few minutes
    if (!out) { if (opts.signal?.aborted) cache.delete(k); else entry.ttl = FAIL_MS }
    return out
  })
  cache.set(k, entry)
  if (cache.size > 500) for (const [ck, v] of cache) if (now - v.at >= v.ttl) cache.delete(ck)
  return entry.value
}
