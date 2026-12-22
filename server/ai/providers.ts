// One interface over Claude, OpenAI, Gemini and any OpenAI-compatible API.
// Memory and instructions are built elsewhere (prompt.ts) and passed in as `system`,
// so every model gets the same rules.
import { AI_SCHEMA, DOC_SCHEMA, type ProviderKind } from '../../shared/types.ts'
import { assertPublicUrl, BlockedUrl } from '../netguard.ts'

export interface ProviderConfig { kind: ProviderKind; baseUrl: string; apiKey: string; model: string }
export interface AiImage { mediaType: string; base64: string }
/** reasoning: how long the model may "think" before answering (OpenRouter only). 'off' is fastest. */
/** doc: the answer is a document (slides, assignment) instead of questions */
export interface AiCall { system: string; text: string; images: AiImage[]; signal?: AbortSignal; reasoning?: 'off' | 'low' | 'default'; doc?: boolean }
export interface AiOutput { json: unknown; tokensIn: number; tokensOut: number }

export class AiError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try { return JSON.parse(t) } catch {
    const s = t.indexOf('{'), e = t.lastIndexOf('}')
    // broken JSON inside the braces is a bad answer too (not a connection problem), so the next model is tried
    if (s >= 0 && e > s) try { return JSON.parse(t.slice(s, e + 1)) } catch { /* reported below */ }
    throw new AiError('bad_output', 'AI থেকে সঠিক JSON আসেনি')
  }
}

/**
 * Error text from an AI service can repeat the key (whole or in part) or the private address it was sent to.
 * It reaches teachers and logs, so both, and anything that looks like a key, are blanked out first.
 */
