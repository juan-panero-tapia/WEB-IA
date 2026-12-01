# Glosario de Comandos - Despliegue Rapido con Podman

Este glosario proporciona un catalogo interactivo de llamadas de PowerShell para `script-maestro.ps1`.
Todo el flujo documentado se centra en **Podman** como runtime de despliegue, importacion y exportacion.

## Efectos rapidos de compilacion

| Comando | Compila codigo | Detiene app/web | Detiene Postgres/Redis | Reemplaza contenedores |
|---|---:|---:|---:|---:|
| `up -Source code` | Si | Si, solo app | No | Si |
| `restart -Source code` | Si | Si, total | Si | Si |
| `build -Source code` | Si | No | No | No |

## 1. Despliegue e inicio

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source bundle
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code -Dev
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code -Dev -NoCache
```

## 2. Compilacion de imagenes

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action build -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action build -Source code -Dev
.\scripts\script-maestro.ps1 -Engine podman -Action build -Source code -NoCache
```

## 3. Parada y reinicio

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action down
.\scripts\script-maestro.ps1 -Engine podman -Action down -Dev
.\scripts\script-maestro.ps1 -Engine podman -Action down -RemoveVolumes
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Source bundle
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Dev -RemoveVolumes
```

## 4. Estado y seeding

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action status
.\scripts\script-maestro.ps1 -Engine podman -Action seed
.\scripts\script-maestro.ps1 -Engine podman -Action seed -Dev
```

## 5. Bundle e imagenes

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action load-images
.\scripts\script-maestro.ps1 -Engine podman -Action export-images
.\scripts\script-maestro.ps1 -Engine podman -Action export-images -NoCache
.\scripts\package-deploy-bundle.ps1 -CleanTransientFiles
```

## 6. Limpieza

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action purge-images
.\scripts\script-maestro.ps1 -Engine podman -Action purge-volumes
.\scripts\script-maestro.ps1 -Engine podman -Action purge-all
```
