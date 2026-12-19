// How well each AI model works, and switching off the ones that keep failing.
import { db } from '../db.ts'

// columns added after first release
const cols = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name)
if (!cols('ai_usage').includes('ms')) db.exec('ALTER TABLE ai_usage ADD COLUMN ms INTEGER')
if (!cols('providers').includes('auto_off_at')) db.exec('ALTER TABLE providers ADD COLUMN auto_off_at INTEGER')
if (!cols('providers').includes('auto_off_reason')) db.exec("ALTER TABLE providers ADD COLUMN auto_off_reason TEXT NOT NULL DEFAULT ''")
// only attempts after this time count for the auto switch-off (set when the admin turns a model back on)
if (!cols('providers').includes('stats_from')) db.exec('ALTER TABLE providers ADD COLUMN stats_from INTEGER NOT NULL DEFAULT 0')
// what teachers did with the questions each model wrote: kept as it was, edited, or deleted
db.exec(`CREATE TABLE IF NOT EXISTS ai_quality (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id INTEGER,
  event TEXT NOT NULL CHECK (event IN ('kept','edited','deleted')),
  created_at INTEGER NOT NULL
)`)

const bn = (n: number) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])

export const WINDOW = 20 // judge a model on its last 20 attempts
export const MAX_FAIL = 0.5 // switched off at 50% failures or more
// failures that say nothing about the model: free-tier rate limits, the teacher's own limit or stop
const NOT_COUNTED = ['rate_limit', 'limit', 'bad_request', 'aborted']
const counted = `ok = 1 OR (${NOT_COUNTED.map(() => 'error NOT LIKE ?').join(' AND ')})`
const notCountedArgs = NOT_COUNTED.map((c) => `${c}%`)

/** Called after every failed attempt: switches the model off when it fails too often. */
export function checkHealth(providerId: number): { off: boolean; fails: number; total: number } {
  const p = db.prepare('SELECT enabled, stats_from FROM providers WHERE id = ?').get(providerId) as { enabled: number; stats_from: number } | undefined
  if (!p?.enabled) return { off: false, fails: 0, total: 0 }
  const rows = db.prepare(`SELECT ok FROM ai_usage WHERE provider_id = ? AND created_at >= ? AND (${counted}) ORDER BY id DESC LIMIT ?`)
    .all(providerId, p.stats_from, ...notCountedArgs, WINDOW) as { ok: number }[]
  const fails = rows.filter((r) => !r.ok).length
  if (rows.length < WINDOW || fails / rows.length < MAX_FAIL) return { off: false, fails, total: rows.length }
  // never switch off the last working model: teachers would be left with nothing
  const others = (db.prepare('SELECT COUNT(*) n FROM providers WHERE enabled = 1 AND id != ?').get(providerId) as { n: number }).n
  if (!others) return { off: false, fails, total: rows.length }
  db.prepare('UPDATE providers SET enabled = 0, is_default = 0, auto_off_at = ?, auto_off_reason = ? WHERE id = ?')
    .run(Date.now(), `শেষ ${bn(rows.length)}টি কাজের ${bn(fails)}টি ব্যর্থ`, providerId)
  // keep a default model
  if (!(db.prepare('SELECT COUNT(*) n FROM providers WHERE is_default = 1').get() as { n: number }).n)
    db.prepare('UPDATE providers SET is_default = 1 WHERE id = (SELECT id FROM providers WHERE enabled = 1 ORDER BY priority, id LIMIT 1)').run()
  return { off: true, fails, total: rows.length }
}

/** Records what a teacher did with an AI question; the model is found from its "AI: name" source. */
export function noteQuality(source: string | undefined, event: 'kept' | 'edited' | 'deleted') {
  const name = source?.startsWith('AI: ') ? source.slice(4).trim() : ''
  if (!name) return
  const p = db.prepare('SELECT id FROM providers WHERE name = ? ORDER BY id DESC LIMIT 1').get(name) as { id: number } | undefined
  if (p) db.prepare('INSERT INTO ai_quality(provider_id, event, created_at) VALUES(?, ?, ?)').run(p.id, event, Date.now())
}

/** Per-model report for the admin panel. */
export function modelReport(days: number) {
  const since = Date.now() - days * 86400000
  const provs = db.prepare('SELECT id, name, model, enabled, auto_off_at, auto_off_reason, stats_from FROM providers ORDER BY priority, id').all() as
    { id: number; name: string; model: string; enabled: number; auto_off_at: number | null; auto_off_reason: string; stats_from: number }[]
  const use = db.prepare(`SELECT COUNT(*) calls, SUM(ok) ok, SUM(CASE WHEN ok = 0 AND (${counted}) THEN 1 ELSE 0 END) fails,
      SUM(CASE WHEN ok = 0 AND error LIKE 'rate_limit%' THEN 1 ELSE 0 END) limited,
      SUM(tokens_in) tin, SUM(tokens_out) tout, AVG(CASE WHEN ok = 1 THEN ms END) avg_ms
    FROM ai_usage WHERE provider_id = ? AND created_at >= ?`)
  const q = db.prepare(`SELECT SUM(event = 'kept') kept, SUM(event = 'edited') edited, SUM(event = 'deleted') deleted FROM ai_quality WHERE provider_id = ? AND created_at >= ?`)
  const recent = db.prepare(`SELECT ok FROM ai_usage WHERE provider_id = ? AND created_at >= ? AND (${counted}) ORDER BY id DESC LIMIT ?`)
  return provs.map((p) => {
    const u = use.get(...notCountedArgs, p.id, since) as Record<string, number | null>
    const k = q.get(p.id, since) as Record<string, number | null>
    const r = recent.all(p.id, p.stats_from, ...notCountedArgs, WINDOW) as { ok: number }[]
    const ok = u.ok ?? 0, fails = u.fails ?? 0
    const kept = k.kept ?? 0, edited = k.edited ?? 0, deleted = k.deleted ?? 0
    const judged = kept + edited + deleted
    const successRate = ok + fails ? ok / (ok + fails) : null
    const keepRate = judged ? kept / judged : null
    // score out of 100: success counts most, then how often teachers kept the questions, then speed
    const speed = u.avg_ms ? Math.max(0, Math.min(1, 1 - (Number(u.avg_ms) - 10_000) / 80_000)) : null
    const parts = [[successRate, 0.5], [keepRate, 0.35], [speed, 0.15]].filter(([v]) => v != null) as [number, number][]
    const score = parts.length ? Math.round((parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0)) * 100) : null
    return {
      id: p.id, name: p.name, model: p.model, enabled: !!p.enabled, autoOffAt: p.auto_off_at, autoOffReason: p.auto_off_reason,
      calls: u.calls ?? 0, ok, fails, rateLimited: u.limited ?? 0, tokensIn: u.tin ?? 0, tokensOut: u.tout ?? 0,
      avgMs: u.avg_ms ? Math.round(Number(u.avg_ms)) : null, kept, edited, deleted, successRate, keepRate, score,
      recentFails: r.filter((x) => !x.ok).length, recentTotal: r.length,
    }
  })
}
