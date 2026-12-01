#!/bin/bash
# Script de backup completo de la plataforma de ciclismo
# Crea dos tipos de backup:
# 1. Backup completo (todo incluido)
# 2. Backup exportable (sin node_modules, caches, git history)

set -e

PROJECT_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/web_ia"
BACKUP_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo "=============================================="
echo "Backup de Plataforma de Ciclismo"
echo "=============================================="
echo ""
echo "Proyecto: $PROJECT_DIR"
echo "Destino: $BACKUP_DIR"
echo "Timestamp: $TIMESTAMP"
echo ""

# Crear directorio de backups si no existe
mkdir -p "$BACKUP_DIR"

cd "$PROJECT_DIR"

# ========================================
# 1. BACKUP COMPLETO
# ========================================
echo "[1/2] Creando backup completo..."
echo "Esto incluye node_modules, .git, y todos los archivos"
echo ""

FULL_BACKUP="$BACKUP_DIR/cycling-platform-full-backup-$TIMESTAMP.tar.gz"

tar -czf "$FULL_BACKUP" \
  --exclude='*.tar.gz' \
  --exclude='*.zip' \
  --exclude='temp_test.png' \
  --exclude='.env.local' \
  . 2>/dev/null || echo "Algunos archivos fueron omitidos"

FULL_SIZE=$(du -h "$FULL_BACKUP" | cut -f1)
echo "✓ Backup completo creado: $FULL_BACKUP ($FULL_SIZE)"
echo ""

# ========================================
# 2. BACKUP EXPORTABLE (OPTIMIZADO)
# ========================================
echo "[2/2] Creando backup exportable (sin node_modules, caches, .git)..."
echo "Este es más pequeño y listo para transferir a otro equipo"
echo ""

EXPORT_BACKUP="$BACKUP_DIR/cycling-platform-export-$TIMESTAMP.tar.gz"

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
  --exclude='*.pyo' \
  --exclude='.cache' \
  --exclude='**/.cache' \
  --exclude='_backup' \
  --exclude='backups' \
  --exclude='*.bak' \
  --exclude='*.log' \
  --exclude='logs' \
  --exclude='**/logs' \
  --exclude='temp_test.png' \
  --exclude='.env.local' \
  --exclude='venv' \
  --exclude='.venv' \
  --exclude='env' \
  --exclude='*.tar.gz' \
  --exclude='*.zip' \
  . 2>/dev/null || echo "Algunos archivos fueron omitidos"

EXPORT_SIZE=$(du -h "$EXPORT_BACKUP" | cut -f1)
echo "✓ Backup exportable creado: $EXPORT_BACKUP ($EXPORT_SIZE)"
echo ""

# ========================================
# 3. RESUMEN
# ========================================
echo "=============================================="
echo "Backups completados exitosamente"
echo "=============================================="
echo ""
echo "Backups creados:"
echo "  1. Completo:    $FULL_BACKUP ($FULL_SIZE)"
echo "  2. Exportable:  $EXPORT_BACKUP ($EXPORT_SIZE)"
echo ""
echo "Contenido del backup exportable:"
echo "  ✓ Código fuente (frontend + backend)"
echo "  ✓ Scripts de deployment"
echo "  ✓ Documentación (.md)"
echo "  ✓ Configuración (nginx, docker)"
echo "  ✓ Variables de entorno (.env.example)"
echo "  ✓ Dockerfiles"
echo ""
echo "Para restaurar en otro equipo:"
echo "  1. Extraer: tar -xzf $EXPORT_BACKUP"
echo "  2. Instalar dependencias: npm install (frontend), pip install (backend)"
echo "  3. Construir imágenes: ver DEPLOY.md"
echo "  4. Iniciar: bash start-all.sh"
echo ""
echo "Lista de backups en $BACKUP_DIR:"
ls -lh "$BACKUP_DIR" | grep cycling-platform | tail -10
echo ""
