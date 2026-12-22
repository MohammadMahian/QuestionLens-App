// Re-encrypts every secret in the database from one key to another, all or nothing (scripts/rotate-secret.ts).
import type { DatabaseSync } from 'node:sqlite'
import { encryptWith, decryptWith } from './crypto.ts'

/** Every encrypted value the app keeps: [label, SELECT returning (id, blob), UPDATE taking (blob, id)]. */
const PLACES: [string, string, string][] = [
  ['providers.api_key_enc', "SELECT id, api_key_enc blob FROM providers WHERE api_key_enc != ''", 'UPDATE providers SET api_key_enc = ? WHERE id = ?'],
  ['users.totp_secret_enc', "SELECT id, totp_secret_enc blob FROM users WHERE totp_secret_enc IS NOT NULL AND totp_secret_enc != ''", 'UPDATE users SET totp_secret_enc = ? WHERE id = ?'],
  ['settings.mail_pass', "SELECT key id, value blob FROM settings WHERE key = 'mail_pass' AND value != ''", 'UPDATE settings SET value = ? WHERE key = ?'],
]

export interface RotateReport { place: string; rotated: number; alreadyNew: number }

/**
 * Opens each value with `oldKey` and seals it again with `newKey`, in one transaction. A value that opens only
 * with the new key was rotated before and is left alone; a value that opens with neither stops everything
 * (nothing is changed). `dryRun` checks every value but writes nothing.
 */
export function rotateSecrets(db: DatabaseSync, oldKey: Buffer, newKey: Buffer, dryRun = false): RotateReport[] {
  const report: RotateReport[] = []
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const [place, select, update] of PLACES) {
      const r: RotateReport = { place, rotated: 0, alreadyNew: 0 }
      const up = db.prepare(update)
      for (const row of db.prepare(select).all() as { id: string | number; blob: string }[]) {
        let plain: string
        try { plain = decryptWith(oldKey, row.blob) } catch {
          try { decryptWith(newKey, row.blob); r.alreadyNew++; continue } catch { throw new Error(`${place} (row ${row.id}) opens with neither the old nor the new key: nothing was changed`) }
        }
        const sealed = encryptWith(newKey, plain)
        if (decryptWith(newKey, sealed) !== plain) throw new Error(`${place} (row ${row.id}): check after re-encrypting failed: nothing was changed`)
        up.run(sealed, row.id)
        r.rotated++
      }
      report.push(r)
    }
    db.exec(dryRun ? 'ROLLBACK' : 'COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  return report
}
