// The key that encrypts secrets in the database (AI keys, the mail app password, admin 2FA secrets),
// and the AES-256-GCM encryption itself. Kept apart from auth.ts so the key-rotation script can use
// two keys at once without starting the server.
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export const MIN_SECRET = 32
export const KEY_FILE = 'data/secret.key'

/** A 32-byte key from a QL_SECRET passphrase. */
export const keyFromSecret = (secret: string): Buffer => scryptSync(secret, 'questionlens', 32)
/** The key kept in a file (64 hex characters), as made by a development server. */
export const keyFromFile = (file = KEY_FILE): Buffer => {
  const hex = readFileSync(file, 'utf8').trim()
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${file} is not a 64-character hex key`)
  return Buffer.from(hex, 'hex')
}

/**
 * The server's key. In production (NODE_ENV=production) QL_SECRET must be set and at least 32 characters:
 * a key file next to the database would end up in the same backup, and a stolen backup would then hold both
 * the encrypted keys and the key that opens them. In development the key file is made on first start.
 */
export function loadKey(env: NodeJS.ProcessEnv = process.env, file = KEY_FILE): Buffer {
  const secret = env.QL_SECRET ?? ''
  if (env.NODE_ENV === 'production') {
    if (secret.length < MIN_SECRET)
      throw new Error(`QL_SECRET is ${secret ? 'too short' : 'not set'}: in production it must be at least ${MIN_SECRET} characters (e.g. openssl rand -base64 48). The server will not start without it.`)
    return keyFromSecret(secret)
  }
  if (secret) return keyFromSecret(secret)
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 })
  }
  return keyFromFile(file)
}

/** AES-256-GCM: a fresh 12-byte IV each time, and the auth tag, so a changed blob fails to open. Format iv.tag.data (base64). */
export function encryptWith(key: Buffer, plain: string): string {
  if (!plain) return ''
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.')
}
export function decryptWith(key: Buffer, blob: string): string {
  if (!blob) return ''
  const parts = blob.split('.')
  if (parts.length !== 3) throw new Error('not an encrypted value')
  const [iv, tag, enc] = parts.map((s) => Buffer.from(s, 'base64'))
  if (iv.length !== 12 || tag.length !== 16) throw new Error('not an encrypted value')
  const d = createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8')
}
