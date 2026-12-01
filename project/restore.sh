#!/usr/bin/env bash
# restore.sh — Restaura un backup de Juan Cycling Platform en una nueva instalación Docker.
#
# Pre-requisitos:
#   1. La plataforma debe estar instalada y todos los contenedores corriendo
#      (al menos postgres debe estar healthy)
#   2. El backup debe contener database.dump y env.backup
#
# Uso:
#   chmod +x restore.sh
#   ./restore.sh backup_20260101_120000     → restaura ese backup
#   ./restore.sh                            → lista backups disponibles

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"
BACKUP_DIR="$SCRIPT_DIR/backups"

# ── Sin argumento: listar backups disponibles ─────────────────────────────────
if [ -z "$1" ]; then
    echo "=== Backups disponibles ==="
    if [ -d "$BACKUP_DIR" ]; then
        ls -lt "$BACKUP_DIR" | grep "^d" | awk '{print $NF}'
    else
        echo "(ninguno — directorio backups/ no existe)"
    fi
    echo ""
    echo "Uso: ./restore.sh <nombre_backup>"
    exit 0
fi

BACKUP_NAME="$1"
BACKUP_PATH="$BACKUP_DIR/$BACKUP_NAME"

if [ ! -d "$BACKUP_PATH" ]; then
    echo "ERROR: Backup no encontrado: $BACKUP_PATH"
    exit 1
fi

if [ ! -f "$BACKUP_PATH/database.dump" ]; then
    echo "ERROR: database.dump no encontrado en $BACKUP_PATH"
    exit 1
fi

# ── Leer variables de entorno ──────────────────────────────────────────────────
if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    set -a; source "$ENV_FILE"; set +a
fi

PG_HOST="${POSTGRES_HOST:-postgres}"
PG_PORT="${POSTGRES_PORT:-5432}"
PG_DB="${POSTGRES_DB:-cycling_platform}"
PG_USER="${POSTGRES_USER:-cycling}"
PG_PASS="${POSTGRES_PASSWORD:-changeme}"

echo "=== Juan Cycling Platform — Restore ==="
echo "Backup: $BACKUP_PATH"
echo ""

# ── Aviso sobre SECRET_KEY ────────────────────────────────────────────────────
if [ -f "$BACKUP_PATH/env.backup" ]; then
    BACKUP_KEY=$(grep "^SECRET_KEY=" "$BACKUP_PATH/env.backup" | cut -d= -f2-)
    CURRENT_KEY=$(grep "^SECRET_KEY=" "$ENV_FILE" 2>/dev/null | cut -d= -f2-)
    if [ -n "$BACKUP_KEY" ] && [ -n "$CURRENT_KEY" ] && [ "$BACKUP_KEY" != "$CURRENT_KEY" ]; then
        echo "⚠️  ADVERTENCIA: SECRET_KEY en el backup difiere de la actual."
        echo "   Las credenciales de Garmin e Intervals.icu NO podrán descifrarse."
        echo "   Para preservarlas, copia la SECRET_KEY del backup a tu .env:"
        echo "   $(grep "^SECRET_KEY=" "$BACKUP_PATH/env.backup")"
        echo ""
        read -rp "   ¿Continuar igualmente? (las credenciales quedarán inutilizables) [s/N]: " confirm
        if [[ "$confirm" != "s" && "$confirm" != "S" ]]; then
            echo "Abortado."
            exit 1
        fi
    fi
fi

# ── Confirmar restauración ────────────────────────────────────────────────────
echo "ATENCIÓN: esto REEMPLAZARÁ todos los datos actuales en la base de datos."
read -rp "¿Continuar? [s/N]: " confirm
if [[ "$confirm" != "s" && "$confirm" != "S" ]]; then
    echo "Abortado."
    exit 1
fi

# ── Restaurar dump ────────────────────────────────────────────────────────────
echo "[1/2] Restaurando base de datos..."

# Terminar conexiones activas
PGPASSWORD="$PG_PASS" psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -c \
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$PG_DB' AND pid <> pg_backend_pid();" \
    > /dev/null 2>&1 || true

# Borrar y recrear la BD
PGPASSWORD="$PG_PASS" psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres \
    -c "DROP DATABASE IF EXISTS $PG_DB;" \
    -c "CREATE DATABASE $PG_DB OWNER $PG_USER;" \
    > /dev/null

# Restaurar
PGPASSWORD="$PG_PASS" pg_restore \
    -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d "$PG_DB" \
    --no-owner --no-acl \
    "$BACKUP_PATH/database.dump"

echo "      Base de datos restaurada."

# ── Reiniciar backend para recargar conexiones ────────────────────────────────
echo "[2/2] Reiniciando backend..."
if command -v docker &>/dev/null; then
    docker compose restart backend celery-worker celery-beat 2>/dev/null || true
elif command -v podman &>/dev/null; then
    podman restart cycling-platform-backend cycling-platform-celery-worker cycling-platform-celery-beat 2>/dev/null || true
fi

echo ""
echo "=== Restore completado ==="
echo ""
echo "Credenciales de acceso restauradas:"
echo "  Admin:   roval@xfragil.org / (password del backup original)"
echo ""
echo "Si las credenciales de Garmin/Intervals no funcionan, ve a:"
echo "  Perfil → Integraciones → reintroduce usuario/password de Garmin e Intervals.icu"
