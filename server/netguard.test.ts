// SSRF guard for admin-set AI addresses: private, loopback, link-local and metadata addresses are refused,
// at save time and after a DNS lookup at call time.
import { describe, it, expect } from 'vitest'
import { isPrivateAddress, baseUrlProblem, assertPublicUrl } from './netguard.ts'

describe('isPrivateAddress', () => {
  it('flags inside addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
      '::1', '::', 'fe80::1', 'fd00::1', 'fc00::5', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254', '64:ff9b::a9fe:a9fe', '[::1]', 'not-an-ip'])
      expect(isPrivateAddress(ip), ip).toBe(true)
  })
  it('lets public addresses through', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '142.250.72.206', '2606:4700::1111', '2001:4860:4860::8888'])
      expect(isPrivateAddress(ip), ip).toBe(false)
  })
})

describe('baseUrlProblem (save time)', () => {
  it('accepts https public addresses and an empty one', () => {
    expect(baseUrlProblem('https://openrouter.ai/api/v1', false)).toBeNull()
    expect(baseUrlProblem('', false)).toBeNull()
  })
  it('refuses http, credentials, private and metadata hosts', () => {
    for (const u of ['http://api.example.com/v1', 'https://user:pw@api.example.com', 'https://127.0.0.1/v1', 'https://169.254.169.254/latest', 'https://[::1]/',
      'https://10.0.0.5/v1', 'https://localhost/v1', 'https://metadata.google.internal/', 'https://router.lan/', 'https://intranet/', 'ftp://x.com', 'not a url'])
      expect(baseUrlProblem(u, false), u).not.toBeNull()
  })
  it('allows http://127.0.0.1 only with QL_ALLOW_LOCAL_AI', () => {
    expect(baseUrlProblem('http://127.0.0.1:9999/v1', true)).toBeNull()
    expect(baseUrlProblem('http://localhost:9999/v1', true)).toBeNull()
    expect(baseUrlProblem('http://127.0.0.1:9999/v1', false)).not.toBeNull()
    expect(baseUrlProblem('http://10.0.0.1/v1', true)).not.toBeNull()
  })
})

describe('assertPublicUrl (call time, DNS)', () => {
  const lookup = (map: Record<string, string[]>) => async (h: string) => (map[h] ?? []).map((address) => ({ address }))
  it('passes a name that resolves to public addresses', async () => {
    await expect(assertPublicUrl('https://api.example.com/v1', { allowLocal: false, lookup: lookup({ 'api.example.com': ['93.184.216.34'] }) })).resolves.toBeUndefined()
  })
  it('refuses a name that now points inside (DNS rebinding), even when only one address is private', async () => {
    await expect(assertPublicUrl('https://api.example.com/v1', { allowLocal: false, lookup: lookup({ 'api.example.com': ['93.184.216.34', '169.254.169.254'] }) })).rejects.toThrow()
    await expect(assertPublicUrl('https://evil.example.com', { allowLocal: false, lookup: lookup({ 'evil.example.com': ['127.0.0.1'] }) })).rejects.toThrow()
  })
  it('refuses a name that does not resolve', async () => {
    await expect(assertPublicUrl('https://nowhere.example.com', { allowLocal: false, lookup: async () => { throw new Error('ENOTFOUND') } })).rejects.toThrow()
  })
  it('never looks up the local mock address when it is allowed', async () => {
    await expect(assertPublicUrl('http://127.0.0.1:9/v1', { allowLocal: true, lookup: async () => { throw new Error('should not be called') } })).resolves.toBeUndefined()
  })
})
