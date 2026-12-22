import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'

const file = process.env.QL_DB ?? 'data/questionlens.db'
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })

export const db = new DatabaseSync(file)
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
// another process holding the file for a moment (a backup, a second server) makes a write wait up to 5 s instead of failing
db.exec('PRAGMA busy_timeout = 5000;')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','teacher')),
  active INTEGER NOT NULL DEFAULT 1,
  daily_ai_limit INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('anthropic','openai','gemini','custom')),
  base_url TEXT NOT NULL DEFAULT '',
  api_key_enc TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,
  vision INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS questions_owner ON questions(owner_id);
CREATE TABLE IF NOT EXISTS papers (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS taxonomy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('class','subject','chapter')),
  name TEXT NOT NULL,
  parent_id INTEGER REFERENCES taxonomy(id) ON DELETE CASCADE,
  mixed INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS memory_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope_kind TEXT NOT NULL CHECK (scope_kind IN ('global','subject','type','class')),
  scope_value TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memory_examples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memory_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  before TEXT NOT NULL,
  after TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','kept')),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  provider_id INTEGER,
  task TEXT NOT NULL,
  ok INTEGER NOT NULL,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at INTEGER NOT NULL
);
`)

// questions.hidden: a shared question its owner removed from their own list; it stays in the bank for
// everyone else (shared questions are never deleted)
if (!(db.prepare('PRAGMA table_info(questions)').all() as { name: string }[]).some((c) => c.name === 'hidden'))
  db.exec('ALTER TABLE questions ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0')

// providers.priority: the order in which models are tried when one fails (added after first release)
if (!(db.prepare('PRAGMA table_info(providers)').all() as { name: string }[]).some((c) => c.name === 'priority'))
  db.exec('ALTER TABLE providers ADD COLUMN priority INTEGER NOT NULL DEFAULT 100')

// memory_examples.qkey: one sample per question (added after first release). Backfills the key
// (the question's id, else its stem) and removes the duplicate copies, keeping the oldest.
if (!(db.prepare('PRAGMA table_info(memory_examples)').all() as { name: string }[]).some((c) => c.name === 'qkey')) {
  db.exec('ALTER TABLE memory_examples ADD COLUMN qkey TEXT')
  const rows = db.prepare('SELECT id, question FROM memory_examples ORDER BY id').all() as { id: number; question: string }[]
  const seen = new Set<string>()
  const setKey = db.prepare('UPDATE memory_examples SET qkey = ? WHERE id = ?'), drop = db.prepare('DELETE FROM memory_examples WHERE id = ?')
  db.exec('BEGIN')
  for (const r of rows) {
    let key: string
    try { key = sampleKey(JSON.parse(r.question)) } catch { key = 'row:' + r.id }
    if (seen.has(key)) drop.run(r.id); else { seen.add(key); setKey.run(key, r.id) }
  }
  db.exec('COMMIT')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS memory_examples_qkey ON memory_examples(qkey)')
}

// Profile pictures: kept in their own table so loading a user never drags the picture along
db.exec(`CREATE TABLE IF NOT EXISTS avatars (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL, data BLOB NOT NULL, updated_at INTEGER NOT NULL)`)

// Accounts and plans (added for self sign-up). Teachers the admin made before this keep
// unlimited use, so nothing changes for them; new sign-ups start on the free plan.
{
  const cols = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!cols.has('plan_kind')) {
    db.exec(`ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN plan_kind TEXT NOT NULL DEFAULT 'free';
      ALTER TABLE users ADD COLUMN plan_until INTEGER;
      ALTER TABLE users ADD COLUMN auto_share INTEGER NOT NULL DEFAULT 1;
      UPDATE users SET plan_kind = 'unlimited';`)
  }
  // the admin can give one free teacher more than the free plan allows (NULL = the site's free limit)
  const ucols2 = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols2.has('free_ai')) db.exec(`ALTER TABLE users ADD COLUMN free_ai INTEGER;
      ALTER TABLE users ADD COLUMN free_images INTEGER;
      ALTER TABLE users ADD COLUMN free_papers INTEGER;
      ALTER TABLE users ADD COLUMN limit_request TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN limit_request_at INTEGER;`)
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email COLLATE NOCASE) WHERE email != '';
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      months INTEGER NOT NULL,
      amount TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL,
      sender TEXT NOT NULL DEFAULT '',
      trx_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      decided_at INTEGER
    );`)
  // one AI job (a full paper is several calls) counts once; pages sent count against the free page limit
  const ucols = new Set((db.prepare('PRAGMA table_info(ai_usage)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols.has('job')) db.exec("ALTER TABLE ai_usage ADD COLUMN job TEXT; ALTER TABLE ai_usage ADD COLUMN images INTEGER NOT NULL DEFAULT 0;")
  // questions asked for in each call: a job may ask for only so many in all
  if (!ucols.has('questions')) db.exec('ALTER TABLE ai_usage ADD COLUMN questions INTEGER NOT NULL DEFAULT 0')
  // email check: accounts made before this count as checked; new sign-ups get a 6-digit code by email
  const ucols3 = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols3.has('email_verified')) db.exec(`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
      UPDATE users SET email_verified = 1 WHERE email != '';`)
  db.exec(`CREATE TABLE IF NOT EXISTS email_codes (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0
    );`)
  // a one-click "verify email" link in the same mail (only its sha256 is kept; it lasts longer than the code)
  const ecols = new Set((db.prepare('PRAGMA table_info(email_codes)').all() as { name: string }[]).map((c) => c.name))
  if (!ecols.has('link_hash')) db.exec('ALTER TABLE email_codes ADD COLUMN link_hash TEXT')
  if (!ecols.has('link_expires_at')) db.exec('ALTER TABLE email_codes ADD COLUMN link_expires_at INTEGER NOT NULL DEFAULT 0')
  db.exec('CREATE INDEX IF NOT EXISTS email_codes_link ON email_codes(link_hash)')
  // every TrxID ever sent stays here, even when the account or its history is deleted, so it cannot be used twice
  db.exec(`CREATE TABLE IF NOT EXISTS trx_used (trx_id TEXT PRIMARY KEY, user_id INTEGER, username TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
    INSERT OR IGNORE INTO trx_used(trx_id, user_id, username, created_at)
      SELECT s.trx_id, s.user_id, COALESCE(u.username, ''), s.created_at FROM subscriptions s LEFT JOIN users u ON u.id = s.user_id;`)
  // what the AI really wrote (a hash of each question's stem), so learning only trusts real AI questions
  db.exec(`CREATE TABLE IF NOT EXISTS ai_outputs (hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS ai_usage_user_time ON ai_usage(user_id, created_at);
    CREATE INDEX IF NOT EXISTS ai_usage_user_job ON ai_usage(user_id, job);`)
  // limit packages (set limits for a set price and time) and credits (pay once, use until spent)
  const ucols4 = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols4.has('credits')) db.exec(`ALTER TABLE users ADD COLUMN package_id TEXT;
      ALTER TABLE users ADD COLUMN package_until INTEGER;
      ALTER TABLE users ADD COLUMN credits INTEGER NOT NULL DEFAULT 0;`)
  const scols = new Set((db.prepare('PRAGMA table_info(subscriptions)').all() as { name: string }[]).map((c) => c.name))
  if (!scols.has('kind')) db.exec(`ALTER TABLE subscriptions ADD COLUMN kind TEXT NOT NULL DEFAULT 'unlimited';
      ALTER TABLE subscriptions ADD COLUMN item TEXT NOT NULL DEFAULT '';
      ALTER TABLE subscriptions ADD COLUMN item_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE subscriptions ADD COLUMN credits INTEGER NOT NULL DEFAULT 0;`)
  // payment history is the site's accounts: it stays when a teacher's account is deleted (user_id becomes empty)
  const subUser = (db.prepare('PRAGMA table_info(subscriptions)').all() as { name: string; notnull: number }[]).find((c) => c.name === 'user_id')
  if (subUser?.notnull) {
    db.exec('PRAGMA foreign_keys = OFF')
    db.exec('BEGIN')
    try {
      db.exec(`CREATE TABLE subscriptions_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          username TEXT NOT NULL DEFAULT '',
          months INTEGER NOT NULL,
          amount TEXT NOT NULL DEFAULT '',
          method TEXT NOT NULL,
          sender TEXT NOT NULL DEFAULT '',
          trx_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          decided_at INTEGER,
          kind TEXT NOT NULL DEFAULT 'unlimited',
          item TEXT NOT NULL DEFAULT '',
          item_name TEXT NOT NULL DEFAULT '',
          credits INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO subscriptions_new(id, user_id, username, months, amount, method, sender, trx_id, status, note, created_at, decided_at, kind, item, item_name, credits)
          SELECT s.id, s.user_id, COALESCE(u.username, ''), s.months, s.amount, s.method, s.sender, s.trx_id, s.status, s.note, s.created_at, s.decided_at, s.kind, s.item, s.item_name, s.credits
          FROM subscriptions s LEFT JOIN users u ON u.id = s.user_id;
        DROP TABLE subscriptions;
        ALTER TABLE subscriptions_new RENAME TO subscriptions;`)
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e } finally { db.exec('PRAGMA foreign_keys = ON') }
  }
  // AI providers: free or paid key, and what each is for (admin grouping only)
  const pcols = new Set((db.prepare('PRAGMA table_info(providers)').all() as { name: string }[]).map((c) => c.name))
  if (!pcols.has('tier')) db.exec(`ALTER TABLE providers ADD COLUMN tier TEXT NOT NULL DEFAULT 'free';
      ALTER TABLE providers ADD COLUMN category TEXT NOT NULL DEFAULT 'text';`)
  // the line in front of each model: calls at the same time, and calls per minute (0 = no limit)
  if (!pcols.has('max_parallel')) db.exec(`ALTER TABLE providers ADD COLUMN max_parallel INTEGER NOT NULL DEFAULT 4;
      ALTER TABLE providers ADD COLUMN rpm INTEGER NOT NULL DEFAULT 0;`)
  // calls per day (0 = no limit), and whether the limits are the model's own or shared by every model of one key
  if (!pcols.has('rpd')) db.exec('ALTER TABLE providers ADD COLUMN rpd INTEGER NOT NULL DEFAULT 0')
  if (!pcols.has('limit_scope')) db.exec("ALTER TABLE providers ADD COLUMN limit_scope TEXT NOT NULL DEFAULT 'model'")
  // share reward: each AI use gets a run id the server keeps; sharing the questions of 5 different uses earns 1 credit.
  // share_rewards holds every use that was counted, for ever, so the same use never counts twice.
  const ucols5 = new Set((db.prepare('PRAGMA table_info(ai_usage)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols5.has('run')) db.exec('ALTER TABLE ai_usage ADD COLUMN run TEXT')
  const ucols6 = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols6.has('share_credited')) db.exec('ALTER TABLE users ADD COLUMN share_credited INTEGER NOT NULL DEFAULT 0')
  db.exec(`CREATE TABLE IF NOT EXISTS share_rewards (
      user_id INTEGER NOT NULL,
      run_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, run_id)
    );
    CREATE INDEX IF NOT EXISTS ai_usage_run ON ai_usage(run);`)
  // indexes for the lists and checks that run often
  db.exec(`CREATE INDEX IF NOT EXISTS ai_usage_provider_time ON ai_usage(provider_id, created_at);
    CREATE INDEX IF NOT EXISTS papers_owner ON papers(owner_id);
    CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions(user_id, status);
    CREATE INDEX IF NOT EXISTS subscriptions_trx ON subscriptions(trx_id);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS questions_shared ON questions(shared, updated_at);`)
  // one-time notices for a teacher (e.g. "your payment is approved"), shown once on the site
  db.exec(`CREATE TABLE IF NOT EXISTS user_notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      data TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      seen_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS user_notices_user ON user_notices(user_id, seen_at);`)
  // admin two-factor sign-in with an authenticator app: the secret (encrypted), on/off, the last code step
  // accepted (a code cannot be used twice) and the hashes of the one-time recovery codes
  const ucols7 = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name))
  if (!ucols7.has('totp_enabled')) db.exec(`ALTER TABLE users ADD COLUMN totp_secret_enc TEXT;
      ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN totp_last_step INTEGER;
      ALTER TABLE users ADD COLUMN recovery_codes TEXT NOT NULL DEFAULT '[]';`)
  // sessions: when made and last used (admin sessions end after 12 hours, or 2 hours unused),
  // and when the admin last typed a code (sensitive actions need one from the last 10 minutes)
  const sescols = new Set((db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[]).map((c) => c.name))
  if (!sescols.has('created_at')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN created_at INTEGER;
      ALTER TABLE sessions ADD COLUMN last_seen INTEGER;
      ALTER TABLE sessions ADD COLUMN totp_verified_at INTEGER;`)
    db.prepare('UPDATE sessions SET created_at = ?, last_seen = ?').run(Date.now(), Date.now())
  }
  // sessions are kept by the sha256 of the cookie (auth.ts sessionId): sessions saved before that are hashed
  // in place once, so everyone stays logged in and a copy of the database holds no usable session
  const raw = db.prepare('SELECT token FROM sessions WHERE length(token) != 64').all() as { token: string }[]
  if (raw.length) {
    const up = db.prepare('UPDATE sessions SET token = ? WHERE token = ?')
    db.exec('BEGIN')
    try { for (const r of raw) up.run(createHash('sha256').update(r.token).digest('hex'), r.token); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  // what admins did: who, what, to what, from where (never a key, password or code)
  db.exec(`CREATE TABLE IF NOT EXISTS admin_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      detail TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS admin_audit_time ON admin_audit(created_at);
    CREATE INDEX IF NOT EXISTS admin_audit_action ON admin_audit(action, created_at);
    CREATE INDEX IF NOT EXISTS admin_audit_admin_ip ON admin_audit(admin_id, action, ip);`)
}

// Madrasa subjects (added after first release): insert the ones that are missing.
{
  const have = new Set((db.prepare("SELECT name FROM taxonomy WHERE kind = 'subject'").all() as { name: string }[]).map((r) => r.name))
  const max = (db.prepare("SELECT COALESCE(MAX(sort), 0) m FROM taxonomy WHERE kind = 'subject'").get() as { m: number }).m
  const add = db.prepare("INSERT INTO taxonomy(kind, name, parent_id, mixed, sort) VALUES('subject', ?, NULL, 0, ?)")
  if (have.size) ['আরবি ১ম পত্র', 'আরবি ২য় পত্র', 'কুরআন মাজিদ ও তাজবিদ', 'হাদিস শরিফ', 'আকাইদ ও ফিকহ']
    .filter((n) => !have.has(n)).forEach((n, i) => add.run(n, max + 1 + i))
}

/** The key that makes a memory sample unique: the question's id, or its stem when it has none. */
export function sampleKey(q: { id?: string; stem?: string }): string {
  return q.id ? 'id:' + q.id : 'stem:' + String(q.stem ?? '').replace(/\s+/g, ' ').trim()
}

export function getSetting(key: string): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value
}
export function setSetting(key: string, value: string) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

/** First run: Bangladesh class/subject list and the base memory rules. */
export function seedDefaults() {
  if (getSetting('seeded')) return
  const now = Date.now()
  const addT = db.prepare('INSERT INTO taxonomy(kind, name, parent_id, mixed, sort) VALUES(?, ?, NULL, ?, ?)')
  const classes = ['প্রথম শ্রেণি', 'দ্বিতীয় শ্রেণি', 'তৃতীয় শ্রেণি', 'চতুর্থ শ্রেণি', 'পঞ্চম শ্রেণি', 'ষষ্ঠ শ্রেণি', 'সপ্তম শ্রেণি', 'অষ্টম শ্রেণি', 'নবম শ্রেণি', 'দশম শ্রেণি', 'একাদশ শ্রেণি', 'দ্বাদশ শ্রেণি', 'এসএসসি', 'দাখিল', 'এইচএসসি', 'আলিম', 'ভর্তি পরীক্ষা']
  classes.forEach((c, i) => addT.run('class', c, 0, i))
  const subjects: [string, number][] = [
    ['বাংলা', 0], ['বাংলা ১ম পত্র', 0], ['বাংলা ২য় পত্র', 0], ['English', 0], ['English 1st Paper', 0], ['English 2nd Paper', 0],
    ['গণিত', 1], ['উচ্চতর গণিত', 1], ['সাধারণ বিজ্ঞান', 0], ['পদার্থবিজ্ঞান', 1], ['রসায়ন', 1], ['জীববিজ্ঞান', 0],
    ['তথ্য ও যোগাযোগ প্রযুক্তি', 1], ['হিসাববিজ্ঞান', 1], ['ফিন্যান্স ও ব্যাংকিং', 1], ['ব্যবসায় উদ্যোগ', 0],
    ['বাংলাদেশ ও বিশ্বপরিচয়', 0], ['ইসলাম ও নৈতিক শিক্ষা', 0], ['হিন্দুধর্ম ও নৈতিক শিক্ষা', 0], ['ভূগোল ও পরিবেশ', 0],
    ['অর্থনীতি', 0], ['পৌরনীতি ও নাগরিকতা', 0], ['কৃষিশিক্ষা', 0], ['সাধারণ জ্ঞান', 0],
  ]
  subjects.forEach(([s, mixed], i) => addT.run('subject', s, mixed, i))

  const addR = db.prepare('INSERT INTO memory_rules(scope_kind, scope_value, text, enabled, created_at) VALUES(?, ?, ?, 1, ?)')
  const rules: [string, string, string][] = [
    ['global', '', 'প্রশ্ন বাংলাদেশের শিক্ষা বোর্ডের হুবহু ফরমেটে হবে। ভাষা সহজ, স্পষ্ট ও পাঠ্যবই অনুযায়ী হবে।'],
    ['global', '', 'বাংলা প্রশ্নে বাংলা সংখ্যা (১, ২, ৩) ব্যবহার করবে। তবে মিশ্র ফরমেটের বিষয়ে (গণিত, উচ্চতর গণিত, পদার্থ, রসায়ন, আইসিটি, হিসাববিজ্ঞান ইত্যাদি) সমীকরণ, রাশি, চলক ও সূত্রের ভেতরের সংখ্যা ইংরেজিতে (1, 2, 3, x, y) লিখবে; চারপাশের বাক্য বাংলায় থাকবে।'],
    ['global', '', 'ভগ্নাংশ a/b আকারে লিখবে (যেমন 1/x, 3/4); সূচক ² ³ বা ^ দিয়ে লিখবে। প্রশ্ন নম্বর বা ক/খ/গ লেবেল প্রশ্নের লেখার ভেতরে দেবে না।'],
    ['type', 'mcq', 'বহুনির্বাচনি প্রশ্নে ঠিক ৪টি অপশন থাকবে। সাধারণ, বহুপদী সমাপ্তিসূচক (i, ii, iii — নিচের কোনটি সঠিক?) এবং অভিন্ন তথ্যভিত্তিক প্রশ্ন মিশিয়ে দেবে।'],
    ['type', 'cq', 'সৃজনশীল প্রশ্নে একটি উদ্দীপক এবং ক (জ্ঞান), খ (অনুধাবন), গ (প্রয়োগ), ঘ (উচ্চতর দক্ষতা) অংশ থাকবে; নম্বর ১, ২, ৩, ৪। গণিত ও উচ্চতর গণিতে অংশ ক, খ, গ এবং নম্বর ২, ৪, ৪।'],
  ]
  rules.forEach(([k, v, t]) => addR.run(k, v, t, now))
  setSetting('seeded', '1')
}