export function redactSecrets(text: string, key = '', baseUrl = ''): string {
  let s = String(text ?? '')
  if (key && key.length >= 6) s = s.split(key).join('***')
  if (key && key.length >= 12) for (const part of [key.slice(0, 8), key.slice(-6)]) s = s.split(part).join('***')
  if (baseUrl) s = s.split(baseUrl).join('[AI address]')
  return s
    .replace(/\b(sk|pk|rk|gsk|xai|nvapi|hf|or)[-_][A-Za-z0-9_\-*.]{6,}/gi, '***')
    .replace(/\bAIza[0-9A-Za-z_\-]{10,}/g, '***')
    .replace(/([?&](key|api_key|apikey|token|access_token)=)[^&\s"']+/gi, '$1***')
    .replace(/(bearer\s+)[A-Za-z0-9._\-]{8,}/gi, '$1***')
    .replace(/\b[A-Za-z0-9_\-]{32,}\b/g, '***')
}

function mapError(err: unknown): AiError {
  if (err instanceof AiError) return err
  if (err instanceof BlockedUrl) return new AiError('blocked_url', err.message)
  const e = err as { status?: number; name?: string; message?: string; code?: string }
  if (e?.name === 'AbortError' || e?.name === 'APIUserAbortError') return new AiError('aborted', 'থামানো হয়েছে')
  const s = e?.status
  if (s === 401) return new AiError('auth', 'API key সঠিক নয়')
  if (s === 403) return new AiError('permission', 'এই key দিয়ে মডেলটি ব্যবহারের অনুমতি নেই')
  if (s === 404) return new AiError('model', 'মডেল খুঁজে পাওয়া যায়নি — মডেলের নাম যাচাই করুন')
  if (s === 429) return new AiError('rate_limit', 'অনেক বেশি অনুরোধ — কিছুক্ষণ পরে চেষ্টা করুন')
  if (s === 400) return new AiError('bad_request', `অনুরোধে সমস্যা: ${e.message ?? ''}`)
  if (s && s >= 500) return new AiError('server', 'AI সার্ভারে সমস্যা — পরে চেষ্টা করুন')
  return new AiError('connection', `AI সার্ভারে সংযোগ হয়নি: ${e?.message ?? ''}`)
}

// Busy or flaky servers (free tiers, proxies) often succeed on a later try.
const RETRYABLE = new Set(['rate_limit', 'server', 'connection', 'bad_output'])
const RETRY_DELAYS: number[] = [] // no waiting on a busy model: the /ai/run route switches to the next one at once

/** The base URL must still lead to a public address (Gemini has none: it always goes to Google). */
/** A redirect could lead the call (and its key) to any address: AI calls never follow one. */
const noRedirect = ((url: string | URL | Request, init?: RequestInit) => fetch(url, { ...init, redirect: 'error' })) as typeof fetch
const guardAddress = (p: ProviderConfig) => (p.kind === 'gemini' ? Promise.resolve() : assertPublicUrl(p.baseUrl))

export async function callAi(p: ProviderConfig, c: AiCall): Promise<AiOutput> {
  for (let attempt = 0; ; attempt++) {
    try {
      await guardAddress(p)
      if (p.kind === 'anthropic') return await callAnthropic(p, c)
      if (p.kind === 'gemini') return await callGemini(p, c)
      return await callOpenAi(p, c)
    } catch (err) {
      const e = mapError(err)
      e.message = redactSecrets(e.message, p.apiKey, p.baseUrl)
      if (!RETRYABLE.has(e.code) || attempt >= RETRY_DELAYS.length || c.signal?.aborted) throw e
      await new Promise((r) => setTimeout(r, RETRY_DELAYS[attempt]))
      if (c.signal?.aborted) throw new AiError('aborted', 'থামানো হয়েছে')
    }
  }
}

async function callAnthropic(p: ProviderConfig, c: AiCall): Promise<AiOutput> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: p.apiKey, fetch: noRedirect, ...(p.baseUrl ? { baseURL: p.baseUrl } : {}) })
  const content = [
    ...c.images.map((im) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: im.mediaType as 'image/jpeg', data: im.base64 } })),
    { type: 'text' as const, text: c.text },
  ]
  const stream = client.messages.stream({
    model: p.model,
    max_tokens: 16000,
    system: c.system,
    messages: [{ role: 'user', content }],
    output_config: { format: { type: 'json_schema', schema: c.doc ? DOC_SCHEMA : AI_SCHEMA } },
  } as Parameters<typeof client.messages.stream>[0], { signal: c.signal })
  const msg = await stream.finalMessage()
  if (msg.stop_reason === 'refusal') throw new AiError('refusal', 'AI অনুরোধটি প্রত্যাখ্যান করেছে')
  if (msg.stop_reason === 'max_tokens') throw new AiError('max_tokens', 'উত্তর অনেক বড় হয়ে গেছে — কম পাতা বা কম প্রশ্ন দিয়ে আবার চেষ্টা করুন')
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
  return { json: parseJson(text), tokensIn: msg.usage.input_tokens, tokensOut: msg.usage.output_tokens }
}

