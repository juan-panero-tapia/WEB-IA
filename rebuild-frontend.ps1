# Script para reconstruir el frontend con los cambios del widget PowerCurve
# Ejecutar desde: C:\Users\JPANEROT\OneDrive - azureford\@juan\opencode\web_ia

Write-Host "================================================" -ForegroundColor Cyan
Write-Host "Reconstruyendo Frontend - Widget PowerCurve" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""

# Verificar que Docker está disponible
Write-Host "[0/5] Verificando Docker..." -ForegroundColor Yellow
try {
    $dockerVersion = docker --version 2>&1
    Write-Host "Docker encontrado: $dockerVersion" -ForegroundColor Green
} catch {
    Write-Host "ERROR: Docker no está disponible." -ForegroundColor Red
    Write-Host "Por favor, asegúrate de que Docker Desktop está instalado y en ejecución." -ForegroundColor Red
    pause
    exit 1
}
Write-Host ""

# Construir imagen
Write-Host "[1/5] Construyendo imagen frontend..." -ForegroundColor Yellow
docker build -t cycling-platform-frontend:latest -f Dockerfile.frontend .
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Fallo al construir la imagen" -ForegroundColor Red
    pause
    exit 1
}
Write-Host "Imagen construida exitosamente" -ForegroundColor Green
Write-Host ""

# Detener contenedor
Write-Host "[2/5] Deteniendo contenedor anterior..." -ForegroundColor Yellow
docker stop cycling-platform-frontend 2>$null
Write-Host "Contenedor detenido" -ForegroundColor Green
Write-Host ""

# Eliminar contenedor
Write-Host "[3/5] Eliminando contenedor anterior..." -ForegroundColor Yellow
docker rm cycling-platform-frontend 2>$null
Write-Host "Contenedor eliminado" -ForegroundColor Green
Write-Host ""

# Crear nuevo contenedor
Write-Host "[4/5] Creando nuevo contenedor..." -ForegroundColor Yellow
docker run -d --name cycling-platform-frontend --network cycling-platform-network -p 3001:3001 cycling-platform-frontend:latest
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Fallo al crear el contenedor" -ForegroundColor Red
    pause
    exit 1
}
Write-Host "Contenedor creado y en ejecución" -ForegroundColor Green
Write-Host ""

# Reiniciar nginx
Write-Host "[5/5] Reiniciando nginx..." -ForegroundColor Yellow
docker restart nginx
Write-Host "Nginx reiniciado" -ForegroundColor Green
Write-Host ""

Write-Host "================================================" -ForegroundColor Cyan
Write-Host "Reconstrucción completada exitosamente!" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "El widget PowerCurve ha sido eliminado de /reports" -ForegroundColor White
Write-Host "Ahora está disponible como widget reutilizable en:" -ForegroundColor White
Write-Host "  - Dashboard: http://localhost/dashboard" -ForegroundColor Cyan
Write-Host "  - Entrenamiento: http://localhost/training" -ForegroundColor Cyan
Write-Host ""
Write-Host "Para agregarlo:" -ForegroundColor Yellow
Write-Host "  1. Haz clic en 'Personalizar' o 'Personalizar widgets'" -ForegroundColor White
Write-Host "  2. Busca 'Curva de potencia' en la sección 'Forma'" -ForegroundColor White
Write-Host "  3. Haz clic en 'Añadir'" -ForegroundColor White
Write-Host ""

# Verificar estado de los contenedores
Write-Host "Estado de los contenedores:" -ForegroundColor Yellow
docker ps --filter "name=cycling-platform-frontend" --filter "name=nginx" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
Write-Host ""

pause
