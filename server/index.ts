import express from 'express'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { seedDefaults, getSetting } from './db.ts'
import { loadUser, housekeeping, isSecure } from './auth.ts'
import { csrfOk, rateLimit, trustProxySetting, listenHost } from './httpguard.ts'
import { core } from './routes/core.ts'
import { account } from './routes/account.ts'
import { ai } from './routes/ai.ts'
import { admin } from './routes/admin.ts'
import { feedback } from './routes/feedback.ts'
import { exportRoute } from './routes/export.ts'
import { images } from './routes/images.ts'
import { mailReady } from './mail.ts'

seedDefaults()

const app = express()
app.disable('x-powered-by')
// QL_TRUST_PROXY = how many proxies stand in front (1 for Caddy/nginx, 2 for Cloudflare + Caddy), or addresses
// such as "loopback". Unset = none: then X-Forwarded-For is ignored and nobody can pick their own address.
const trust = trustProxySetting(process.env.QL_TRUST_PROXY)
if (trust !== false) app.set('trust proxy', trust)
const PRODUCTION = process.env.NODE_ENV === 'production'
// behind a proxy without QL_TRUST_PROXY every visitor looks like the proxy, so limits would hit everyone at once: say so once
let proxyWarned = !!process.env.QL_TRUST_PROXY
app.use((req, _res, next) => {
  if (!proxyWarned && req.headers['x-forwarded-for']) { proxyWarned = true; console.warn('This server is behind a proxy: set QL_TRUST_PROXY=1 (and QL_HTTPS=1 for HTTPS), or login and sign-up limits apply to all visitors together.') }
  next()
})

// the page's own inline script (theme before first paint) is allowed by its hash, nothing else inline
const dist = resolve('dist')
const inlineHashes = existsSync(resolve(dist, 'index.html'))
  ? [...readFileSync(resolve(dist, 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ')
  : ''
const CSP = [
  "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' blob: ${inlineHashes}`, "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self' data: blob:",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
].join('; ')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none')
  if (!req.path.startsWith('/api/export/page/')) res.setHeader('Content-Security-Policy', CSP)
  if (isSecure(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  next()
})
// Same-origin check for state-changing API calls (CSRF guard alongside SameSite cookies): Origin, else Referer,
// must be this site; in production a POST/PUT/PATCH/DELETE with neither is refused.
app.use('/api', (req, res, next) => {
  const ok = csrfOk({ method: req.method, origin: req.headers.origin, referer: req.headers.referer, host: req.headers.host, secFetchSite: String(req.headers['sec-fetch-site'] ?? ''),
    siteUrl: getSetting('site_url') || process.env.QL_SITE_URL, production: PRODUCTION })
  if (!ok) return void res.status(403).json({ error: 'origin' })
  next()
})
app.use('/api', loadUser)
// Request limits per address and per account on the doors people could hammer (login, codes, mail, PDFs, pictures).
// AI runs have their own limits in routes/ai.ts; sign-up and password reset in routes/account.ts.
const MIN = 60_000
app.post('/api/login', rateLimit('login', { ip: [100, 15 * MIN] }))
app.post('/api/login/2fa', rateLimit('login2fa', { ip: [20, 15 * MIN] }))
app.post('/api/password/forgot', rateLimit('forgot', { ip: [20, 60 * MIN] }))
app.post('/api/email/verify-link', rateLimit('emaillink', { ip: [30, 60 * MIN] }))
app.post('/api/me/email/verify', rateLimit('emailcode', { ip: [60, 60 * MIN], user: [20, 60 * MIN] }))
app.post('/api/feedback', rateLimit('feedback', { ip: [30, 60 * MIN], user: [10, 60 * MIN] }))
app.post('/api/export/pdf', rateLimit('pdf', { ip: [120, 10 * MIN], user: [30, 10 * MIN] }))
app.use('/api/images', rateLimit('images', { ip: [600, MIN], user: [200, MIN], methods: ['GET'] }))
app.use('/api/admin/2fa', rateLimit('admin2fa', { ip: [30, 15 * MIN], user: [30, 15 * MIN] }))
// A new teacher confirms their email first: until then only signing in/out and the code step work.
const BEFORE_CHECK = /^\/api\/(setup|me|login|logout|signup|taxonomy|password\/(forgot|reset)|me\/email\/(send|verify)|email\/verify-link)$/
app.use('/api', (req, res, next) => {
  const u = req.user
  if (u && u.role !== 'admin' && u.email && !u.emailVerified && mailReady() && !BEFORE_CHECK.test(req.originalUrl.split('?')[0]))
    return void res.status(403).json({ error: 'email_unverified', message: 'আগে ইমেইলে আসা কোড দিয়ে ইমেইল যাচাই করুন' })
  next()
})
// Request bodies: small by default. Only logged-in users get room for pictures and papers, and only where needed.
const small = express.json({ limit: '200kb' }), big = express.json({ limit: '60mb' })
const BIG = /^\/api\/(ai\/run|export\/pdf|feedback|questions|papers\/|profile|admin\/)/
app.use((req, res, next) => (req.user && BIG.test(req.path) ? big : small)(req, res, next))
app.use('/api/export', exportRoute)
app.use('/api', account)
app.use('/api', core)
app.use('/api/ai', ai)
app.use('/api/admin', admin)
app.use('/api/feedback', feedback)
app.use('/api/images', images)
app.use('/api', (_req, res) => { res.status(404).json({ error: 'not_found' }) })

if (existsSync(dist)) {
  // files under /assets carry a content hash in their name, so a browser may keep them for a year;
  // everything else (icons, fonts, OCR data) is checked again after an hour
  app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, path) => {
    if (/[\\/]assets[\\/]/.test(path)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  } }))
  // SPA fallback for page routes only: a missing file (old /assets chunk, .js, .wasm…) must 404, not get index.html
  // Admin panel lives at /admin; a trailing slash would break the page's relative asset paths.
  app.get(/^\/admin\/+$/, (_req, res) => { res.redirect(301, '/admin') })
  app.get(/^(?!\/api)(?!.*\.[a-z0-9]+$).*/i,(_req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(resolve(dist, 'index.html')) })
}

