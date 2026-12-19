import express from 'express'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { seedDefaults } from './db.ts'
import { loadUser } from './auth.ts'
import { core } from './routes/core.ts'
import { account } from './routes/account.ts'
import { ai } from './routes/ai.ts'
import { admin } from './routes/admin.ts'
import { feedback } from './routes/feedback.ts'
import { exportRoute } from './routes/export.ts'

seedDefaults()

const app = express()
app.disable('x-powered-by')
if (process.env.QL_TRUST_PROXY) app.set('trust proxy', 1)
app.use(express.json({ limit: '60mb' }))
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  next()
})
// Same-origin check for state-changing API calls (CSRF guard alongside SameSite cookies).
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin
    if (origin && new URL(origin).host !== req.headers.host) return void res.status(403).json({ error: 'origin' })
  }
  next()
})
app.use('/api', loadUser)
app.use('/api/export', exportRoute)
app.use('/api', account)
app.use('/api', core)
app.use('/api/ai', ai)
app.use('/api/admin', admin)
app.use('/api/feedback', feedback)
app.use('/api', (_req, res) => { res.status(404).json({ error: 'not_found' }) })

const dist = resolve('dist')
if (existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }))
  // SPA fallback for page routes only: a missing file (old /assets chunk, .js, .wasm…) must 404, not get index.html
  // Admin panel lives at /admin; a trailing slash would break the page's relative asset paths.
  app.get(/^\/admin\/+$/, (_req, res) => { res.redirect(301, '/admin') })
  app.get(/^(?!\/api)(?!.*\.[a-z0-9]+$).*/i,(_req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(resolve(dist, 'index.html')) })
}

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err)
  if (!res.headersSent) res.status(500).json({ error: 'server' })
})

const port = Number(process.env.PORT ?? 8787)
app.listen(port, () => console.log(`QuestionLens server: http://localhost:${port}`))
