#!/bin/bash
# NTT Health & Sport - despliegue aislado en el puerto 8100
# Uso (desde el propio WSL/podman machine):
#   bash deploy-8100.sh [--sin-restore]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NET="ntt8100-internal"
SUBNET="10.20.0.0/16"
PORT="${PORT:-8100}"
PORT_ALT="${PORT_ALT:-8080}"   # segundo puerto publico (vacio para desactivar)
PG_VOL="ntt8100_postgres_data"
MINIO_VOL="ntt8100_minio_data"
DUMP="$ROOT/../base-datos/juanpanero-db-2026-11-12.dump"
RESTORE=1
[ "${1:-}" = "--sin-restore" ] && RESTORE=0

echo "==> Proyecto: $ROOT"
echo "==> Red: $NET ($SUBNET)  |  Puerto: $PORT"

# ---------- Red y volumenes ----------
podman network inspect "$NET" >/dev/null 2>&1 || {
  echo "==> Creando red $NET"
  podman network create --disable-dns --subnet "$SUBNET" "$NET" >/dev/null
}
podman volume inspect "$PG_VOL" >/dev/null 2>&1 || podman volume create "$PG_VOL" >/dev/null
podman volume inspect "$MINIO_VOL" >/dev/null 2>&1 || podman volume create "$MINIO_VOL" >/dev/null

run_or_start() {
  local name="$1"; shift
  if podman container exists "$name"; then
    echo "==> Arrancando $name (ya existe)"
    podman start "$name" >/dev/null
  else
    echo "==> Creando $name"
    podman run -d --name "$name" --network "$NET" --restart unless-stopped "$@" >/dev/null
  fi
}

wait_for() {
  local name="$1" desc="$2"; shift 2
  echo -n "==> Esperando $desc"
  for _ in $(seq 1 60); do
    if "$@" >/dev/null 2>&1; then echo " OK"; return 0; fi
    echo -n "."; sleep 2
  done
  echo " TIMEOUT"; return 1
}

# ---------- Postgres ----------
run_or_start ntt8100-postgres \
  --ip 10.20.0.10 \
  -e POSTGRES_USER=cycling \
  -e POSTGRES_PASSWORD=changeme \
  -e POSTGRES_DB=cycling_platform \
  -v "$PG_VOL:/var/lib/postgresql/data" \
  docker.io/library/postgres:16

wait_for ntt8100-postgres "PostgreSQL" podman exec ntt8100-postgres pg_isready -U cycling -d cycling_platform

# ---------- Restaurar dump ----------
if [ "$RESTORE" = "1" ]; then
  TABLES=$(podman exec ntt8100-postgres psql -U cycling -d cycling_platform -tAc \
    "select count(*) from information_schema.tables where table_schema='public'")
  TABLES=$(echo "$TABLES" | tr -d '[:space:]')
  if [ "$TABLES" = "0" ]; then
    if [ -f "$DUMP" ]; then
      echo "==> Restaurando base de datos desde $DUMP"
      podman cp "$DUMP" ntt8100-postgres:/tmp/restore.dump
      podman exec ntt8100-postgres pg_restore -U cycling -d cycling_platform \
        --no-owner --no-privileges --clean --if-exists /tmp/restore.dump 2>&1 | tail -20 || true
      podman exec ntt8100-postgres rm -f /tmp/restore.dump
      echo "==> Restauracion finalizada"
    else
      echo "!! No se encontro el dump en $DUMP (se continua sin datos)"
    fi
  else
    echo "==> La base de datos ya tiene $TABLES tablas; no se restaura el dump"
  fi
fi

# ---------- Redis / MinIO ----------
run_or_start ntt8100-redis --ip 10.20.0.11 docker.io/library/redis:7-alpine
run_or_start ntt8100-minio \
  --ip 10.20.0.12 \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=changeme \
  -v "$MINIO_VOL:/data" \
  docker.io/minio/minio server /data --console-address ":9001"

wait_for ntt8100-redis "Redis" podman exec ntt8100-redis redis-cli ping

# ---------- Backend / Celery ----------
run_or_start ntt8100-backend \
  --ip 10.20.0.20 \
  --env-file "$ROOT/.env" \
  --add-host postgres:10.20.0.10 \
  --add-host redis:10.20.0.11 \
  --add-host minio:10.20.0.12 \
  --entrypoint /app/entrypoint.sh \
  -v "$ROOT/scripts:/workspace/scripts:ro" \
  localhost/juan-cycling-platform-backend:latest

run_or_start ntt8100-celery-worker \
  --ip 10.20.0.21 \
  --env-file "$ROOT/.env" \
  --add-host postgres:10.20.0.10 \
  --add-host redis:10.20.0.11 \
  --add-host minio:10.20.0.12 \
  -v "$ROOT/scripts:/workspace/scripts:ro" \
  localhost/juan-cycling-platform-backend:latest \
  celery -A app.celery_app:celery_app worker --loglevel=info

run_or_start ntt8100-celery-beat \
  --ip 10.20.0.22 \
  --env-file "$ROOT/.env" \
  --add-host postgres:10.20.0.10 \
  --add-host redis:10.20.0.11 \
  --add-host minio:10.20.0.12 \
  -v "$ROOT/scripts:/workspace/scripts:ro" \
  localhost/juan-cycling-platform-backend:latest \
  celery -A app.celery_app:celery_app beat --loglevel=info

# ---------- Frontend / Nginx ----------
run_or_start ntt8100-frontend \
  --ip 10.20.0.30 \
  localhost/juan-cycling-platform-frontend:latest

NGINX_PORTS=(-p "$PORT:80")
if [ -n "$PORT_ALT" ]; then NGINX_PORTS+=(-p "$PORT_ALT:80"); fi

run_or_start ntt8100-nginx \
  --ip 10.20.0.40 \
  "${NGINX_PORTS[@]}" \
  --add-host backend:10.20.0.20 \
  --add-host frontend:10.20.0.30 \
  --add-host minio:10.20.0.12 \
  -v "$ROOT/nginx/nginx.conf.docker:/etc/nginx/nginx.conf:ro" \
  docker.io/library/nginx:alpine

echo ""
echo "========================================"
echo " Despliegue 8100 completado"
echo " App: http://localhost:$PORT"
echo "========================================"
podman ps --filter name=ntt8100 --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
