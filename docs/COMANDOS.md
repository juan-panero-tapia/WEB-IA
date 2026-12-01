# Comandos utiles para Podman

La forma recomendada de operar el stack es `scripts/script-maestro.ps1`.
Si necesitas el mapa completo de documentacion, empieza en `docs/INDEX.md`.

## Ciclo de vida del stack

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up
.\scripts\script-maestro.ps1 -Engine podman -Action up -Dev
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action build -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action down
.\scripts\script-maestro.ps1 -Engine podman -Action down -RemoveVolumes
.\scripts\script-maestro.ps1 -Engine podman -Action status
```

## Imagenes y bundles

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action load-images
.\scripts\script-maestro.ps1 -Engine podman -Action export-images
.\scripts\package-deploy-bundle-lite.ps1
```

## Logs e inspeccion

```powershell
podman ps --filter "name=cycling-platform"
podman logs -f cycling-platform-backend
podman logs -f cycling-platform-celery-worker
podman logs -f cycling-platform-nginx
podman exec -it cycling-platform-backend sh
```

En desarrollo los nombres llevan el prefijo `cycling-platform-dev-`:

```powershell
podman logs -f cycling-platform-dev-backend
podman exec -it cycling-platform-dev-backend sh
```

## PostgreSQL

Ajusta `cycling` y `cycling_platform` si `project/.env` usa otros valores.

```powershell
podman exec -it cycling-platform-postgres psql -U cycling -d cycling_platform
podman exec -it cycling-platform-postgres pg_isready -U cycling -d cycling_platform
podman exec cycling-platform-postgres pg_dump -U cycling -d cycling_platform -F c -f /tmp/database.dump
podman cp cycling-platform-postgres:/tmp/database.dump .\database.dump
podman exec cycling-platform-postgres rm -f /tmp/database.dump
Get-Content .\backup.sql | podman exec -i cycling-platform-postgres psql -U cycling -d cycling_platform
```

En desarrollo usa `cycling-platform-dev-postgres`.

## MinIO y limpieza

```powershell
podman logs -f cycling-platform-minio
podman exec -it cycling-platform-minio sh
podman image prune -a
podman volume prune
podman network ls
podman volume ls
```
