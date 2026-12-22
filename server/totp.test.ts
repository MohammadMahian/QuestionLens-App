// Authenticator-app codes: RFC 6238 test vectors, the ±1 step window and the replay rule.
import { describe, it, expect } from 'vitest'
import { codeAt, verifyCode, base32Encode, base32Decode, newSecret, otpauthUri, stepAt } from './totp.ts'

// RFC 6238 appendix B, SHA-1 seed "12345678901234567890" (8 digits there; the last 6 are what an app shows)
const SEED = Buffer.from('12345678901234567890')
const VECTORS: [number, string][] = [
  [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
  [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
]

describe('TOTP', () => {
  it('matches the RFC 6238 SHA-1 test vectors', () => {
    for (const [t, want] of VECTORS) {
      expect(codeAt(SEED, Math.floor(t / 30), 8)).toBe(want)
      expect(codeAt(SEED, Math.floor(t / 30))).toBe(want.slice(2))
    }
  })
  it('base32 goes there and back; a new secret is 20 bytes', () => {
    expect(base32Encode(SEED)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ').equals(SEED)).toBe(true)
    const s = newSecret()
    expect(s).toMatch(/^[A-Z2-7]{32}$/)
    expect(base32Decode(s).length).toBe(20)
  })
  it('accepts the step before and after, not two away', () => {
    const b32 = base32Encode(SEED), ms = 1234567890_000, now = stepAt(ms)
    expect(verifyCode(b32, codeAt(SEED, now), null, ms)).toBe(now)
    expect(verifyCode(b32, codeAt(SEED, now - 1), null, ms)).toBe(now - 1)
    expect(verifyCode(b32, codeAt(SEED, now + 1), null, ms)).toBe(now + 1)
    expect(verifyCode(b32, codeAt(SEED, now - 2), null, ms)).toBeNull()
    expect(verifyCode(b32, codeAt(SEED, now + 2), null, ms)).toBeNull()
  })
  it('accepts the code typed in Bangla digits', () => {
    const b32 = base32Encode(SEED), ms = 1234567890_000, now = stepAt(ms)
    const bangla = codeAt(SEED, now).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])
    expect(verifyCode(b32, bangla, null, ms)).toBe(now)
  })
  it('refuses a step that was already used (replay) and junk', () => {
    const b32 = base32Encode(SEED), ms = 1234567890_000, now = stepAt(ms)
    expect(verifyCode(b32, codeAt(SEED, now), now, ms)).toBeNull()
    expect(verifyCode(b32, codeAt(SEED, now - 1), now - 1, ms)).toBeNull()
    expect(verifyCode(b32, codeAt(SEED, now + 1), now, ms)).toBe(now + 1)
    expect(verifyCode(b32, '12345', null, ms)).toBeNull()
    expect(verifyCode(b32, 'abcdef', null, ms)).toBeNull()
  })
  it('builds the otpauth link with issuer and label', () => {
    const u = otpauthUri('admin', 'ABC234')
    expect(u.startsWith('otpauth://totp/QuestionLens%3Aadmin?')).toBe(true)
    expect(u).toContain('secret=ABC234')
    expect(u).toContain('issuer=QuestionLens')
    expect(u).toContain('digits=6')
    expect(u).toContain('period=30')
  })
})
