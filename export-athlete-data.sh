#!/bin/bash
#
# Backup ligero con datos de atletas para exportar a otro equipo
# Incluye: docs/, scripts/, datos de atletas, configuración
#

set -e

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_NAME="athlete-data-export-${TIMESTAMP}"
WORK_DIR="/tmp/${BACKUP_NAME}"
OUTPUT_DIR="/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/backups"

# Colores
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo "=============================================="
echo "Backup de Datos de Atletas - Exportación"
echo "=============================================="
echo ""

# Crear directorio temporal
mkdir -p "$WORK_DIR"
cd "/mnt/c/Users/JPANEROT/OneDrive - azureford/@juan/opencode/web_ia"

echo -e "${BLUE}📦 Copiando documentación...${NC}"
mkdir -p "$WORK_DIR/docs"
cp -r docs/* "$WORK_DIR/docs/" 2>/dev/null || echo "  ⚠️  No docs to copy"

echo -e "${BLUE}📜 Copiando scripts...${NC}"
mkdir -p "$WORK_DIR/scripts"
cp -r scripts/* "$WORK_DIR/scripts/" 2>/dev/null || echo "  ⚠️  No scripts to copy"

echo -e "${BLUE}🗄️  Exportando datos de atletas desde PostgreSQL...${NC}"
# Exportar datos de usuarios, atletas, actividades, wellness, sleep
podman exec postgres pg_dump -U cycling -d cycling_platform \
  --data-only \
  --inserts \
  --column-inserts \
  --table=users \
  --table=athletes \
  --table=activities \
  --table=wellness_entries \
  --table=sleep_nights \
  --table=stress_tests \
  --table=body_measurements \
  > "$WORK_DIR/athlete_data.sql" 2>&1

if [ -s "$WORK_DIR/athlete_data.sql" ]; then
  ROWS=$(grep -c "INSERT INTO" "$WORK_DIR/athlete_data.sql" || echo "0")
  echo "  ✓ ${ROWS} filas exportadas"
else
  echo "  ⚠️  No se pudo exportar la base de datos (puede estar vacía)"
fi

echo -e "${BLUE}🔧 Exportando configuración...${NC}"
mkdir -p "$WORK_DIR/config"
# Copiar .env.example (no el .env real por seguridad)
cp .env.example "$WORK_DIR/config/.env.example" 2>/dev/null || true
cp docker-compose.yml "$WORK_DIR/config/" 2>/dev/null || true

# Copiar scripts de deployment
cp *.sh "$WORK_DIR/" 2>/dev/null || true
cp *.md "$WORK_DIR/" 2>/dev/null || true

# Crear README para el backup
cat > "$WORK_DIR/README.md" << 'EOF'
# Backup de Datos de Atletas - Cycling Platform

Generado: $(date)

## Contenido

- `docs/` - Documentación del sistema
- `scripts/` - Scripts de análisis y utilidades
- `athlete_data.sql` - Datos de atletas, actividades, wellness, sueño, tests
- `config/` - Archivos de configuración de ejemplo
- Scripts `.sh` - Scripts de despliegue y gestión

## Restaurar en otro equipo

### 1. Instalar el sistema base

```bash
# Clonar repositorio o copiar código fuente
# Configurar .env con tus credenciales
```

### 2. Iniciar servicios

```bash
./start-all.sh
```

### 3. Restaurar datos de atletas

```bash
# Copiar athlete_data.sql al servidor
podman cp athlete_data.sql postgres:/tmp/

# Importar datos
podman exec postgres psql -U cycling -d cycling_platform -f /tmp/athlete_data.sql
```

### 4. Verificar

- Accede a http://localhost
- Login con tus credenciales
- Verifica que aparezcan los atletas y sus datos

## Notas

- Este backup NO incluye:
  - Código fuente completo (backend/frontend)
  - Node_modules
  - Archivos grandes de academia/
  - Datos de cycling-data/ (excepto lo exportado)
  
- Para backup completo del código, usa: `./create-backup.sh`
EOF

echo -e "${BLUE}📊 Incluyendo informes generados...${NC}"
mkdir -p "$WORK_DIR/informes"
cp cycling-data/@informes/*.pdf "$WORK_DIR/informes/" 2>/dev/null || echo "  ℹ️  No reports found"
cp cycling-data/*.png "$WORK_DIR/informes/" 2>/dev/null || echo "  ℹ️  No charts found"
cp cycling-data/*.md "$WORK_DIR/informes/" 2>/dev/null || echo "  ℹ️  No markdown reports found"

echo ""
echo -e "${YELLOW}🗜️  Comprimiendo...${NC}"
cd /tmp
tar -czf "${OUTPUT_DIR}/${BACKUP_NAME}.tar.gz" "$BACKUP_NAME"

# Limpiar
rm -rf "$WORK_DIR"

# Calcular tamaño
SIZE=$(du -h "${OUTPUT_DIR}/${BACKUP_NAME}.tar.gz" | cut -f1)

echo ""
echo -e "${GREEN}✅ ¡Backup completado!${NC}"
echo ""
echo "📦 Archivo: ${OUTPUT_DIR}/${BACKUP_NAME}.tar.gz"
echo "📏 Tamaño:  ${SIZE}"
echo ""
echo "Contenido:"
echo "  ✓ docs/ - Documentación completa"
echo "  ✓ scripts/ - Scripts de análisis"
echo "  ✓ athlete_data.sql - Datos de atletas (usuarios, actividades, wellness, sueño)"
echo "  ✓ informes/ - PDFs e informes generados"
echo "  ✓ config/ - Configuración de ejemplo"
echo "  ✓ Scripts de deployment"
echo ""
echo "Para restaurar en otro equipo:"
echo "  1. tar -xzf ${BACKUP_NAME}.tar.gz"
echo "  2. cd ${BACKUP_NAME}"
echo "  3. cat README.md"
echo ""
