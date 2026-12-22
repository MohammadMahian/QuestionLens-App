// AI endpoints for teachers. Keys never leave the server.
import { Router } from 'express'
import { db } from '../db.ts'
import { createHash } from 'node:crypto'
import { checkAiLimits, reserveAi } from '../plan.ts'
import { mailReady } from '../mail.ts'
import { decrypt, requireUser } from '../auth.ts'
import { callAi, AiError, redactSecrets, type AiImage } from '../ai/providers.ts'
import { spendBlocked, forgetSpendCount } from '../spend.ts'
import { STYLE_BY_ID } from '../../shared/qstyles.ts'
import { buildSystem, copySystem, generateText, analyzeText, copyText, improveText, docText, webFacts } from '../ai/prompt.ts'
import { research, type GeminiKey, type ResearchInput, type WebSource } from '../ai/research.ts'
import { gateFor, groupLimits, dayCount, GateBusy, TeacherRuns, DoneJobs, type ModelGate, type GateLimits, type LineStats } from '../ai/gate.ts'
import type { AiTask, DocRequest, GenerateRequest, ImproveAction, Question } from '../../shared/types.ts'

export const ai = Router()

interface PRow { id: number; name: string; kind: 'anthropic' | 'openai' | 'gemini' | 'custom'; base_url: string; api_key_enc: string; model: string; vision: number; enabled: number; is_default: number; max_parallel: number; rpm: number; rpd: number; limit_scope: string }

// ---------- automatic model switching ----------
// A model that just failed rests for a while; the next one in line takes the job.
const resting = new Map<number, number>()
import { checkHealth } from '../ai/health.ts'
import { nextAttempt, MAX_ATTEMPTS } from '../ai/retry.ts'

const REST_MS: Record<string, number> = { rate_limit: 120_000, server: 60_000, connection: 60_000, timeout: 120_000, model: 600_000, auth: 600_000, permission: 600_000 }
const ATTEMPT_MS = 150_000 // one model gets at most this long
const TOTAL_MS = 480_000 // after this, stop switching and report
const AGAIN_MS = 1500 // a short pause before the same model is asked again
// the line in front of a busy model: a longer wait goes to the next model instead; with no other model, wait at most this long
const WAIT_SEC = 30
const WAIT_CAP_MS = 120_000

// ---------- the line in front of each model, and limits shared by one account ----------
const limitsOf = (r: PRow): Partial<GateLimits> => ({ maxParallel: r.max_parallel, rpm: r.rpm, rpd: r.rpd })
/**
 * Models whose limits are for the whole account (one key on one address) share them. The account is known by a
 * sha256 of address and key, so the key itself is never kept in a map or shown anywhere.
 */
function accountOf(r: PRow): string | null {
  if (r.limit_scope !== 'account' || !r.api_key_enc) return null
  try { return createHash('sha256').update(`${r.kind}\n${r.base_url.trim().replace(/\/+$/, '')}\n${decrypt(r.api_key_enc)}`).digest('hex') } catch { return null }
}
// Calls in the last 24 hours, from the database once after a start; from then on each call is counted as it starts.
let daysLoaded = false
function loadDays() {
  if (daysLoaded) return
  daysLoaded = true
  const rows = db.prepare('SELECT provider_id p, created_at / 60000 m, COUNT(*) n FROM ai_usage WHERE provider_id IS NOT NULL AND ok != 3 AND created_at >= ? GROUP BY provider_id, m')
    .all(Date.now() - 24 * 3600_000) as { p: number; m: number; n: number }[]
  for (const r of rows) dayCount(r.p).add(r.m * 60_000, r.n)
}
/** The line of each model in `rows`, with its account's limits: the smallest set on any model of that account. */
function linesFor(rows: PRow[]): Map<number, ModelGate> {
  loadDays()
  const keys = new Map(rows.map((r) => [r.id, accountOf(r)]))
  const lines = new Map<number, ModelGate>()
  for (const r of rows) {
    const key = keys.get(r.id)
    const account = key ? { key, limits: groupLimits(rows.filter((o) => keys.get(o.id) === key).map(limitsOf)) } : undefined
    lines.set(r.id, gateFor(r.id, limitsOf(r), account))
  }
  return lines
}
const enabledRows = () => db.prepare('SELECT * FROM providers WHERE enabled = 1 ORDER BY is_default DESC, priority, id').all() as unknown as PRow[]

