#!/usr/bin/env bash
# Encrypted online backup of the QuestionLens SQLite database.
# Runs from questionlens-backup.service (as the app user) with the app env and /etc/questionlens/backup.env.
# Steps: consistent snapshot (sqlite3 .backup, or VACUUM INTO via node) -> integrity check -> gzip -> encrypt
#        -> daily/ (keep KEEP_DAILY) and on Sundays weekly/ (keep KEEP_WEEKLY) -> optional rclone copy.
# The database alone cannot decrypt the saved AI keys: you also need QL_SECRET (or data/secret.key).
set -euo pipefail
umask 077

APP_DIR="${APP_DIR:-/srv/questionlens/app}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/questionlens}"
KEEP_DAILY="${KEEP_DAILY:-14}"
KEEP_WEEKLY="${KEEP_WEEKLY:-8}"
DB="${QL_DB:-data/questionlens.db}"
case "$DB" in /*) ;; *) DB="$APP_DIR/$DB" ;; esac

# Only remember whether the app uses QL_SECRET; never keep or print the value.
if [ -n "${QL_SECRET:-}" ]; then USES_ENV_SECRET=1; else USES_ENV_SECRET=0; fi
unset QL_SECRET

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

[ -f "$DB" ] || die "database not found: $DB"

if [ -n "${AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null || die "age is not installed (sudo apt install age)"
  EXT=age
elif [ -n "${BACKUP_PASSPHRASE_FILE:-}" ]; then
  [ -r "$BACKUP_PASSPHRASE_FILE" ] || die "cannot read BACKUP_PASSPHRASE_FILE"
  EXT=enc
else
  die "set AGE_RECIPIENT or BACKUP_PASSPHRASE_FILE in backup.env"
fi

# stdin -> encrypted stdout
encrypt() {
  if [ "$EXT" = age ]; then age -r "$AGE_RECIPIENT"
  else openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 -pass "file:$BACKUP_PASSPHRASE_FILE"
  fi
}

# sql <db> <query>: print rows, read-only
sql() {
  if command -v sqlite3 >/dev/null; then sqlite3 -readonly "$1" "$2"
  else node -e 'const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(process.argv[1], { readOnly: true }); for (const r of d.prepare(process.argv[2]).all()) console.log(Object.values(r).join("|"))' "$1" "$2"
  fi
}

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"
STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d "$BACKUP_DIR/.work.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
SNAP="$WORK/questionlens.db"

# 1. consistent copy while the site keeps running (WAL mode, waits up to 30 s for a busy writer)
if command -v sqlite3 >/dev/null; then
  sqlite3 "$DB" ".timeout 30000" ".backup '$SNAP'"
else
  node -e 'const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(process.argv[1]); d.exec("PRAGMA busy_timeout = 30000"); d.prepare("VACUUM INTO ?").run(process.argv[2])' "$DB" "$SNAP"
fi

# 2. the copy must be healthy
CHECK="$(sql "$SNAP" 'PRAGMA integrity_check;')"
[ "$CHECK" = ok ] || die "integrity check of the snapshot failed: $CHECK"
USERS="$(sql "$SNAP" 'SELECT count(*) FROM users;')"

# 3. compress + encrypt, then move into place in one step
OUT="$BACKUP_DIR/daily/ql-$STAMP.db.gz.$EXT"
gzip -9 -c "$SNAP" | encrypt > "$WORK/db.part"
mv "$WORK/db.part" "$OUT"
log "backup ok: $OUT ($(du -h "$OUT" | cut -f1), users: $USERS)"

# 4. the encryption key for AI keys
if [ "$USES_ENV_SECRET" = 0 ]; then
  if [ -f "$APP_DIR/data/secret.key" ]; then
    encrypt < "$APP_DIR/data/secret.key" > "$WORK/key.part"
    mv "$WORK/key.part" "$BACKUP_DIR/daily/ql-$STAMP.secret.key.$EXT"
    log "WARNING: QL_SECRET is not set, so data/secret.key was backed up (encrypted) next to the database."
    log "WARNING: set QL_SECRET in /etc/questionlens/questionlens.env and keep it offline; see deploy/README-bn.md."
  else
    log "WARNING: neither QL_SECRET nor data/secret.key found: saved AI keys cannot be decrypted after a restore."
  fi
else
  log "reminder: QL_SECRET is not in this backup. Keep it offline (password manager); the backup is useless without it."
fi

# 5. weekly copy on Sundays
if [ "$(date +%u)" = 7 ]; then
  for f in "$BACKUP_DIR/daily/ql-$STAMP".*; do cp -p -- "$f" "$BACKUP_DIR/weekly/"; done
  log "weekly copy made"
fi

# 6. keep the newest N backups (a backup = all files with the same stamp)
prune() {
  local dir="$1" keep="$2" s
  for s in $(find "$dir" -maxdepth 1 -type f -name 'ql-*' -printf '%f\n' \
      | sed -E 's/^ql-([0-9]{8}-[0-9]{6}).*/\1/' | sort -ru | tail -n +"$((keep + 1))"); do
    rm -f -- "$dir/ql-$s".*
  done
}
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"

# 7. optional off-site copy (files are already encrypted). Old remote files: use a bucket lifecycle rule.
if [ -n "${RCLONE_REMOTE:-}" ]; then
  command -v rclone >/dev/null || die "RCLONE_REMOTE is set but rclone is not installed"
  rclone copy "$BACKUP_DIR/daily" "$RCLONE_REMOTE/daily" --no-traverse
  rclone copy "$BACKUP_DIR/weekly" "$RCLONE_REMOTE/weekly" --no-traverse
  log "off-site copy ok: $RCLONE_REMOTE"
fi
