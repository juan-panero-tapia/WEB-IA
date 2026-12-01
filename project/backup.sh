#!/usr/bin/env bash
# backup.sh — Exporta todos los datos de Juan Cycling Platform para migración o copia de seguridad.
#
# Qué incluye:
#   - Usuarios, perfiles y permisos
#   - Credenciales de Garmin e Intervals.icu (cifradas con SECRET_KEY)
#   - Entrenos (activity_records, activity_streams)
#   - Peso y composición corporal (weight_entries)
#   - Sueño (sleep_records)
#   - Forma física (form_records)
#   - Configuraciones de sync
#
# CRÍTICO: el .env (especialmente SECRET_KEY) debe acompañar siempre al backup.
# Las credenciales de Garmin/Intervals están cifradas con SECRET_KEY.
# Si SECRET_KEY cambia, las credenciales se vuelven ilegibles.
#
# Uso:
#   chmod +x backup.sh
#   ./backup.sh              → backup completo con timestamp
#   ./backup.sh mi-backup    → backup con nombre personalizado

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"
BACKUP_DIR="$SCRIPT_DIR/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_NAME="${1:-backup_$TIMESTAMP}"
BACKUP_PATH="$BACKUP_DIR/$BACKUP_NAME"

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

echo "=== Juan Cycling Platform — Backup ==="
echo "Destino: $BACKUP_PATH"
mkdir -p "$BACKUP_PATH"

# ── 1. Dump completo de la base de datos ──────────────────────────────────────
echo "[1/3] Exportando base de datos..."
PGPASSWORD="$PG_PASS" pg_dump \
    -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d "$PG_DB" \
    --no-owner --no-acl \
    -F c \
    -f "$BACKUP_PATH/database.dump"

echo "      Base de datos exportada: database.dump (formato custom pg_dump)"

# ── 2. Exportar .env (sin comentarios, con aviso) ─────────────────────────────
echo "[2/3] Copiando configuración (.env)..."
if [ -f "$ENV_FILE" ]; then
    cp "$ENV_FILE" "$BACKUP_PATH/env.backup"
    echo "      .env copiado como env.backup"
    echo "      IMPORTANTE: SECRET_KEY en este archivo descifra las credenciales de Garmin/Intervals."
    echo "      Guarda este archivo en lugar seguro. NO lo subas a repositorios públicos."
else
    echo "      WARN: .env no encontrado. Recuerda preservar SECRET_KEY manualmente."
fi

# ── 3. Crear manifiesto del backup ────────────────────────────────────────────
echo "[3/3] Creando manifiesto..."
cat > "$BACKUP_PATH/MANIFEST.txt" << EOF
Juan Cycling Platform — Backup Manifest
========================================
Fecha:       $(date -u +"%Y-%m-%d %H:%M:%S UTC")
Host origen: $(hostname)
Base datos:  $PG_DB
Usuario BD:  $PG_USER

Archivos incluidos:
  database.dump  — Dump completo PostgreSQL (formato custom)
  env.backup     — Variables de entorno (incluye SECRET_KEY para descifrar credenciales)
  MANIFEST.txt   — Este archivo

Qué contiene database.dump:
  - users, athlete_profiles, user_permissions
  - integration_credentials (Garmin + Intervals.icu, cifradas con SECRET_KEY)
  - user_sync_configs
  - activity_records, activity_streams  (entrenos)
  - weight_entries                       (peso y composición corporal)
  - sleep_records                        (sueño)
  - form_records                         (forma / CTL·ATL·TSB)
  - sync_jobs, alembic_version

Para restaurar en otra plataforma:
  ./restore.sh $BACKUP_NAME

SEGURIDAD:
  Las credenciales de Garmin e Intervals.icu están cifradas con Fernet(SHA256(SECRET_KEY)).
  Si usas una SECRET_KEY diferente en el destino, deberás volver a introducir las credenciales
  manualmente en la UI (Perfil → Integraciones).
EOF

echo ""
echo "=== Backup completado ==="
echo "Archivos en: $BACKUP_PATH"
ls -lh "$BACKUP_PATH"
