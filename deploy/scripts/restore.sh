#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 /var/backups/nxtias/nxtias_pg_YYYYMMDD_HHMMSS.sql.gz"
  exit 1
fi

BACKUP_FILE="$1"
APP_DIR="/var/www/nxtias"
if [ -f "$APP_DIR/.env" ]; then
  set -a && source "$APP_DIR/.env" && set +a
fi

echo "WARNING: Restoring $BACKUP_FILE into $DATABASE_URL..."
gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL"
echo "Restore completed successfully!"