/**
 * Providers to try, in order: the chosen one (or the default) first, then every other enabled one.
 * A model (or account) whose calls for the day are used up is left out until old calls leave the 24 hours.
 */
function candidates(id: unknown, needVision: boolean, lines: Map<number, ModelGate>, all: PRow[]): PRow[] {
  const usable = all.filter((r) => !needVision || r.vision)
  if (!usable.length) throw new AiError('no_provider', needVision ? 'ছবি পড়তে পারে এমন কোনো AI চালু নেই' : 'কোনো AI চালু নেই')
  const rows = usable.filter((r) => !lines.get(r.id)?.dayFull())
  if (!rows.length) throw new AiError('day_limit', 'আজকের জন্য AI মডেলগুলোর কলের সীমা শেষ। আপনার আজকের সীমা বা ক্রেডিট থেকে কিছু কাটা হয়নি — কিছুক্ষণ পরে আবার চেষ্টা করুন।')
  const chosen = id ? rows.find((r) => r.id === Number(id)) : undefined
  const ordered = chosen ? [chosen, ...rows.filter((r) => r !== chosen)] : rows
  const now = Date.now()
  const awake = ordered.filter((r) => (resting.get(r.id) ?? 0) <= now)
  // if every model is resting, try them all anyway rather than giving up
  return awake.length ? [...awake, ...ordered.filter((r) => !awake.includes(r))] : ordered
}

/** The Gemini model that searches the web before writing: the first enabled one that is not resting. */
function searchKey(all: PRow[], lines: Map<number, ModelGate>): (GeminiKey & { row: PRow }) | null {
  const p = all.find((r) => r.kind === 'gemini' && (resting.get(r.id) ?? 0) <= Date.now() && !lines.get(r.id)?.dayFull())
  if (!p) return null
  try { return { apiKey: decrypt(p.api_key_enc), model: p.model, row: p } } catch { return null }
}

function toImages(list: unknown): AiImage[] {
  if (!Array.isArray(list)) return []
  return list.slice(0, 20).map((d) => {
    const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(String(d))
    if (!m) throw new AiError('bad_request', 'ছবির ফরমেট সঠিক নয়')
    return { mediaType: m[1], base64: m[2] }
  })
}

ai.get('/providers', requireUser, (_req, res) => {
  const rows = db.prepare('SELECT id, name, kind, model, vision, is_default FROM providers WHERE enabled = 1 ORDER BY is_default DESC, priority, id').all() as unknown as PRow[]
  res.json(rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, model: r.model, vision: !!r.vision, isDefault: !!r.is_default })))
})

// AI runs going on now, per teacher: at most 3 runs and 10 calls. A full paper is one run: its parts share a job id
// and run at the same time (4 parts, each may also start on a second model = up to 8 calls).
const teacherRuns = new TeacherRuns(3, 10)
// single-call jobs that just finished, so a resend after a broken line is not a second use
const doneJobs = new DoneJobs()
/** AI calls in the last hour, failed ones included, refused or stopped ones (ok = 3) not: a cap on cost. */
const callsLastHour = (userId: number) =>
  (db.prepare('SELECT COUNT(*) n FROM ai_usage WHERE user_id = ? AND created_at >= ? AND ok != 3').get(userId, Date.now() - 3600_000) as { n: number }).n
