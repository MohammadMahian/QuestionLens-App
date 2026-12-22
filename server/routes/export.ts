// PDF of the question paper, made by printing the exact page the teacher sees with a headless
// Chromium browser (Edge / Chrome / Brave). Same layout engine as the screen and the print button,
// so the PDF matches the website.
import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { requireUser } from '../auth.ts'
import { Slots } from '../queue.ts'

export const exportRoute = Router()

const CANDIDATES = [
  process.env.QL_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]
const browser = () => CANDIDATES.find((p) => p && existsSync(p))

// pages waiting to be printed: token -> html (only the headless browser fetches them, once)
const pending = new Map<string, string>()
// three browsers print at once for the whole site; up to 20 more teachers wait their turn (at most a minute)
const pdfSlots = new Slots(3, 20)
const busyUsers = new Set<number>()

/** The teacher's page may not lead the browser anywhere else: no redirects, base, links to load, frames or forms. */
export function stripNavigation(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<(iframe|frame|frameset|object|embed|portal|form|noscript)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(meta|base|link|iframe|frame|frameset|object|embed|portal|form|script|noscript)\b[^>]*>/gi, '')
    .replace(/\s(href|xlink:href|action|formaction|ping|srcdoc)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
}

exportRoute.get('/page/:token', (req, res) => {
  const html = pending.get(req.params.token)
  if (!html) return void res.status(404).end()
  pending.delete(req.params.token)
  // the page is the teacher's paper: no scripts, nothing from other sites (fonts come from this server)
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-src 'none'")
  res.type('html').send(html)
})

exportRoute.post('/pdf', requireUser, async (req, res) => {
  const raw = String(req.body?.html ?? '')
  if (!raw || raw.length > 40_000_000) return void res.status(400).json({ error: 'bad_request' })
  const html = stripNavigation(raw)
  const exe = browser()
  if (!exe) return void res.status(501).json({ error: 'no_browser' })
  // one PDF at a time per teacher; when all browsers are busy the request waits for a free one
  const uid = req.user!.id
  if (busyUsers.has(uid)) return void res.status(429).json({ error: 'busy' })
  busyUsers.add(uid)
  const gone = new AbortController()
  res.on('close', () => gone.abort())
  let release: () => void
  try { release = await pdfSlots.acquire(AbortSignal.any([gone.signal, AbortSignal.timeout(60_000)])) } catch {
    busyUsers.delete(uid)
    return void (res.headersSent || res.writableEnded || res.status(429).json({ error: 'busy' }))
  }
  const token = randomBytes(24).toString('base64url')
  pending.set(token, html)
  let dir = ''
  try {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'ql-pdf-'))) // the browser needs the long path, not the 8.3 short one (PC_PAR~1)
    const out = join(dir, 'paper.pdf')
    const url = `http://127.0.0.1:${req.socket.localPort}/api/export/page/${token}`
    await new Promise<void>((ok, fail) => execFile(exe, [
      '--headless=new', '--disable-gpu',
      // the browser may reach only this server: everything else goes to a closed port and fails
      '--proxy-server=http://127.0.0.1:9', `--proxy-bypass-list=<-loopback>;127.0.0.1:${req.socket.localPort}`,
      '--disable-background-networking', '--disable-sync', '--disable-component-update', '--no-pings', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      // scripts stay off through the page's CSP (the --blink-settings switch breaks printing)
      '--no-pdf-header-footer', '--virtual-time-budget=5000',
      `--user-data-dir=${join(dir, 'profile')}`, `--print-to-pdf=${out}`, url,
    ], { timeout: 90_000, windowsHide: true }, (err) => (err && !existsSync(out) ? fail(err) : ok())))
    const pdf = await readFile(out)
    res.type('application/pdf').send(pdf)
  } catch (e) {
    console.error('pdf export', e)
    res.status(500).json({ error: 'server' })
  } finally {
    pending.delete(token)
    release(); busyUsers.delete(uid)
    if (dir) rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})
