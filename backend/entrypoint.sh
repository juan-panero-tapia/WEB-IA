#!/bin/sh
set -e

echo "==> Running Alembic migrations..."
cd /app
alembic upgrade head

echo "==> Running database seed (idempotent)..."
python scripts/seed_dev.py

echo "==> Seeding workout templates library (idempotent)..."
python scripts/seed_workout_templates.py || echo "WARN: no se pudo sembrar la biblioteca"

echo "==> Starting Gunicorn..."
exec gunicorn app.main:app \
    -w 4 \
    -k uvicorn.workers.UvicornWorker \
    --bind 0.0.0.0:8000 \
    --access-logfile - \
    --error-logfile -
