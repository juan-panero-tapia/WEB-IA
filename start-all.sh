#!/bin/bash
# Script para iniciar todos los contenedores de la plataforma de ciclismo

set -e

echo "Iniciando contenedores de la plataforma de ciclismo..."

# Crear red si no existe
podman network create cycling-platform-network 2>/dev/null || echo "Red ya existe"

# 1. Postgres
echo "[1/8] Iniciando Postgres..."
podman start postgres 2>/dev/null || \
podman run -d --name postgres \
  --network cycling-platform-network \
  -e POSTGRES_USER=cycling_user \
  -e POSTGRES_PASSWORD=cycling_pass \
  -e POSTGRES_DB=cycling_db \
  postgres:16

# 2. Redis
echo "[2/8] Iniciando Redis..."
podman start redis 2>/dev/null || \
podman run -d --name redis \
  --network cycling-platform-network \
  redis:7-alpine

# 3. MinIO
echo "[3/8] Iniciando MinIO..."
podman start minio 2>/dev/null || \
podman run -d --name minio \
  --network cycling-platform-network \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=minioadmin \
  minio/minio server /data --console-address ":9001"

# Esperar a que los servicios base estén listos
echo "Esperando a que los servicios base estén listos..."
sleep 5

# 4. Backend
echo "[4/8] Iniciando Backend..."
podman start cycling-platform-backend 2>/dev/null || \
podman run -d --name cycling-platform-backend \
  --network cycling-platform-network \
  -p 8000:8000 \
  --env-file /mnt/c/Users/JPANEROT/OneDrive\ -\ azureford/@juan/opencode/web_ia/.env \
  cycling-platform-backend:latest

# 5. Celery Worker
echo "[5/8] Iniciando Celery Worker..."
podman start celery-worker 2>/dev/null || \
podman run -d --name celery-worker \
  --network cycling-platform-network \
  --env-file /mnt/c/Users/JPANEROT/OneDrive\ -\ azureford/@juan/opencode/web_ia/.env \
  cycling-platform-backend:latest \
  celery -A app.celery_app:celery_app worker --loglevel=info

# 6. Celery Beat
echo "[6/8] Iniciando Celery Beat..."
podman start celery-beat 2>/dev/null || \
podman run -d --name celery-beat \
  --network cycling-platform-network \
  --env-file /mnt/c/Users/JPANEROT/OneDrive\ -\ azureford/@juan/opencode/web_ia/.env \
  cycling-platform-backend:latest \
  celery -A app.celery_app:celery_app beat --loglevel=info

# 7. Frontend
echo "[7/8] Iniciando Frontend..."
podman start cycling-platform-frontend 2>/dev/null || \
podman run -d --name cycling-platform-frontend \
  --network cycling-platform-network \
  -p 3001:80 \
  cycling-platform-frontend:latest

# 8. Nginx
echo "[8/8] Iniciando Nginx..."
podman start nginx 2>/dev/null || \
podman run -d --name nginx \
  --network cycling-platform-network \
  -p 80:80 \
  -v /mnt/c/Users/JPANEROT/OneDrive\ -\ azureford/@juan/opencode/web_ia/nginx/nginx.conf:/etc/nginx/nginx.conf:ro \
  nginx:alpine

echo ""
echo "Todos los contenedores iniciados!"
echo ""
echo "Verificando estado..."
podman ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

echo ""
echo "Aplicación disponible en: http://localhost"
