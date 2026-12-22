// Authenticator-app codes (TOTP, RFC 6238): SHA-1, 6 digits, a new code every 30 seconds.
// Pure functions only: storing secrets, replay checks and limits live in twofa.ts.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const STEP_SECONDS = 30

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5 }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0, value = 0
  const out: number[] = []
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error('bad base32')
    value = (value << 5) | i
    bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}

/** A new secret: 20 random bytes (160 bits, the size RFC 4226 recommends), in base32 for the app. */
export const newSecret = () => base32Encode(randomBytes(20))

/** The 30-second step a moment falls in. */
export const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / STEP_SECONDS)

/** The code for one step (RFC 4226 HOTP with the step as the counter). */
export function codeAt(secret: Buffer, step: number, digits = 6): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', secret).update(counter).digest()
  const off = h[h.length - 1] & 15
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]
  return String(bin % 10 ** digits).padStart(digits, '0')
}

/**
 * Checks a typed code against the step before, the current step and the step after (a phone clock a little off).
 * Returns the matched step, or null. Every candidate is compared in constant time, and all three are always checked.
 * A step at or below `lastStep` (already used) never matches: a code seen over someone's shoulder cannot be used again.
 */
export function verifyCode(secretB32: string, code: string, lastStep: number | null, ms = Date.now()): number | null {
  // a Bangla keyboard types ০-৯: they count the same as 0-9
  const typed = String(code ?? '').replace(/\s+/g, '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
  if (!/^\d{6}$/.test(typed)) return null
  const secret = base32Decode(secretB32)
  const now = stepAt(ms)
  let found: number | null = null
  for (const step of [now - 1, now, now + 1]) {
    const ok = timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(typed))
    if (ok && (lastStep === null || step > lastStep) && found === null) found = step
  }
  return found
}

/** The link an authenticator app reads from the QR code. */
export function otpauthUri(username: string, secretB32: string, issuer = 'QuestionLens'): string {
  const label = encodeURIComponent(`${issuer}:${username}`)
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`
}
