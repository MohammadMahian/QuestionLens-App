#!/usr/bin/env bash
# Restore a QuestionLens backup made by deploy/backup.sh. Run as root on the VPS.
#
#   sudo deploy/restore.sh --check  /var/backups/questionlens/daily/ql-YYYYmmdd-HHMMSS.db.gz.age
#       Restore drill: decrypt into a temp folder, check it, show row counts. The live site is not touched.
#   sudo deploy/restore.sh          /var/backups/questionlens/daily/ql-YYYYmmdd-HHMMSS.db.gz.age
#       Real restore: stop the site, move the current database aside, put the backup in place, start the site.
#   sudo deploy/restore.sh --secret-key /var/backups/questionlens/daily/ql-YYYYmmdd-HHMMSS.secret.key.age
#       Put back data/secret.key (only when QL_SECRET is not used).
#
# Decryption: .age files need the age private key (AGE_IDENTITY=path, copy it in only for the restore);
#             .enc files need BACKUP_PASSPHRASE_FILE, or openssl asks for the passphrase.
set -euo pipefail
umask 077

[ -r /etc/questionlens/backup.env ] && . /etc/questionlens/backup.env
APP_DIR="${APP_DIR:-/srv/questionlens/app}"
APP_USER="${APP_USER:-questionlens}"
SERVICE="${SERVICE:-questionlens}"
PORT="${PORT:-8787}"
DATA_DIR="$APP_DIR/data"
DB="$DATA_DIR/questionlens.db"

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }
usage() { sed -n '2,13p' "$0"; exit 2; }

MODE=restore
case "${1:-}" in
  --check) MODE=check; shift ;;
  --secret-key) MODE=key; shift ;;
  -h|--help|'') usage ;;
esac
FILE="${1:-}"
[ -f "$FILE" ] || die "backup file not found: $FILE"
[ "$(id -u)" = 0 ] || die "run with sudo"

decrypt() { # file -> stdout
  case "$1" in
    *.age)
      [ -n "${AGE_IDENTITY:-}" ] && [ -r "$AGE_IDENTITY" ] || die "set AGE_IDENTITY=/path/to/age-private-key"
      age -d -i "$AGE_IDENTITY" "$1" ;;
    *.enc)
      if [ -n "${BACKUP_PASSPHRASE_FILE:-}" ]; then openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$1"
      else openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$1"; fi ;;
    *) die "unknown file type (expected .age or .enc): $1" ;;
  esac
}

sql() {
  if command -v sqlite3 >/dev/null; then sqlite3 -readonly "$1" "$2"
  else node -e 'const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(process.argv[1], { readOnly: true }); for (const r of d.prepare(process.argv[2]).all()) console.log(Object.values(r).join("|"))' "$1" "$2"
  fi
}

STAMP="$(date +%Y%m%d-%H%M%S)"

if [ "$MODE" = key ]; then
  mkdir -p "$DATA_DIR"
  decrypt "$FILE" > "$DATA_DIR/secret.key.new"
  [ -f "$DATA_DIR/secret.key" ] && mv "$DATA_DIR/secret.key" "$DATA_DIR/secret.key.before-restore-$STAMP"
  mv "$DATA_DIR/secret.key.new" "$DATA_DIR/secret.key"
  chown "$APP_USER:$APP_USER" "$DATA_DIR"/secret.key*; chmod 600 "$DATA_DIR"/secret.key*
  log "secret.key restored. Restart the site: systemctl restart $SERVICE"
  exit 0
fi

# decrypt + unzip next to the live database (same disk, so the final move is instant)
if [ "$MODE" = check ]; then WORK="$(mktemp -d)"; else mkdir -p "$DATA_DIR"; WORK="$(mktemp -d "$DATA_DIR/.restore.XXXXXX")"; fi
trap 'rm -rf "$WORK"' EXIT
NEW="$WORK/questionlens.db"
decrypt "$FILE" | gunzip -c > "$NEW"

CHECK="$(sql "$NEW" 'PRAGMA integrity_check;')"
[ "$CHECK" = ok ] || die "the backup is damaged: $CHECK"
log "integrity: ok"
for t in users questions papers providers ai_usage; do
  log "  $t: $(sql "$NEW" "SELECT count(*) FROM $t;" 2>/dev/null || echo '?')"
done

if [ "$MODE" = check ]; then
  log "restore drill passed. The live site was not changed."
  exit 0
fi

log "stopping $SERVICE"
systemctl stop "$SERVICE"
OLD="$DATA_DIR/before-restore-$STAMP"
mkdir -p "$OLD"
for f in "$DB" "$DB-wal" "$DB-shm"; do [ -f "$f" ] && mv -- "$f" "$OLD/"; done
mv -- "$NEW" "$DB"
chown -R "$APP_USER:$APP_USER" "$DATA_DIR"
chmod 700 "$DATA_DIR" "$OLD"; chmod 600 "$DB"
log "starting $SERVICE"
systemctl start "$SERVICE"

for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:$PORT/api/setup" >/dev/null 2>&1; then
    log "site is up. The old database is kept in $OLD"
    log "to undo: systemctl stop $SERVICE; mv $OLD/questionlens.db* $DATA_DIR/; systemctl start $SERVICE"
    exit 0
  fi
  sleep 1
done
die "the site did not answer on port $PORT. Check: journalctl -u $SERVICE -n 100. Old database: $OLD"
