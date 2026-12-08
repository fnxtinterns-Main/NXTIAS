#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/nxtias"
cd "$APP_DIR"

echo "==> Pulling latest code..."
git pull --ff-only

echo "==> Installing production Python dependencies..."
.venv/bin/pip install -r backend/requirements/prod.txt

echo "==> Running Django deploy check & migrations..."
set -a && source .env && set +a
cd "$APP_DIR/backend"
if [ -z "${REDIS_URL:-}" ]; then
  ../.venv/bin/python manage.py createcachetable
fi
../.venv/bin/python manage.py check --deploy
../.venv/bin/python manage.py migrate --noinput
../.venv/bin/python manage.py collectstatic --noinput

echo "==> Restarting Gunicorn & reloading Nginx..."
sudo systemctl restart nxtias
sudo systemctl reload nginx

echo "==> Healthcheck verification..."
HEALTH_JSON="$(curl -fsSL --max-time 20 https://nxtias.in/healthz)"
echo "$HEALTH_JSON"
echo "$HEALTH_JSON" | grep -q '"status": *"ok"'
echo "Deploy completed successfully!"