/** Runs that end with these are written down as refused or stopped (ok = 3): never counted as a use, only for the admin. */
const STOPPED = new Set(['limit', 'plan_limit', 'email', 'busy', 'gate_timeout', 'day_limit', 'spend_cap'])
const SPEND_CAP_TEXT = 'আজকের মোট AI সীমা শেষ। আপনার আজকের সীমা বা ক্রেডিট থেকে কিছু কাটা হয়নি — আগামীকাল আবার চেষ্টা করুন বা অ্যাডমিনকে জানান।'
/**
 * Any error text that may reach a teacher, the log or ai_usage.error: the model's key and address are blanked
 * (and anything that looks like a key), whatever threw it. Keys never leave the server, not even inside an error.
 */
function safeError(e: AiError, p?: PRow): AiError {
  let key = ''
  if (p?.api_key_enc) try { key = decrypt(p.api_key_enc) } catch { /* nothing to hide */ }
  e.message = redactSecrets(e.message, key, p?.base_url ?? '')
  return e
}
/** A resend of a finished job is booked on the same use: no new use, no credits, no pages. */
function sameUse(userId: number, task: string, job: string, run: string) {
  const id = Number(db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, created_at, job, images, questions, run) VALUES(?, NULL, ?, 2, ?, ?, 0, 0, ?)')
    .run(userId, task, Date.now(), job, run).lastInsertRowid)
  return { id, cost: 0, run, release() { db.prepare('DELETE FROM ai_usage WHERE id = ? AND ok = 2').run(id) } }
}
const cut = (v: unknown, max: number) => String(v ?? '').slice(0, max)
/** The same stem gives the same hash however its spaces were written. */
export const stemHash = (stem: string) => createHash('sha256').update(stem.replace(/\s+/g, ' ').trim()).digest('hex')
/** The generate/analyze request with every field limited, so no request can ask for a huge answer. */
function cleanRequest(r: GenerateRequest): GenerateRequest {
  const n = (v: unknown) => Math.min(40, Math.max(0, Math.floor(Number(v)) || 0))
  const base = { className: cut(r?.className, 60), subject: cut(r?.subject, 120), chapter: cut(r?.chapter, 300), type: r?.type,
    counts: { easy: n(r?.counts?.easy), medium: n(r?.counts?.medium), hard: n(r?.counts?.hard) }, notes: cut(r?.notes, 1500) }
  // copying the questions on the pages: no kinds or counts, the pages decide
  if (r?.photoMode === 'copy') return { ...base, counts: { easy: 0, medium: 0, hard: 0 }, photoMode: 'copy' }
  // several kinds at once: only known kinds, each with its own counts; the totals are their sum
  const parts = (Array.isArray(r?.parts) ? r.parts : []).slice(0, 12)
    .filter((p) => STYLE_BY_ID.has(String(p?.style)))
    .map((p) => ({ style: String(p.style), counts: { easy: n(p.counts?.easy), medium: n(p.counts?.medium), hard: n(p.counts?.hard) } }))
    .filter((p) => p.counts.easy + p.counts.medium + p.counts.hard > 0)
  if (!parts.length) return base
  const sum = (k: 'easy' | 'medium' | 'hard') => parts.reduce((a, p) => a + p.counts[k], 0)
  return { ...base, type: STYLE_BY_ID.get(parts[0].style)!.base, parts, counts: { easy: sum('easy'), medium: sum('medium'), hard: sum('hard') } }
}

