// Reports, feedback and feature ideas from teachers; the admin reads them and replies.
import { Router } from 'express'
import { db } from '../db.ts'
import { requireUser, requireAdmin } from '../auth.ts'
import { addNotice } from '../notices.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('problem','feature','other')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  page TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','seen','done')),
  reply TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_user ON feedback(user_id);
`)

const MAX_IMAGES = 4
const MAX_IMAGE_CHARS = 4_000_000 // about 3 MB of picture each
// Only plain raster pictures: an SVG could carry script.
const IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/

interface Row { id: number; user_id: number | null; user_name?: string | null; kind: string; title: string; body: string; images: string; page: string; status: string; reply: string; created_at: number; updated_at: number }
const out = (r: Row) => ({ id: r.id, userName: r.user_name ?? null, kind: r.kind, title: r.title, body: r.body, images: JSON.parse(r.images) as string[], page: r.page, status: r.status, reply: r.reply, createdAt: r.created_at, updatedAt: r.updated_at })
/** The admin list carries only how many pictures each report has; they load one report at a time. */
const outLight = (r: Row & { image_count: number }) => ({ ...out({ ...r, images: '[]' }), imageCount: r.image_count })

export const feedback = Router()
feedback.use(requireUser)

feedback.post('/', (req, res) => {
  const { kind, title, body, images, page } = req.body ?? {}
  if (!['problem', 'feature', 'other'].includes(kind)) return void res.status(400).json({ error: 'bad_request', message: 'ধরন বাছাই করুন' })
  const tt = String(title ?? '').trim().slice(0, 200)
  if (!tt) return void res.status(400).json({ error: 'bad_request', message: 'শিরোনাম লিখুন' })
  const imgs = Array.isArray(images) ? images.map(String) : []
  if (imgs.length > MAX_IMAGES || imgs.some((d) => d.length > MAX_IMAGE_CHARS || !IMAGE_RE.test(d)))
    return void res.status(400).json({ error: 'bad_request', message: `সর্বোচ্চ ${MAX_IMAGES}টি ছবি (JPG/PNG/WebP) দেওয়া যাবে` })
  const now = Date.now()
  const r = db.prepare('INSERT INTO feedback(user_id, kind, title, body, images, page, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
    .run(req.user!.id, kind, tt, String(body ?? '').slice(0, 5000), JSON.stringify(imgs), String(page ?? '').slice(0, 50), now, now)
  res.json({ id: Number(r.lastInsertRowid) })
})

feedback.get('/mine', (req, res) => {
  const rows = db.prepare('SELECT * FROM feedback WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(req.user!.id) as unknown as Row[]
  res.json(rows.map(out))
})

// ---------- admin ----------
feedback.get('/all', requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT f.id, f.user_id, f.kind, f.title, f.body, f.page, f.status, f.reply, f.created_at, f.updated_at, json_array_length(f.images) image_count, u.name AS user_name
    FROM feedback f LEFT JOIN users u ON u.id = f.user_id ORDER BY (f.status = 'new') DESC, f.id DESC LIMIT 500`).all() as unknown as (Row & { image_count: number })[]
  res.json(rows.map(outLight))
})

feedback.get('/:id/images', requireAdmin, (req, res) => {
  const r = db.prepare('SELECT images FROM feedback WHERE id = ?').get(Number(req.params.id)) as { images: string } | undefined
  if (!r) return void res.status(404).json({ error: 'not_found' })
  res.json(JSON.parse(r.images))
})

feedback.put('/:id', requireAdmin, (req, res) => {
  const { status, reply } = req.body ?? {}
  if (status != null && !['new', 'seen', 'done'].includes(status)) return void res.status(400).json({ error: 'bad_request' })
  const cur = db.prepare('SELECT * FROM feedback WHERE id = ?').get(Number(req.params.id)) as Row | undefined
  if (!cur) return void res.status(404).json({ error: 'not_found' })
  const next = { status: String(status ?? cur.status), reply: reply != null ? String(reply).slice(0, 5000) : cur.reply }
  db.prepare('UPDATE feedback SET status = ?, reply = ?, updated_at = ? WHERE id = ?').run(next.status, next.reply, Date.now(), cur.id)
  // the teacher hears about a new reply or a finished report once, on their next page load
  const notice = replyNotice(cur, next)
  if (notice && cur.user_id) addNotice(cur.user_id, 'feedback_reply', notice)
  res.json({ ok: true })
})

/** What to tell the teacher after the admin's change: a new or changed reply, or the report marked done; else null. */
export function replyNotice(before: { id: number; title: string; status: string; reply: string }, after: { status: string; reply: string }) {
  const replied = !!after.reply.trim() && after.reply.trim() !== before.reply.trim()
  const done = after.status === 'done' && before.status !== 'done'
  return replied || done ? { id: before.id, title: before.title, status: after.status, reply: after.reply } : null
}

feedback.delete('/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM feedback WHERE id = ?').run(Number(req.params.id))
  res.json({ ok: true })
})
