#!/bin/bash
# NTT Health & Sport - Container startup script (WSL)
set -e

NETWORK="cycling-platform-internal"
SUBNET="10.10.0.0/16"
WEB_IA="/mnt/c/Users/Nikelaos/Documents/web-ia"
SCRIPTS="/mnt/c/Users/Nikelaos/Documents/scripts"

echo "==> Ensuring network exists..."
podman network inspect "$NETWORK" >/dev/null 2>&1 || \
  podman network create --disable-dns --subnet "$SUBNET" "$NETWORK"

echo "==> Starting Postgres..."
podman start cycling-platform-postgres 2>/dev/null || \
podman run -d --name cycling-platform-postgres \
  --network "$NETWORK" --ip 10.10.0.10 \
  --restart unless-stopped \
  -e POSTGRES_USER=cycling \
  -e POSTGRES_PASSWORD=changeme \
  -e POSTGRES_DB=cycling_platform \
  -v postgres_data:/var/lib/postgresql/data \
  postgres:16

echo "==> Starting Redis..."
podman start cycling-platform-redis 2>/dev/null || \
podman run -d --name cycling-platform-redis \
  --network "$NETWORK" --ip 10.10.0.11 \
  --restart unless-stopped \
  redis:7-alpine

echo "==> Starting MinIO..."
podman start cycling-platform-minio 2>/dev/null || \
podman run -d --name cycling-platform-minio \
  --network "$NETWORK" --ip 10.10.0.12 \
  --restart unless-stopped \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=changeme \
  -v minio_data:/data \
  minio/minio server /data --console-address ':9001'

echo "==> Waiting 15s for Postgres to be ready..."
sleep 15

echo "==> Starting Backend..."
podman start cycling-platform-backend 2>/dev/null || \
podman run -d --name cycling-platform-backend \
  --network "$NETWORK" --ip 10.10.0.20 \
  --restart unless-stopped \
  --env-file "$WEB_IA/.env" \
  --add-host postgres:10.10.0.10 \
  --add-host redis:10.10.0.11 \
  --add-host minio:10.10.0.12 \
  --entrypoint /app/entrypoint.sh \
  -v "$SCRIPTS:/workspace/scripts:ro" \
  localhost/juan-cycling-platform-backend:latest

echo "==> Starting Celery Worker..."
podman start cycling-platform-celery-worker 2>/dev/null || \
podman run -d --name cycling-platform-celery-worker \
  --network "$NETWORK" --ip 10.10.0.21 \
  --restart unless-stopped \
  --env-file "$WEB_IA/.env" \
  --add-host postgres:10.10.0.10 \
  --add-host redis:10.10.0.11 \
  --add-host minio:10.10.0.12 \
  -v "$SCRIPTS:/workspace/scripts:ro" \
  localhost/juan-cycling-platform-celery-worker:latest \
  celery -A app.celery_app:celery_app worker --loglevel=info

echo "==> Starting Celery Beat..."
podman start cycling-platform-celery-beat 2>/dev/null || \
podman run -d --name cycling-platform-celery-beat \
  --network "$NETWORK" --ip 10.10.0.22 \
  --restart unless-stopped \
  --env-file "$WEB_IA/.env" \
  --add-host postgres:10.10.0.10 \
  --add-host redis:10.10.0.11 \
  --add-host minio:10.10.0.12 \
  -v "$SCRIPTS:/workspace/scripts:ro" \
  localhost/juan-cycling-platform-celery-beat:latest \
  celery -A app.celery_app:celery_app beat --loglevel=info

echo "==> Starting Frontend..."
podman start cycling-platform-frontend 2>/dev/null || \
podman run -d --name cycling-platform-frontend \
  --network "$NETWORK" --ip 10.10.0.30 \
  --restart unless-stopped \
  localhost/juan-cycling-platform-frontend:latest

echo "==> Starting Nginx..."
podman start cycling-platform-nginx 2>/dev/null || \
podman run -d --name cycling-platform-nginx \
  --network "$NETWORK" --ip 10.10.0.40 \
  --restart unless-stopped \
  -p 8080:80 \
  --add-host backend:10.10.0.20 \
  --add-host frontend:10.10.0.30 \
  --add-host minio:10.10.0.12 \
  -v "$WEB_IA/nginx/nginx.conf.docker:/etc/nginx/nginx.conf:ro" \
  nginx:alpine

echo ""
echo "========================================"
echo "All containers started!"
echo "========================================"
podman ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
echo ""
echo "App: http://localhost:8080"