ai.post('/run', requireUser, async (req, res) => {
  const task = req.body?.task as AiTask
  const user = req.user!
  let provider: PRow | undefined
  let booking: ReturnType<typeof reserveAi> | undefined
  let endRun: (() => void) | null = null
  const controller = new AbortController()
  res.on('close', () => { if (!res.writableFinished) controller.abort() })
  // Progress is streamed as one JSON object per line (NDJSON), so the teacher sees every step:
  // which model is working, why one failed, which one comes next.
  let streaming = false
  const send = (ev: Record<string, unknown>) => {
    if (!streaming) {
      res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' })
      res.flushHeaders()
      streaming = true
    }
    res.write(JSON.stringify(ev) + '\n')
  }
  // A blank line every 20 s while nothing else is said (waiting in a model's line, a slow model): a proxy in front
  // closes a quiet line (nginx after 60 s), and the browser would send the job again at the back of the line.
  // The browser skips blank lines.
  const beat = setInterval(() => { if (streaming && !res.writableEnded && !res.destroyed) res.write('\n') }, 20_000)
  try {
    if (!['extract', 'generate', 'analyze', 'improve', 'slides', 'assignment', 'notes'].includes(task)) throw new AiError('bad_request', 'অজানা কাজ')
    if (task === 'improve' && !(req.body?.question && typeof req.body.question === 'object')) throw new AiError('bad_request', 'কোন প্রশ্ন ঠিক করতে হবে তা আসেনি')
    // questions this call asks for: one call at most 40, one job at most JOB_QUESTIONS in all
    const asked = task === 'generate' || task === 'analyze' ? cleanRequest(req.body?.request as GenerateRequest) : null
    const questions = asked ? asked.counts.easy + asked.counts.medium + asked.counts.hard : 0
    if (questions > 40) throw new AiError('bad_request', 'একবারে সর্বোচ্চ ৪০টি প্রশ্ন চাওয়া যায়')
    const isDoc = task === 'slides' || task === 'assignment' || task === 'notes'
    let images = isDoc ? [] : toImages(req.body?.images)
    // one teacher action may take several calls (a full paper, split pages): they share a job id
    const job = String(req.body?.job ?? '').slice(0, 40)
    // pages read offline arrive as text only: count them from the text too, whatever the client says
    const sentText = task === 'analyze' ? String(req.body?.pageText ?? '') : task === 'extract' && !images.length ? String(req.body?.text ?? '') : ''
    const pages = Math.max(images.length, Math.min(50, Number(req.body?.pages) || 0), Math.min(50, Math.ceil(sentText.trim().length / 2500)))
    if (user.role !== 'admin') {
      const hourCap = user.plan === 'free' ? 60 : 300
      if (callsLastHour(user.id) >= hourCap) throw new AiError('limit', 'এক ঘণ্টায় অনেক বেশি AI চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।')
    }
    // teachers confirm their email before using AI (only once the site can send email)
    if (user.role !== 'admin' && user.email && !user.emailVerified && mailReady())
      throw new AiError('email', 'AI ব্যবহারের আগে ইমেইল যাচাই করুন। অ্যাকাউন্ট পাতায় ইমেইলে আসা ৬ সংখ্যার কোড দিন।')
    // the whole site's AI calls for today (the admin's spend guard), for everyone, admins too
    if (spendBlocked()) throw new AiError('spend_cap', SPEND_CAP_TEXT)
    // Guide pages read offline in the browser (OCR). With this text any model can analyze, even one without vision.
    const pageText = task === 'analyze' ? String(req.body?.pageText ?? '').trim().slice(0, 20000) : ''
    const allRows = enabledRows()
    const lines = linesFor(allRows)
    const list = candidates(req.body?.providerId, images.length > 0 && !pageText, lines, allRows)

    let text: string
    let ctx: { subject?: string; className?: string; type?: string; noteStyle?: 'class' | 'student' }
    // new questions on a topic and documents first look the topic up on the web (not photo or copy mode)
    let look: ResearchInput | null = null
    if (task === 'extract') {
      ctx = {}
      text = images.length ? 'এই পাতার সব প্রশ্ন আলাদা করো।' : `নিচের লেখা থেকে প্রশ্নগুলো আলাদা করো:\n\n${cut(req.body?.text, 20000)}`
    } else if (task === 'generate' || task === 'analyze') {
      const r = cleanRequest(req.body?.request as GenerateRequest)
      ctx = { subject: r.subject, className: r.className, type: r.type }
      text = task === 'analyze' ? (r.photoMode === 'copy' ? copyText(r, pageText, images.length > 0) : analyzeText(r, pageText, images.length > 0)) : generateText(r)
      if (task === 'analyze' && !images.length && !pageText) throw new AiError('bad_request', 'বিশ্লেষণের জন্য অন্তত একটি ছবি দিন')
      // the teacher's notes are left out here: a split paper sends slightly different notes per part, and the parts share one search
      if (task === 'generate' && r.chapter.trim())
        look = { kind: 'questions', topic: r.chapter, subject: r.subject, className: r.className, language: /english|ইংরেজি/i.test(r.subject) ? 'en' : 'bn' }
    } else if (isDoc) {
      const r = req.body.doc as DocRequest
      if (!String(r?.topic ?? '').trim()) throw new AiError('bad_request', 'টপিক লিখুন')
      ctx = { subject: r.subject, className: r.className, noteStyle: r.noteStyle === 'student' ? 'student' : 'class' }
      const d = { ...r, kind: task, noteStyle: r.noteStyle === 'student' ? 'student' as const : 'class' as const, topic: String(r.topic).slice(0, 300), institution: String(r.institution ?? '').slice(0, 200), notes: String(r.notes ?? '').slice(0, task === 'slides' ? 4000 : 1000), count: Math.min(25, Math.max(1, Number(r.count) || 10)) }
      text = docText(d)
      look = { kind: task, topic: d.topic, subject: cut(r.subject, 120), className: cut(r.className, 60), language: r.language === 'en' ? 'en' : 'bn', description: d.notes }
    } else {
      const q = req.body.question as Question
      ctx = { subject: q.meta?.subject, className: q.meta?.className, type: q.type }
      text = improveText(q, req.body.action as ImproveAction, cut(req.body?.note, 1000))
    }

    // one call books one use, in the same step as the limit check (no await in between).
    // A resend of the very same single-call job that just finished (the line broke after the answer) is that same use.
    const hash = task === 'generate' || task === 'analyze' ? '' : createHash('sha256').update(JSON.stringify(req.body ?? {})).digest('hex')
    if (user.role !== 'admin' && !(endRun = teacherRuns.start(user.id, job)))
      throw new AiError('limit', 'একসাথে অনেক বেশি AI কাজ চলছে। আগেরগুলো শেষ হতে দিন।')
    const sameRun = hash ? doneJobs.take(user.id, job, hash) : undefined
    if (sameRun) booking = sameUse(user.id, task, job, sameRun)
    else {
      checkAiLimits(user, job, pages, Math.min(100, Number(req.body?.jobPages) || 0), task, questions)
      booking = reserveAi(user, task, job, pages, questions)
    }

    const copyMode = task === 'analyze' && asked?.photoMode === 'copy'
    const system = copyMode ? copySystem() : buildSystem(task, ctx)
    // Web facts: one grounded Gemini search (at most ~25 s), else Wikipedia. Any failure just means writing without them.
    // It is not an extra AI use: nothing is booked or counted for it.
    let sources: WebSource[] = []
    let key = look ? searchKey(allRows, lines) : null
    if (look) {
      send({ t: 'status', bn: 'ইন্টারনেট থেকে তথ্য খুঁজছে…', en: 'Looking up facts on the internet…' })
      // the search uses the same key as the writing: it takes a place in that model's line too.
      // When the line is long it is left out (Wikipedia instead), so it never holds up the writing.
      let endSearch: (() => void) | undefined
      if (key) {
        const { row } = key
        try {
          endSearch = await lines.get(row.id)!.acquire(user.id, controller.signal, { maxWaitSec: 10, capMs: 15_000 })
        } catch {
          if (controller.signal.aborted) throw new AiError('aborted', 'থামানো হয়েছে')
          key = null
        }
      }
      const found = await research(key, look, { signal: controller.signal }).finally(() => endSearch?.())
      if (controller.signal.aborted) throw new AiError('aborted', 'থামানো হয়েছে')
      if (found) { text += '\n\n' + webFacts(found.notes); sources = found.sources }
      send(found
        ? { t: 'status', bn: `ইন্টারনেট থেকে তথ্য পাওয়া গেছে (${String(found.sources.length).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[Number(x)])}টি উৎস)`, en: `Found facts on the internet (${found.sources.length} sources)` }
        : { t: 'status', bn: 'ইন্টারনেট থেকে তথ্য পাওয়া যায়নি — নিজের জ্ঞান থেকে লিখছে', en: 'No facts found online — writing from its own knowledge' })
    }
    let lastErr: AiError | null = null
    const started = Date.now()
    send({ t: 'start', models: list.map((p) => p.name) })
    // A failed call starts again on its own on the next model (or the same one after a short pause),
    // up to MAX_ATTEMPTS calls in all, so the teacher does not have to press anything.
    const options = list.map((p) => ({ id: p.id, model: p.model, resting: (resting.get(p.id) ?? 0) > Date.now() }))
    const tried: number[] = []
    const lineOf = (j: number) => lines.get(list[j].id)!.expectedWait()
    const shortestLine = (i: number, done: number[]) => {
      const here = lineOf(i)
      if (here <= WAIT_SEC) return i
      let best = i, bestWait = here
      for (let j = 0; j < list.length; j++) {
        if (done.includes(j) || options[j].resting) continue
        const w = lineOf(j)
        if (w < bestWait) { best = j; bestWait = w }
      }
      return best
    }
    for (let i = nextAttempt(options, tried, ''); i !== null; i = nextAttempt(options, tried, lastErr?.code ?? '')) {
      if (Date.now() - started > TOTAL_MS) break
      if (spendBlocked()) throw new AiError('spend_cap', SPEND_CAP_TEXT)
      // a long line on this model: start on the awake model not tried yet whose line is shortest
      if (!tried.includes(i)) i = shortestLine(i, tried)
      const p = list[i]
      const again = tried.includes(i)
      tried.push(i)
      if (tried.length > 1) {
        send({ t: 'retry', attempt: tried.length, max: MAX_ATTEMPTS, code: lastErr?.code ?? '', name: p.name })
        if (again) await new Promise<void>((ok) => { const t = setTimeout(ok, AGAIN_MS); controller.signal.addEventListener('abort', () => { clearTimeout(t); ok() }, { once: true }) })
        if (controller.signal.aborted) throw new AiError('aborted', 'থামানো হয়েছে')
      }
      provider = p
      // wait for a free place on this model; a long line goes to the next model when there is one
      const gate = lines.get(p.id)!
      // move on after WAIT_SEC only when another model not tried yet has a clearly shorter line
      const elsewhere = tried.length < MAX_ATTEMPTS && list.some((_, j) => !tried.includes(j) && lineOf(j) + 5 < lineOf(i))
      let release: () => void
      try {
        release = await gate.acquire(user.id, controller.signal, {
          maxWaitSec: elsewhere ? WAIT_SEC : undefined, capMs: WAIT_CAP_MS,
          onWait: (w) => send({ t: 'queue', position: w.position, waitSec: w.waitSec, name: p.name }),
        })
      } catch (err) {
        if (controller.signal.aborted) throw new AiError('aborted', 'থামানো হয়েছে')
        if (!(err instanceof GateBusy)) throw err
        lastErr = new AiError(err.code, err.message)
        const next = nextAttempt(options, tried, err.code)
        send({ t: 'fail', name: p.name, code: err.code, message: err.message, next: next === null ? null : list[next].name })
        continue
      }
      send({ t: 'try', i, total: list.length, name: p.name, model: p.model, attempt: tried.length, max: MAX_ATTEMPTS })
      const attemptTimer = AbortSignal.timeout(ATTEMPT_MS)
      const signal = AbortSignal.any([controller.signal, attemptTimer])
      const t0 = Date.now()
      try {
        const out = await callAi(
          { kind: p.kind, baseUrl: p.base_url, apiKey: decrypt(p.api_key_enc), model: p.model },
          { system, text, images: p.vision ? images : [], signal, doc: isDoc },
        )
        const shape = out.json as { questions?: unknown; sections?: unknown }
        if (!Array.isArray(isDoc ? shape?.sections : shape?.questions)) throw new AiError('bad_output', 'AI থেকে সঠিক উত্তর আসেনি')
        resting.delete(p.id)
        // remember what the AI wrote, so a teacher's "AI original" can be checked before anything is learned from it
        if (!isDoc) {
          const keep = db.prepare('INSERT OR IGNORE INTO ai_outputs(hash, created_at) VALUES(?, ?)')
          for (const q of (shape.questions as { stem?: unknown }[]).slice(0, 200)) if (q?.stem) keep.run(stemHash(String(q.stem)), Date.now())
        }
        db.prepare('UPDATE ai_usage SET ok = 1, provider_id = ?, tokens_in = ?, tokens_out = ?, ms = ? WHERE id = ?')
          .run(p.id, out.tokensIn, out.tokensOut, Date.now() - t0, booking!.id)
        forgetSpendCount(); spendBlocked() // emails the admins at 80% / 100% of the day's cap
        const runId = booking!.run
        booking = undefined
        if (hash) doneJobs.remember(user.id, job, hash, runId)
        // runId: the questions keep it, so sharing them later can earn credits (checked against ai_usage).
        // Copy mode only copies questions that already exist: no run id, so sharing them earns nothing.
        send({ t: 'done', result: isDoc ? { ...(out.json as object), ...(sources.length ? { sources } : {}) } : { ...(out.json as object), ...(copyMode ? {} : { runId }) }, provider: { id: p.id, name: p.name, model: p.model } })
        return void res.end()
      } catch (err) {
        if (controller.signal.aborted) throw new AiError('aborted', 'থামানো হয়েছে')
        let e = safeError(err instanceof AiError ? err : new AiError('server', String((err as Error)?.message ?? err)), p)
        if (e.code === 'aborted' || attemptTimer.aborted) e = new AiError('timeout', 'AI অনেক সময় নিচ্ছে')
        lastErr = e
        // a 429: fewer calls per minute to this model for a while, besides the rest
        if (e.code === 'rate_limit') gate.rateLimited()
        resting.set(p.id, Date.now() + (REST_MS[e.code] ?? 30_000))
        db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, error, ms, created_at) VALUES(?, ?, ?, 0, ?, ?, ?)')
          .run(user.id, p.id, String(task), `${e.code}: ${e.message}`.slice(0, 300), Date.now() - t0, Date.now())
        forgetSpendCount(); spendBlocked()
        const h = checkHealth(p.id)
        if (h.off) console.warn(`AI model switched off: ${p.name} (${h.fails}/${h.total} failed)`)
        const next = nextAttempt(options, tried, e.code)
        send({ t: 'fail', name: p.name, code: e.code, message: e.message, next: next === null ? null : list[next].name })
        // the loop tries the next model
      } finally {
        release()
      }
    }
    provider = undefined
    if (lastErr?.code === 'day_limit')
      throw new AiError('day_limit', 'আজকের জন্য AI মডেলগুলোর কলের সীমা শেষ। আপনার আজকের সীমা বা ক্রেডিট থেকে কিছু কাটা হয়নি — কিছুক্ষণ পরে আবার চেষ্টা করুন।')
    if (lastErr?.code === 'busy' || lastErr?.code === 'gate_timeout')
      throw new AiError(lastErr.code, 'এখন অনেক শিক্ষক একসাথে AI ব্যবহার করছেন। আপনার আজকের সীমা বা ক্রেডিট থেকে কিছু কাটা হয়নি — এক-দুই মিনিট পরে আবার চেষ্টা করুন।')
    throw new AiError(lastErr?.code ?? 'server', `${tried.length} বার চেষ্টা করেও AI উত্তর দিতে পারেনি। আপনার আজকের সীমা বা ক্রেডিট থেকে কিছু কাটা হয়নি — কিছুক্ষণ পরে আবার চেষ্টা করুন।`.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]))
  } catch (err) {
    const e = safeError(err instanceof AiError ? err : new AiError('server', String((err as Error)?.message ?? err)), provider)
    // refused or stopped runs are written down for the admin (ok = 3: never a use, never a model failure)
    if (STOPPED.has(e.code)) db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, error, created_at) VALUES(?, NULL, ?, 3, ?, ?)')
      .run(user.id, String(task).slice(0, 20), `${e.code}: ${e.message}`.slice(0, 300), Date.now())
    if (provider && e.code !== 'limit' && e.code !== 'plan_limit' && e.code !== 'bad_request' && e.code !== 'aborted' && e.code !== 'spend_cap') {
      db.prepare('INSERT INTO ai_usage(user_id, provider_id, task, ok, error, created_at) VALUES(?, ?, ?, 0, ?, ?)')
        .run(user.id, provider?.id ?? null, String(task), e.code, Date.now())
    }
    if (streaming) { if (!res.writableEnded) { send({ t: 'error', error: e.code, message: e.message }); res.end() } }
    else if (!res.headersSent) res.status(e.code === 'limit' || e.code === 'plan_limit' ? 429 : e.code === 'email' ? 403 : e.code === 'bad_request' ? 400 : e.code === 'day_limit' || e.code === 'spend_cap' ? 503 : 502).json({ error: e.code, message: e.message })
  } finally {
    clearInterval(beat)
    // a call that did not finish gives back the use and the credits it booked
    booking?.release()
    endRun?.()
  }
})

