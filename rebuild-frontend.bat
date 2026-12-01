@echo off
REM Script para reconstruir el frontend con los cambios del widget PowerCurve
REM Ejecutar desde: C:\Users\JPANEROT\OneDrive - azureford\@juan\opencode\web_ia

echo ================================================
echo Reconstruyendo Frontend - Widget PowerCurve
echo ================================================
echo.

echo [1/5] Construyendo imagen frontend...
docker build -t cycling-platform-frontend:latest -f Dockerfile.frontend .
if %errorlevel% neq 0 (
    echo ERROR: Fallo al construir la imagen
    pause
    exit /b 1
)
echo.

echo [2/5] Deteniendo contenedor anterior...
docker stop cycling-platform-frontend
echo.

echo [3/5] Eliminando contenedor anterior...
docker rm cycling-platform-frontend
echo.

echo [4/5] Creando nuevo contenedor...
docker run -d --name cycling-platform-frontend --network cycling-platform-network -p 3001:3001 cycling-platform-frontend:latest
if %errorlevel% neq 0 (
    echo ERROR: Fallo al crear el contenedor
    pause
    exit /b 1
)
echo.

echo [5/5] Reiniciando nginx...
docker restart nginx
echo.

echo ================================================
echo Reconstruccion completada exitosamente!
echo ================================================
echo.
echo El widget PowerCurve ha sido eliminado de /reports
echo Ahora esta disponible como widget reutilizable en:
echo   - Dashboard: http://localhost/dashboard
echo   - Entrenamiento: http://localhost/training
echo.
echo Para agregarlo:
echo   1. Haz clic en "Personalizar" o "Personalizar widgets"
echo   2. Busca "Curva de potencia" en la seccion "Forma"
echo   3. Haz clic en "Anadir"
echo.
pause
