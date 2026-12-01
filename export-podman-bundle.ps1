# Script de exportación para Podman - Versión Optimizada
# Crea un ZIP compacto con la aplicación lista para desplegar

$ErrorActionPreference = "Stop"

Write-Host "=== Exportación para Podman - Bundle Optimizado ===" -ForegroundColor Cyan
Write-Host ""

# Configuración
$projectRoot = $PSScriptRoot
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$exportName = "cycling-platform-podman-$timestamp"
$exportDir = Join-Path $projectRoot "export_temp"
$zipFile = Join-Path $projectRoot "$exportName.zip"

# Limpiar exportación anterior si existe
if (Test-Path $exportDir) {
    Write-Host "Limpiando exportación anterior..." -ForegroundColor Yellow
    Remove-Item $exportDir -Recurse -Force
}

# Crear directorio temporal
Write-Host "Creando estructura de exportación..." -ForegroundColor Green
New-Item -ItemType Directory -Path $exportDir -Force | Out-Null

# === COPIAR ARCHIVOS DEL PROYECTO ===
Write-Host "Copiando archivos del proyecto..." -ForegroundColor Green

$projectFiles = @(
    "backend",
    "frontend",
    "nginx",
    "docker-compose.yml",
    ".dockerignore",
    ".env.example",
    "setup.sh",
    "backup.sh",
    "restore.sh",
    "DEPLOY.md",
    "MANUAL.md"
)

foreach ($item in $projectFiles) {
    $sourcePath = Join-Path (Join-Path $projectRoot "project") $item
    if (Test-Path $sourcePath) {
        $destPath = Join-Path $exportDir $item
        
        if (Test-Path $sourcePath -PathType Container) {
            Write-Host "  → Copiando carpeta: $item" -ForegroundColor Gray
            Copy-Item $sourcePath -Destination $destPath -Recurse -Force
        } else {
            Write-Host "  → Copiando archivo: $item" -ForegroundColor Gray
            Copy-Item $sourcePath -Destination $destPath -Force
        }
    } else {
        Write-Host "  ⚠ No encontrado: $item" -ForegroundColor Yellow
    }
}

# Copiar .env si existe (renombrado para seguridad)
$envSource = Join-Path (Join-Path $projectRoot "project") ".env"
if (Test-Path $envSource) {
    Write-Host "  → Copiando .env como .env.local" -ForegroundColor Gray
    Copy-Item $envSource -Destination (Join-Path $exportDir ".env.local") -Force
}

# === COPIAR DOCS ===
Write-Host "Copiando documentacion..." -ForegroundColor Green
$docsSource = Join-Path $projectRoot "docs"
if (Test-Path $docsSource) {
    $docsDest = Join-Path $exportDir "docs"
    Copy-Item $docsSource -Destination $docsDest -Recurse -Force
    Write-Host "  [OK] Documentacion incluida" -ForegroundColor Gray
}

# === COPIAR SCRIPTS ===
Write-Host "Copiando scripts..." -ForegroundColor Green
$scriptsSource = Join-Path $projectRoot "scripts"
if (Test-Path $scriptsSource) {
    $scriptsDest = Join-Path $exportDir "scripts"
    Copy-Item $scriptsSource -Destination $scriptsDest -Recurse -Force
    Write-Host "  [OK] Scripts incluidos" -ForegroundColor Gray
}

# === CREAR README DE DESPLIEGUE ===
Write-Host "Generando README de despliegue..." -ForegroundColor Green

$readmeContent = @"
# Cycling Platform - Despliegue con Podman

Este bundle contiene todo lo necesario para desplegar la plataforma de ciclismo con Podman.

## Contenido del Bundle

