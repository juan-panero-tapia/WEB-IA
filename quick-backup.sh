#!/bin/bash
# Script de backup RÁPIDO - Solo backup exportable
# Omite backup completo para mayor velocidad

set -e

PROJECT_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/web_ia"
BACKUP_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo "=============================================="
echo "Backup EXPORTABLE de Plataforma de Ciclismo"
echo "=============================================="
echo ""

mkdir -p "$BACKUP_DIR"
cd "$PROJECT_DIR"

EXPORT_BACKUP="$BACKUP_DIR/cycling-platform-export-$TIMESTAMP.tar.gz"

echo "Creando backup exportable (esto puede tomar 2-3 minutos)..."
echo ""

tar -czf "$EXPORT_BACKUP" \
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
  --exclude='cycling-data/@entrenos/*.csv' \
  --exclude='cycling-data/*.png' \
  . 2>/dev/null

EXPORT_SIZE=$(du -h "$EXPORT_BACKUP" | cut -f1)

echo "✓ Backup exportable creado exitosamente!"
echo ""
echo "Archivo: $EXPORT_BACKUP"
echo "Tamaño:  $EXPORT_SIZE"
echo ""
echo "Este backup incluye:"
echo "  ✓ Código fuente completo"
echo "  ✓ Todos los scripts (.sh, .py, .bat, .ps1)"
echo "  ✓ Toda la documentación (.md)"
echo "  ✓ Configuraciones (nginx, docker-compose, .env.example)"
echo "  ✓ Dockerfiles"
echo ""
echo "Para usar en otro equipo:"
echo "  1. tar -xzf cycling-platform-export-*.tar.gz"
echo "  2. cd web_ia"
echo "  3. Leer DEPLOY-NOW.md para instrucciones"
echo ""
