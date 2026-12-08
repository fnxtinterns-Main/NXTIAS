#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/nxtias"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/nxtias}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

if [ -f "$APP_DIR/.env" ]; then
  set -a && source "$APP_DIR/.env" && set +a
fi

OUT_FILE="$BACKUP_DIR/nxtias_pg_${TIMESTAMP}.sql.gz"
echo "==> Dumping PostgreSQL database to $OUT_FILE..."
pg_dump "$DATABASE_URL" | gzip > "$OUT_FILE"

if [ -n "${AWS_STORAGE_BUCKET_NAME:-}" ] && command -v aws >/dev/null 2>&1; then
  echo "==> Uploading backup to s3://${AWS_STORAGE_BUCKET_NAME}/db-backups/..."
  aws s3 cp "$OUT_FILE" "s3://${AWS_STORAGE_BUCKET_NAME}/db-backups/"
fi

echo "==> Applying 14-day local retention..."
find "$BACKUP_DIR" -name "nxtias_pg_*.sql.gz" -mtime +14 -delete
echo "Backup complete: $OUT_FILE"