app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // a body that is too big or not JSON is the sender's mistake, not a server fault
  const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500
  if (status === 500) console.error(err)
  if (!res.headersSent) res.status(status).json({ error: status === 413 ? 'too_large' : status === 500 ? 'server' : 'bad_request' })
})

const port = Number(process.env.PORT ?? 8787)
setInterval(housekeeping, 10 * 60_000).unref()
housekeeping()
// A promise nobody waited on must not take the whole site down for every teacher: log it and keep serving.
process.on('unhandledRejection', (e) => console.error('unhandled rejection:', e))
// backlog: room for many visitors arriving in the same instant (the default 511 refused some at 1000 at once).
// keepAlive above a proxy's own idle timeout (nginx 60 s) so the proxy never reuses a socket we just closed.
// behind a trusted proxy in production the app listens on 127.0.0.1 only (QL_HOST to change): see listenHost
const host = listenHost(process.env, trust)
const server = app.listen({ port, host, backlog: 4096 }, () => console.log(`QuestionLens server: http://${host ?? 'localhost'}:${port}`))
if (PRODUCTION) {
  if (!(getSetting('site_url') || process.env.QL_SITE_URL)) console.warn('Production without QL_SITE_URL (or the site address in admin settings): password-reset emails are not sent.')
  if (process.env.QL_HTTPS !== '1' && trust === false) console.warn('Production without QL_HTTPS=1 or QL_TRUST_PROXY: cookies are not marked Secure and HSTS is not sent.')
  if (process.env.QL_ALLOW_LOCAL_AI === '1') console.warn('QL_ALLOW_LOCAL_AI=1 in production: AI addresses on 127.0.0.1 are allowed. Remove it on a live server.')
}
// Slow-client limits: headers within 66 s, the whole request body within 5 minutes (a 60 MB upload on a slow line).
// Answers may take longer (an AI run streams for minutes, with a blank line every 20 s), so no socket timeout.
server.keepAliveTimeout = 65_000
server.headersTimeout = 66_000
server.requestTimeout = 300_000
server.timeout = 0