- **backend/**: Aplicación FastAPI + Celery
- **frontend/**: Aplicación React + Vite
- **nginx/**: Configuración del proxy reverso
- **docs/**: Documentación completa del proyecto
- **scripts/**: Scripts de utilidad (Python/PowerShell)
- **docker-compose.yml**: Orquestación de servicios con Podman Compose

## Requisitos

- Podman 4.0+
- Podman Compose
- 4GB RAM mínimo
- 10GB espacio en disco

## Instalación Rápida

### 1. Configurar variables de entorno

``````bash
# Copiar y editar el archivo de configuración
cp .env.example .env
nano .env
``````

Variables importantes:
- ``POSTGRES_PASSWORD``: Contraseña de PostgreSQL
- ``MINIO_ROOT_PASSWORD``: Contraseña de MinIO
- ``JWT_SECRET_KEY``: Secreto para JWT (generado automáticamente)

### 2. Construir y levantar servicios

``````bash
# Con Podman Compose
podman-compose up -d --build
``````

### 3. Verificar estado

``````bash
podman-compose ps
podman-compose logs -f backend
``````

### 4. Acceder a la aplicación

- **Frontend**: http://localhost
- **API Docs**: http://localhost/docs
- **MinIO Console**: http://localhost:9001

## Gestión de Datos

### Backup

``````bash
bash backup.sh
``````

### Restore

``````bash
bash restore.sh <backup-file.tar.gz>
``````

## Estructura de Volúmenes

- ``postgres_data``: Base de datos PostgreSQL
- ``minio_data``: Almacenamiento de objetos (archivos FIT, PDFs, etc.)

## Scripts Útiles

- ``scripts/analyze_wko4_structured.py``: Análisis de datos WKO4
- ``scripts/generar_pdfs.py``: Generación de informes PDF
- ``scripts/download_all_streams.py``: Descarga de streams de Garmin

## Documentación

Ver carpeta ``docs/`` para:
- ``guia-definitiva.md``: Guía completa de uso
- ``despligue.txt``: Detalles de despliegue
- ``base-conocimiento.md``: Base de conocimiento técnico
- ``glosario-de-comandos.md``: Comandos útiles

## Troubleshooting

### Los contenedores no inician

``````bash
podman-compose down
podman volume prune
podman-compose up -d --build
``````

### Error de conexión a PostgreSQL

Verificar que el servicio esté saludable:
``````bash
podman exec -it postgres pg_isready -U cycling_user
``````

### Error de permisos en volúmenes

``````bash
podman unshare chown -R 999:999 postgres_data
podman unshare chown -R 1000:1000 minio_data
``````

## Soporte

Consulta la documentación en ``docs/`` o revisa los logs:
``````bash
podman-compose logs -f [servicio]
``````

---

**Generado**: $timestamp
"@

Set-Content -Path (Join-Path $exportDir "README.md") -Value $readmeContent -Encoding UTF8

# === CREAR ARCHIVO DE COMANDOS ÚTILES ===
$commandsContent = @"
# Comandos Útiles para Podman

## Gestión de Servicios

# Iniciar todos los servicios
podman-compose up -d

# Ver logs en tiempo real
podman-compose logs -f

# Reiniciar un servicio
podman-compose restart backend

# Detener todos los servicios
podman-compose down

## Mantenimiento

# Ver uso de recursos
podman stats

# Limpiar imágenes no utilizadas
podman image prune -a

# Limpiar volúmenes no utilizados
podman volume prune

## Base de Datos

# Acceder a PostgreSQL
podman exec -it postgres psql -U cycling_user -d cycling_db

# Backup manual
podman exec postgres pg_dump -U cycling_user cycling_db > backup.sql

# Restore manual
cat backup.sql | podman exec -i postgres psql -U cycling_user cycling_db

## Logs y Debugging

# Ver logs de backend
podman-compose logs -f backend

# Ver logs de celery worker
podman-compose logs -f celery-worker

# Acceder al contenedor de backend
podman exec -it backend bash

## MinIO

# Acceder a MinIO CLI
podman exec -it minio mc alias set local http://localhost:9000 minioadmin minioadmin
podman exec -it minio mc ls local
"@

Set-Content -Path (Join-Path $exportDir "COMANDOS.md") -Value $commandsContent -Encoding UTF8

# === LIMPIAR ARCHIVOS INNECESARIOS ===
Write-Host "Optimizando bundle..." -ForegroundColor Green

# Eliminar node_modules del export
Get-ChildItem -Path $exportDir -Recurse -Directory -Filter "node_modules" | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "  [OK] Eliminados node_modules" -ForegroundColor Gray

# Eliminar __pycache__
Get-ChildItem -Path $exportDir -Recurse -Directory -Filter "__pycache__" | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "  [OK] Eliminados __pycache__" -ForegroundColor Gray

# Eliminar .git
Get-ChildItem -Path $exportDir -Recurse -Directory -Filter ".git" | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "  [OK] Eliminados .git" -ForegroundColor Gray

# Eliminar archivos de log
Get-ChildItem -Path $exportDir -Recurse -Filter "*.log" | Remove-Item -Force -ErrorAction SilentlyContinue
Write-Host "  [OK] Eliminados logs" -ForegroundColor Gray

# === CREAR ZIP ===
Write-Host ""
Write-Host "Creando archivo ZIP..." -ForegroundColor Green
Write-Host "  Origen: $exportDir" -ForegroundColor Gray
Write-Host "  Destino: $zipFile" -ForegroundColor Gray

# Comprimir con máxima compresión
Compress-Archive -Path "$exportDir\*" -DestinationPath $zipFile -CompressionLevel Optimal -Force

# === MOSTRAR RESULTADOS ===
Write-Host ""
Write-Host "=== Exportación Completada ===" -ForegroundColor Green
Write-Host ""

$zipSize = (Get-Item $zipFile).Length / 1MB
Write-Host "Archivo generado: $zipFile" -ForegroundColor Cyan
Write-Host "Tamaño: $([math]::Round($zipSize, 2)) MB" -ForegroundColor Cyan
Write-Host ""

# Listar contenido
Write-Host "Contenido del bundle:" -ForegroundColor Yellow
Get-ChildItem $exportDir -Name | ForEach-Object {
    $itemPath = Join-Path $exportDir $_
    if (Test-Path $itemPath -PathType Container) {
        $fileCount = (Get-ChildItem $itemPath -Recurse -File).Count
        Write-Host "  [DIR] $_ ($fileCount archivos)" -ForegroundColor Gray
    } else {
        Write-Host "  [FILE] $_" -ForegroundColor Gray
    }
}

# === LIMPIAR TEMPORAL ===
Write-Host ""
Write-Host "Limpiando archivos temporales..." -ForegroundColor Yellow
Remove-Item $exportDir -Recurse -Force

Write-Host ""
Write-Host "Bundle listo para desplegar con Podman" -ForegroundColor Green
Write-Host ""
Write-Host "Proximos pasos:" -ForegroundColor Cyan
Write-Host "  1. Extraer el ZIP en el servidor destino" -ForegroundColor White
Write-Host "  2. Configurar .env (copiar de .env.example)" -ForegroundColor White
Write-Host "  3. Ejecutar: podman-compose up -d --build" -ForegroundColor White
Write-Host ""