async function callOpenAi(p: ProviderConfig, c: AiCall): Promise<AiOutput> {
  const { default: OpenAI } = await import('openai')
  // maxRetries 0: retries and model switching are handled by callAi and the /ai/run route
  const client = new OpenAI({ apiKey: p.apiKey || 'none', fetch: noRedirect, maxRetries: 0, ...(p.baseUrl ? { baseURL: p.baseUrl } : {}) })
  const content = [
    { type: 'text' as const, text: c.text },
    ...c.images.map((im) => ({ type: 'image_url' as const, image_url: { url: `data:${im.mediaType};base64,${im.base64}` } })),
  ]
  const messages = [
    { role: 'system' as const, content: c.system },
    { role: 'user' as const, content: c.images.length ? content : c.text },
  ]
  // without max_tokens some servers use a small default and cut the JSON off mid-way
  const r = c.reasoning ?? 'off'
  const think = /openrouter\.ai/.test(p.baseUrl) && r !== 'default' ? { reasoning: r === 'off' ? { enabled: false } : { effort: 'low' } } : {}
  let base: Record<string, unknown> = { model: p.model, messages, max_tokens: 16000, ...think }
  const schema = { type: 'json_schema', json_schema: { name: c.doc ? 'document' : 'questions', strict: true, schema: (c.doc ? DOC_SCHEMA : AI_SCHEMA) as unknown as Record<string, unknown> } }
  const ask = (format: Record<string, unknown>) =>
    client.chat.completions.create({ ...base, response_format: format } as unknown as Parameters<typeof client.chat.completions.create>[0], { signal: c.signal }) as Promise<import('openai').OpenAI.Chat.ChatCompletion>
  // Some OpenAI-compatible servers only know json_object; retry once with that.
  const withPlainJson = async (err: unknown) => {
    if ((err as { status?: number }).status !== 400 || p.kind === 'openai') throw err
    return ask({ type: 'json_object' })
  }
  let res
  try {
    res = await ask(schema)
  } catch (err) {
    // some models cannot turn thinking off: ask again with light thinking
    if (/reasoning is mandatory/i.test(String((err as Error)?.message)) && 'reasoning' in base) {
      base = { ...base, reasoning: { effort: 'low' } }
      try { res = await ask(schema) } catch (e2) { res = await withPlainJson(e2) }
    } else res = await withPlainJson(err)
  }
  const choice = res.choices[0]
  if (choice?.finish_reason === 'length') throw new AiError('max_tokens', 'উত্তর অনেক বড় হয়ে গেছে — কম প্রশ্ন দিয়ে আবার চেষ্টা করুন')
  const msg = choice?.message as { content?: string | null; refusal?: string | null } | undefined
  if (msg?.refusal) throw new AiError('refusal', 'AI অনুরোধটি প্রত্যাখ্যান করেছে')
  return { json: parseJson(msg?.content ?? ''), tokensIn: res.usage?.prompt_tokens ?? 0, tokensOut: res.usage?.completion_tokens ?? 0 }
}

async function callGemini(p: ProviderConfig, c: AiCall): Promise<AiOutput> {
  const { GoogleGenAI } = await import('@google/genai')
  const ai = new GoogleGenAI({ apiKey: p.apiKey })
  const parts = [
    ...c.images.map((im) => ({ inlineData: { mimeType: im.mediaType, data: im.base64 } })),
    { text: c.text },
  ]
  const res = await ai.models.generateContent({
    model: p.model,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction: c.system,
      responseMimeType: 'application/json',
      responseJsonSchema: c.doc ? DOC_SCHEMA : AI_SCHEMA,
      abortSignal: c.signal,
    },
  })
  const text = res.text ?? ''
  if (!text) throw new AiError('refusal', 'AI কোনো উত্তর দেয়নি')
  return { json: parseJson(text), tokensIn: res.usageMetadata?.promptTokenCount ?? 0, tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0 }
}

export async function listModels(p: ProviderConfig): Promise<string[]> {
  try {
    await guardAddress(p)
    if (p.kind === 'anthropic') {
      const { default: Anthropic } = await import('@anthropic-ai/sdk')
      const client = new Anthropic({ apiKey: p.apiKey, fetch: noRedirect, ...(p.baseUrl ? { baseURL: p.baseUrl } : {}) })
      const out: string[] = []
      for await (const m of client.models.list({ limit: 100 })) out.push(m.id)
      return out
    }
    if (p.kind === 'gemini') {
      const { GoogleGenAI } = await import('@google/genai')
      const ai = new GoogleGenAI({ apiKey: p.apiKey })
      const out: string[] = []
      for await (const m of await ai.models.list()) if (m.name) out.push(m.name.replace(/^models\//, ''))
      return out
    }
    const { default: OpenAI } = await import('openai')
    const client = new OpenAI({ apiKey: p.apiKey || 'none', fetch: noRedirect, ...(p.baseUrl ? { baseURL: p.baseUrl } : {}) })
    const out: string[] = []
    for await (const m of client.models.list()) out.push(m.id)
    return out.sort()
  } catch (err) {
    const e = mapError(err)
    e.message = redactSecrets(e.message, p.apiKey, p.baseUrl)
    throw e
  }
}
