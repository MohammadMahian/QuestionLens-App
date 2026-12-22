// Moves every encrypted secret in the database (AI keys, the mail app password, admin 2FA secrets) to a new
// QL_SECRET, all in one transaction. Stop the server first, back up the database, then:
//
//   QL_SECRET_OLD='old secret' QL_SECRET_NEW='new secret' node scripts/rotate-secret.ts --dry-run
//   QL_SECRET_OLD='old secret' QL_SECRET_NEW='new secret' node scripts/rotate-secret.ts
//
// Without QL_SECRET_OLD the old key is read from data/secret.key (a development server's key file), or from
// the file named in QL_OLD_KEY_FILE. Then set QL_SECRET to the new secret and start the server.
// The database is QL_DB (default data/questionlens.db). Secrets are never printed.
import { existsSync } from 'node:fs'
import { keyFromSecret, keyFromFile, MIN_SECRET, KEY_FILE } from '../server/crypto.ts'

const dryRun = process.argv.includes('--dry-run')
const oldSecret = process.env.QL_SECRET_OLD ?? '', newSecret = process.env.QL_SECRET_NEW ?? ''
const oldFile = process.env.QL_OLD_KEY_FILE ?? KEY_FILE

if (newSecret.length < MIN_SECRET) { console.error(`QL_SECRET_NEW must be at least ${MIN_SECRET} characters (e.g. openssl rand -base64 48).`); process.exit(1) }
if (!oldSecret && !existsSync(oldFile)) { console.error(`Give the old secret in QL_SECRET_OLD, or the old key file in QL_OLD_KEY_FILE (default ${KEY_FILE}).`); process.exit(1) }
if (oldSecret && oldSecret === newSecret) { console.error('The new secret is the same as the old one.'); process.exit(1) }

const oldKey = oldSecret ? keyFromSecret(oldSecret) : keyFromFile(oldFile)
const newKey = keyFromSecret(newSecret)
const { db } = await import('../server/db.ts')
const { rotateSecrets } = await import('../server/rotate.ts')
try {
  const report = rotateSecrets(db, oldKey, newKey, dryRun)
  for (const r of report) console.log(`${r.place}: ${r.rotated} re-encrypted${r.alreadyNew ? `, ${r.alreadyNew} already on the new key` : ''}`)
  console.log(dryRun ? 'Dry run: every value opened with the old key; nothing was written.' : 'Done. Now set QL_SECRET to the new secret (and delete the old key file if one was used), then start the server.')
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
} finally { db.close() }
