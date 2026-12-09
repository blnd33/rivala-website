#!/bin/sh
# Nightly PostgreSQL backups with retention. Runs inside the `backup` service (postgres:17
# image) and writes compressed custom-format dumps to /backups.
#
#   BACKUP_HOUR            hour of day (0–23, server time) to run; default 2
#   BACKUP_RETENTION_DAYS  dumps older than this are deleted; default 14
#   BACKUP_NOW=1           take one backup immediately and exit (for testing or before upgrades)
#
# Uploaded images (the `media` volume, mounted read-only at /media) are archived alongside.
#
# Restore: pg_restore --clean --if-exists -d "$DATABASE_URL" /backups/rivala-YYYYmmdd-HHMMSS.dump
#          tar -xzf /backups/rivala-media-YYYYmmdd-HHMMSS.tar.gz -C <media volume>
set -eu

: "${PGHOST:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}"
HOUR="${BACKUP_HOUR:-2}"
KEEP_DAYS="${BACKUP_RETENTION_DAYS:-14}"
DIR=/backups

backup() {
  stamp=$(date +%Y%m%d-%H%M%S)
  tmp="$DIR/.rivala-$stamp.dump.partial"
  out="$DIR/rivala-$stamp.dump"
  echo "[backup] $(date -Iseconds) dumping $PGDATABASE"
  pg_dump --format=custom --compress=9 --no-owner --file="$tmp"
  mv "$tmp" "$out"
  echo "[backup] wrote $out ($(du -h "$out" | cut -f1))"
  if [ -d /media ]; then
    media="$DIR/rivala-media-$stamp.tar.gz"
    tar -czf "$media.partial" -C /media .
    mv "$media.partial" "$media"
    echo "[backup] wrote $media ($(du -h "$media" | cut -f1))"
  fi
  find "$DIR" \( -name 'rivala-*.dump' -o -name 'rivala-media-*.tar.gz' \) -type f -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/[backup] removed /'
}

mkdir -p "$DIR"

if [ "${BACKUP_NOW:-0}" = "1" ]; then
  backup
  exit 0
fi

until pg_isready -q; do sleep 2; done
echo "[backup] scheduled daily at ${HOUR}:00, keeping ${KEEP_DAYS} days"
last=""
while true; do
  today=$(date +%Y-%m-%d)
  if [ "$(date +%-H)" -eq "$HOUR" ] && [ "$last" != "$today" ]; then
    backup || echo "[backup] FAILED at $(date -Iseconds)" >&2
    last="$today"
  fi
  sleep 300
done
