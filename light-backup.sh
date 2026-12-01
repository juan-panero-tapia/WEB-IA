#!/bin/bash
# Backup ULTRA-LIGERO - Solo código esencial
# Peso aproximado: <10MB

set -e

PROJECT_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/web_ia"
BACKUP_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo "=============================================="
echo "Backup ULTRA-LIGERO - Código esencial"
echo "=============================================="
echo ""

mkdir -p "$BACKUP_DIR"
cd "$PROJECT_DIR"

LIGHT_BACKUP="$BACKUP_DIR/cycling-platform-light-$TIMESTAMP.tar.gz"

echo "Creando backup ultra-ligero..."
echo "Solo: código + scripts + docs + configs"
echo ""

tar -czf "$LIGHT_BACKUP" \
  --exclude='node_modules' \
  --exclude='**/node_modules' \
  --exclude='dist' \
  --exclude='**/dist' \
  --exclude='build' \
  --exclude='**/build' \
  --exclude='.git' \
  --exclude='__pycache__' \
  --exclude='**/__pycache__' \
  --exclude='*.pyc' \
  --exclude='.cache' \
  --exclude='_backup' \
  --exclude='backups' \
  --exclude='*.bak' \
  --exclude='*.log' \
  --exclude='temp_test.png' \
  --exclude='.env.local' \
  --exclude='venv' \
  --exclude='*.tar.gz' \
  --exclude='*.zip' \
  --exclude='cycling-data' \
  --exclude='academia' \
  --exclude='project' \
  backend/ \
  frontend/ \
  nginx/ \
  scripts/ \
  *.sh \
  *.bat \
  *.ps1 \
  *.md \
  .env.example \
  .env \
  .dockerignore \
  docker-compose.yml \
  2>/dev/null

LIGHT_SIZE=$(du -h "$LIGHT_BACKUP" | cut -f1)

echo "✓ Backup ultra-ligero creado!"
echo ""
echo "Archivo: $LIGHT_BACKUP"
echo "Tamaño:  $LIGHT_SIZE"
echo ""
echo "Contenido:"
echo "  ✓ backend/ - Código Python + Dockerfiles"
echo "  ✓ frontend/ - Código React + Dockerfiles"
echo "  ✓ nginx/ - Configuración nginx"
echo "  ✓ scripts/ - Scripts Python"
echo "  ✓ Todos los .sh, .bat, .ps1"
echo "  ✓ Toda la documentación .md"
echo "  ✓ Configs (.env.example, docker-compose.yml)"
echo ""
echo "Listo para transferir por email o USB!"
echo ""
