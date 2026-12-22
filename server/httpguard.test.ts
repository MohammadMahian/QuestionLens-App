// The HTTP front door: per-key request limits, trust-proxy parsing and the CSRF origin check.
import { describe, it, expect } from 'vitest'
import { RateLimiter, trustProxySetting, csrfOk } from './httpguard.ts'

describe('RateLimiter', () => {
  it('allows max hits per window, then refuses until old hits leave the window', () => {
    const l = new RateLimiter(3, 1000)
    expect([l.hit('a', 0), l.hit('a', 10), l.hit('a', 20), l.hit('a', 30)]).toEqual([true, true, true, false])
    expect(l.hit('b', 30)).toBe(true) // another key is separate
    expect(l.retryAfter('a', 30)).toBeGreaterThan(0)
    expect(l.hit('a', 1001)).toBe(true) // the first hit left the window
  })
  it('prunes keys with no recent hit', () => {
    const l = new RateLimiter(1, 1000)
    l.hit('x', 0); l.hit('y', 5000)
    l.prune(5500)
    expect(l.size).toBe(1)
  })
})

describe('trustProxySetting', () => {
  it('reads hop counts and address lists; unset trusts nobody', () => {
    expect(trustProxySetting(undefined)).toBe(false)
    expect(trustProxySetting('')).toBe(false)
    expect(trustProxySetting('0')).toBe(false)
    expect(trustProxySetting('2')).toBe(2)
    expect(trustProxySetting('true')).toBe(1)
    expect(trustProxySetting('loopback')).toBe('loopback')
  })
})

describe('csrfOk', () => {
  const base = { host: 'site.example', production: true }
  it('lets reads through', () => { expect(csrfOk({ ...base, method: 'GET' })).toBe(true) })
  it('accepts the same origin, or the configured site address', () => {
    expect(csrfOk({ ...base, method: 'POST', origin: 'https://site.example' })).toBe(true)
    expect(csrfOk({ ...base, host: '127.0.0.1:8787', method: 'POST', origin: 'https://questionlens.example', siteUrl: 'https://questionlens.example' })).toBe(true)
    expect(csrfOk({ ...base, method: 'DELETE', referer: 'https://site.example/admin' })).toBe(true)
  })
  it('refuses other sites, a null origin and cross-site fetches', () => {
    expect(csrfOk({ ...base, method: 'POST', origin: 'https://evil.example' })).toBe(false)
    expect(csrfOk({ ...base, method: 'PUT', origin: 'null' })).toBe(false)
    expect(csrfOk({ ...base, method: 'POST', referer: 'https://evil.example/x' })).toBe(false)
    expect(csrfOk({ ...base, method: 'POST', origin: 'https://site.example', secFetchSite: 'cross-site' })).toBe(false)
  })
  it('a write with neither Origin nor Referer: refused in production, allowed in development', () => {
    expect(csrfOk({ ...base, method: 'PATCH' })).toBe(false)
    expect(csrfOk({ ...base, production: false, method: 'POST' })).toBe(true)
  })
})
