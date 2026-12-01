#!/bin/bash
# Script de backup MÍNIMO - Solo código y configuración
# Excluye datos de ciclismo para mínimo tamaño

set -e

PROJECT_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/web_ia"
BACKUP_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo "=============================================="
echo "Backup MÍNIMO - Solo código + configuración"
echo "=============================================="
echo ""

mkdir -p "$BACKUP_DIR"
cd "$PROJECT_DIR"

MINIMAL_BACKUP="$BACKUP_DIR/cycling-platform-minimal-$TIMESTAMP.tar.gz"

echo "Creando backup mínimo (código + config)..."
echo "Excluyendo: node_modules, .git, datos, caches"
echo ""

tar -czf "$MINIMAL_BACKUP" \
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
  --exclude='academia/pdfs' \
  --exclude='project' \
  . 2>/dev/null

MINIMAL_SIZE=$(du -h "$MINIMAL_BACKUP" | cut -f1)

echo "✓ Backup mínimo creado exitosamente!"
echo ""
echo "Archivo: $MINIMAL_BACKUP"
echo "Tamaño:  $MINIMAL_SIZE"
echo ""
echo "Este backup incluye SOLO:"
echo "  ✓ Código fuente (frontend + backend)"
echo "  ✓ Scripts de deployment"
echo "  ✓ Documentación completa"
echo "  ✓ Configuración (nginx, docker-compose)"
echo "  ✓ Variables de entorno (.env.example)"
echo "  ✓ Dockerfiles y docker configs"
echo ""
echo "NO incluye:"
echo "  ✗ Datos de ciclismo (cycling-data/)"
echo "  ✗ PDFs de academia"
echo "  ✗ node_modules (se instalan con npm install)"
echo "  ✗ Git history"
echo ""
echo "Perfecto para transferir a otro equipo!"
echo ""
