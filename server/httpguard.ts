// The HTTP front door: request limits per address and per account, the cross-site (CSRF) check,
// and which proxies in front of the server are trusted for the visitor's real address.
import type { Request, Response, NextFunction } from 'express'

/** At most `max` hits per key in any `windowMs` (a sliding window kept in memory). */
export class RateLimiter {
  private hits = new Map<string, number[]>()
  readonly max: number
  readonly windowMs: number
  constructor(max: number, windowMs: number) { this.max = max; this.windowMs = windowMs }
  /** Counts one hit; false when the key is already over its limit (that hit is not counted). */
  hit(key: string, now = Date.now()): boolean {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    if (list.length >= this.max) { this.hits.set(key, list); return false }
    list.push(now)
    this.hits.set(key, list)
    return true
  }
  /** Seconds until the key may try again (0 = now). */
  retryAfter(key: string, now = Date.now()): number {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    return list.length < this.max ? 0 : Math.max(1, Math.ceil((list[0] + this.windowMs - now) / 1000))
  }
  /** Drops keys with no hit inside the window, so the map does not grow for ever. */
  prune(now = Date.now()) { for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k) }
  get size() { return this.hits.size }
}

const all: RateLimiter[] = []
setInterval(() => { for (const l of all) l.prune() }, 5 * 60_000).unref()

/**
 * Express middleware: one limit per address and, when logged in, one per account. A request over either
 * limit gets 429 with a Bangla message and Retry-After. Only the methods listed are counted.
 */
export function rateLimit(name: string, o: { ip?: [number, number]; user?: [number, number]; methods?: string[] }) {
  const ip = o.ip && new RateLimiter(o.ip[0], o.ip[1]), user = o.user && new RateLimiter(o.user[0], o.user[1])
  for (const l of [ip, user]) if (l) all.push(l)
  const methods = new Set(o.methods ?? ['POST'])
  return (req: Request, res: Response, next: NextFunction) => {
    if (!methods.has(req.method)) return next()
    const checks: [RateLimiter, string][] = []
    if (ip) checks.push([ip, `${name}|ip|${req.ip ?? ''}`])
    if (user && req.user) checks.push([user, `${name}|u|${req.user.id}`])
    for (const [l, key] of checks) if (!l.hit(key)) {
      const wait = l.retryAfter(key)
      res.setHeader('Retry-After', String(wait))
      return void res.status(429).json({ error: 'too_many', message: `অনেকবার চেষ্টা হয়েছে। ${Math.ceil(wait / 60)} মিনিট পরে আবার চেষ্টা করুন।`.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) })
    }
    next()
  }
}

/**
 * Express "trust proxy" from QL_TRUST_PROXY: a number of proxy hops in front (1 = Caddy/nginx, 2 = Cloudflare
 * then Caddy), or addresses/ranges such as "loopback" or "loopback, 10.0.0.0/8". Unset or "0" = trust none,
 * so a visitor can never choose their own address with an X-Forwarded-For header.
 */
export function trustProxySetting(v: string | undefined): number | string | false {
  const s = String(v ?? '').trim()
  if (!s || s === '0' || /^false$/i.test(s)) return false
  if (/^\d+$/.test(s)) return Math.min(10, Number(s))
  if (/^true$/i.test(s)) return 1 // "true" would trust every hop (spoofable): one hop is what was meant
  return s
}

export interface CsrfInput { method: string; origin?: string; referer?: string; host?: string; secFetchSite?: string; siteUrl?: string; production: boolean }
const hostOf = (u: string | undefined) => { try { return u ? new URL(u).host.toLowerCase() : '' } catch { return '?' } }

/**
 * A state-changing request (anything but GET/HEAD/OPTIONS) must come from this site's own pages: its Origin
 * (or, when a browser sends none, its Referer) must be this host or the configured site address. In production
 * a request with neither is refused too; outside production it is allowed (scripts, tests, curl).
 */
export function csrfOk(r: CsrfInput): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(r.method.toUpperCase())) return true
  if (r.secFetchSite === 'cross-site') return false
  const allowed = new Set([String(r.host ?? '').toLowerCase(), hostOf(r.siteUrl)].filter((h) => h && h !== '?'))
  const from = r.origin && r.origin !== 'null' ? hostOf(r.origin) : r.origin === 'null' ? '?' : r.referer ? hostOf(r.referer) : ''
  if (!from) return !r.production
  return allowed.has(from)
}

/**
 * The address the server listens on. With a trusted proxy in front (QL_TRUST_PROXY) in production, only that
 * proxy may reach the app: anyone reaching the port directly could send their own X-Forwarded-For and pick their
 * address (around every per-address limit and the new-address alert). So it listens on 127.0.0.1 then, unless
 * QL_HOST names another address (a proxy on another machine). Otherwise every address, as before.
 */
export function listenHost(env: NodeJS.ProcessEnv, trust: number | string | false): string | undefined {
  const set = String(env.QL_HOST ?? '').trim()
  if (set) return set
  return env.NODE_ENV === 'production' && trust !== false ? '127.0.0.1' : undefined
}
