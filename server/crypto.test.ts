// The secrets key: required from QL_SECRET in production, a key file only in development; AES-256-GCM round trip.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadKey, encryptWith, decryptWith, keyFromSecret } from './crypto.ts'

describe('loadKey', () => {
  it('refuses to start in production without QL_SECRET, or with a short one', () => {
    expect(() => loadKey({ NODE_ENV: 'production' }, '/nonexistent/key')).toThrow(/QL_SECRET is not set/)
    expect(() => loadKey({ NODE_ENV: 'production', QL_SECRET: 'short' }, '/nonexistent/key')).toThrow(/too short/)
  })
  it('never makes or reads a key file in production', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ql-key-'))
    const file = join(dir, 'secret.key')
    try {
      expect(() => loadKey({ NODE_ENV: 'production' }, file)).toThrow()
      expect(existsSync(file)).toBe(false)
      expect(loadKey({ NODE_ENV: 'production', QL_SECRET: 'x'.repeat(40) }, file).equals(keyFromSecret('x'.repeat(40)))).toBe(true)
      expect(existsSync(file)).toBe(false)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  it('in development makes a key file once and then reads the same key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ql-key-'))
    const file = join(dir, 'sub', 'secret.key')
    try {
      const a = loadKey({}, file), b = loadKey({}, file)
      expect(a.length).toBe(32)
      expect(a.equals(b)).toBe(true)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('AES-256-GCM', () => {
  const key = keyFromSecret('made-up test secret that is long enough!')
  it('round-trips and uses a new IV each time', () => {
    const a = encryptWith(key, 'made-up-api-key-123'), b = encryptWith(key, 'made-up-api-key-123')
    expect(a).not.toBe(b)
    expect(a).not.toContain('made-up')
    expect(decryptWith(key, a)).toBe('made-up-api-key-123')
    expect(encryptWith(key, '')).toBe('')
  })
  it('a changed blob or the wrong key fails (auth tag)', () => {
    const blob = encryptWith(key, 'secret')
    const [iv, tag, data] = blob.split('.')
    const flipped = Buffer.from(data, 'base64'); flipped[0] ^= 1
    expect(() => decryptWith(key, [iv, tag, flipped.toString('base64')].join('.'))).toThrow()
    expect(() => decryptWith(keyFromSecret('another made-up secret, long enough!!'), blob)).toThrow()
    expect(() => decryptWith(key, 'garbage')).toThrow()
  })
})
