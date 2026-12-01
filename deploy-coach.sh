#!/usr/bin/env bash
# Despliegue del rol entrenador (0028) — ejecutar con: sudo bash deploy-coach.sh
set -euo pipefail
cd "$(dirname "$0")"

echo "==> 1/5 Construyendo imagen backend"
podman-compose build backend

echo "==> 2/5 Construyendo imagen frontend"
podman-compose build frontend

echo "==> 3/5 Recreando contenedores (backend aplica migraciones al arrancar)"
podman-compose up -d --force-recreate backend celery-worker celery-beat frontend nginx

echo "==> 4/5 Esperando a que el backend migre"
for i in $(seq 1 30); do
  if curl -sf http://localhost:8080/api/v1/health >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -s http://localhost:8080/api/v1/health; echo

echo "==> 5/5 Verificando migración 0028 en la base de datos"
PG=$(podman ps --format '{{.Names}}' | grep -i postgres | head -1 || true)
if [ -n "${PG}" ]; then
  podman exec "$PG" psql -U cycling -d cycling_platform -t -c "select version_num from alembic_version;" || true
  podman exec "$PG" psql -U cycling -d cycling_platform -t -c "select to_regclass('public.coach_athletes');" || true
  podman exec "$PG" psql -U cycling -d cycling_platform -t -c "select enum_range(null::userrole);" || true
else
  echo "AVISO: no encuentro el contenedor de postgres por nombre; revisa la migración a mano."
fi

echo "==> Frontend servido:"
curl -s http://localhost:8080/ | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1 || true

echo "==> Hecho. Si el health es ok y coach_athletes aparece, el despliegue está completo."