/** What the admin sees for one model right now: its line, its calls, its limits, and why it is skipped. */
export interface AiLive {
  id: number
  running: number; queued: number; lastMinute: number; last24h: number
  limits: GateLimits
  /** set when the limits are shared by every model of one key */
  account: (LineStats & { models: number }) | null
  /** why the model is not tried now: off, its own day used up, its account's day used up, or resting after a failure */
  skipped: 'off' | 'day_limit' | 'account_day_limit' | 'resting' | null
  /** seconds until a place opens again (day used up or resting) */
  freesInSec: number
}
export function aiLive(): AiLive[] {
  const all = db.prepare('SELECT * FROM providers ORDER BY is_default DESC, priority, id').all() as unknown as PRow[]
  const lines = linesFor(all.filter((r) => r.enabled))
  const now = Date.now()
  return all.map((r) => {
    const g = lines.get(r.id)
    if (!g) {
      const day = dayCount(r.id)
      return { id: r.id, running: 0, queued: 0, lastMinute: 0, last24h: day.count(), limits: { maxParallel: r.max_parallel, rpm: r.rpm, rpd: r.rpd }, account: null, skipped: 'off', freesInSec: 0 }
    }
    const own = g.stats()
    const acc = g.account ? { ...g.account.stats(), models: g.account.members.size } : null
    const rest = Math.max(0, (resting.get(r.id) ?? 0) - now)
    const skipped = own.dayFull ? 'day_limit' : acc?.dayFull ? 'account_day_limit' : rest ? 'resting' : null
    const freesInSec = own.dayFull ? own.freesInSec : acc?.dayFull ? acc.freesInSec : Math.ceil(rest / 1000)
    return { id: r.id, running: own.running, queued: own.queued, lastMinute: own.lastMinute, last24h: own.last24h, limits: own.limits, account: acc, skipped, freesInSec }
  })
}
