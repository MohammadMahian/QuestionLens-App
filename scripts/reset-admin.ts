// Reset the admin's username and password from the terminal (for a forgotten login).
// Run from the project folder:  npm run reset-admin
// Changes the first admin account (or creates one if none exists). Questions and papers are kept.
// It also turns off that admin's two-factor sign-in (authenticator app): the recovery path for a lost phone.
// Afterwards log in and set up the app again from Dashboard > Security (নিরাপত্তা).
import { createInterface } from 'node:readline'
import { db } from '../server/db.ts'
import { hashPassword } from '../server/auth.ts'

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) })
let muted = false
// Hide typed password characters.
const rlOut = rl as unknown as { _writeToOutput: (s: string) => void }
const write = rlOut._writeToOutput.bind(rl)
rlOut._writeToOutput = (s: string) => { if (!muted || s.includes('\n') || s.includes('\r')) write(muted ? '\n' : s) }

const lines = rl[Symbol.asyncIterator]()
const ask = async (q: string, hidden = false) => {
  process.stdout.write(q)
  muted = hidden
  const r = await lines.next()
  muted = false
  return r.done ? '' : String(r.value).trim()
}

const admins = db.prepare("SELECT id, username, name FROM users WHERE role = 'admin' ORDER BY id").all() as { id: number; username: string; name: string }[]
const target = admins[0]
if (target) console.log(`\nবর্তমান অ্যাডমিন: ${target.name} (ইউজারনেম: ${target.username})`)
else console.log('\nকোনো অ্যাডমিন নেই — নতুন অ্যাডমিন তৈরি হবে।')

const username = (await ask(`নতুন ইউজারনেম${target ? ` [Enter = ${target.username}]` : ''}: `)) || target?.username || ''
if (!/^\S{2,64}$/.test(username)) { console.error('ইউজারনেম অন্তত ২ অক্ষরের হতে হবে, মাঝে ফাঁকা রাখা যাবে না।'); process.exit(1) }
const taken = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | undefined
if (taken && taken.id !== target?.id) { console.error('এই ইউজারনেম অন্য একজন ব্যবহার করছেন।'); process.exit(1) }

const pw = await ask('নতুন পাসওয়ার্ড (লেখা দেখা যাবে না): ', true)
const pw2 = await ask('পাসওয়ার্ড আবার: ', true)
rl.close()
if (pw.length < 6) { console.error('পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।'); process.exit(1) }
if (pw !== pw2) { console.error('দুটি পাসওয়ার্ড মিলছে না।'); process.exit(1) }

if (target) {
  // also turns off two-factor sign-in: this is the way back in when the phone with the authenticator app is
  // lost and the recovery codes are gone (it needs access to the server, which an attacker on the web does not have)
  db.prepare("UPDATE users SET username = ?, password_hash = ?, active = 1, totp_secret_enc = NULL, totp_enabled = 0, totp_last_step = NULL, recovery_codes = '[]' WHERE id = ?").run(username, hashPassword(pw), target.id)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id) // log out old sessions
} else {
  db.prepare("INSERT INTO users (username, name, password_hash, role, active, created_at) VALUES (?, ?, ?, 'admin', 1, ?)").run(username, 'Admin', hashPassword(pw), Date.now())
}
console.log(`\nহয়ে গেছে। এখন ইউজারনেম "${username}" ও নতুন পাসওয়ার্ড দিয়ে /admin-এ লগইন করুন।`)
if (target) console.log('দুই-ধাপের যাচাই (Authenticator অ্যাপ) বন্ধ করা হয়েছে — লগইনের পর ড্যাশবোর্ড ▸ নিরাপত্তা থেকে আবার চালু করুন।')
