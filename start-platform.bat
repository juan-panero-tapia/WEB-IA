@echo off
REM NTT Health & Sport - Windows startup launcher
title NTT Health & Sport - Starting...
echo [1/3] Starting WSL...
wsl -d podman-machine-default -u root -e bash -c "echo ok" >nul 2>&1
if %errorlevel% neq 0 (
  echo ERROR: Cannot start WSL podman-machine-default
  pause
  exit /b 1
)
echo [2/3] Waiting for WSL networking...
timeout /t 8 /nobreak >nul
echo [3/3] Starting platform containers...
wsl -d podman-machine-default -u root -e bash -c "bash /mnt/c/Users/Nikelaos/Documents/web-ia/start-platform.sh"
echo.
echo Startup complete - http://localhost:8080
