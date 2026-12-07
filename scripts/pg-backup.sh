#!/usr/bin/env bash
# Daily PostgreSQL backup for the cse03 stack. Dumps are unencrypted on this host,
# so the directory is 700 and files are 600. Encrypt before copying anywhere else.
set -euo pipefail
umask 077

DIR="${BACKUP_DIR:-$HOME/apps/cse03/db-backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
CONTAINER="${DB_CONTAINER:-cse03-db-1}"

mkdir -p "$DIR"
chmod 700 "$DIR"

ts="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$DIR/.pg-$ts.dump.partial"
out="$DIR/pg-$ts.dump"
trap 'rm -f "$tmp"' EXIT

docker exec "$CONTAINER" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$tmp"
docker exec -i "$CONTAINER" pg_restore --list < "$tmp" > /dev/null
mv "$tmp" "$out"

# Only prune after a new dump was written and validated above.
find "$DIR" -maxdepth 1 -name 'pg-*.dump' -mtime +"$KEEP_DAYS" -delete

echo "$(date -u +%FT%TZ) ok $(basename "$out") $(stat -c %s "$out") bytes"
