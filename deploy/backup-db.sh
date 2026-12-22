#!/bin/bash
# Daily PostgreSQL backup with 7-day rotation. Installed to /usr/local/sbin by cron setup (see README.md).
set -euo pipefail
umask 077

DIR=/var/backups/postgres
set -a; . /etc/privateinhomecare.env; set +a
mkdir -p "$DIR"

OUT="$DIR/daily_$(date -u +%Y%m%d_%H%M%S).sql.gz"
trap 'rm -f "$OUT.tmp"' EXIT

# Refuse to start on a nearly full disk so a backup can never fill it.
FREE_MB=$(df -Pm "$DIR" | awk 'NR==2 {print $4}')
if [ "$FREE_MB" -lt 1024 ]; then
  echo "$(date -u +%FT%TZ) FAILED: only ${FREE_MB} MB free" >&2
  exit 1
fi

pg_dump "$DATABASE_URL" --no-owner --no-privileges --clean --if-exists | gzip -9 > "$OUT.tmp"
gzip -t "$OUT.tmp"
zcat "$OUT.tmp" | tail -n 10 | grep -q "PostgreSQL database dump complete"
mv "$OUT.tmp" "$OUT"

# Rotate only after a good backup, so failures never erase the last good copies.
find "$DIR" -maxdepth 1 -name 'daily_*.sql.gz' -mmin +$((7 * 24 * 60 - 60)) -delete

echo "$(date -u +%FT%TZ) OK: $OUT ($(stat -c%s "$OUT") bytes)"
