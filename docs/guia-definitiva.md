# Guia de Despliegue Definitiva - Plataforma de Rendimiento de Ciclismo

Esta guia resume el flujo canonico de despliegue con Podman para esta plataforma.
El punto de entrada general de documentacion sigue siendo `docs/INDEX.md`.

## 1. Filosofia operativa

El runtime documentado es **Podman**. El flujo recomendado usa `scripts/script-maestro.ps1` para unificar despliegue, compilacion, carga de imagenes, exportacion de bundle, migraciones y siembra de datos.

Parametros habituales:
- `-Engine podman`
- `-Action up|down|restart|status|load-images|export-images|seed|purge-images|purge-volumes|purge-all|build`
- `-Source bundle|code`
- `-Dev`
- `-NoCache`
- `-RemoveVolumes`

## 2. Requisitos previos

```powershell
podman machine init
podman machine start
podman info
```

Necesitas Podman y, cuando trabajes con los ficheros de compose del proyecto, Podman Compose.

## 3. Despliegue con Podman

### Produccion desde imagenes ya cargadas

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source bundle
```

### Produccion reconstruyendo desde codigo

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
```

### Desarrollo con hot-reload

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code -Dev
```

### Reconstruccion limpia sin cache

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code -Dev -NoCache
```

En Windows rootless, el acceso de produccion suele quedar en `http://localhost:8080`.
En desarrollo se exponen normalmente Vite `3000`, backend `8000`, PostgreSQL `5432`, Redis `6379` y MinIO `9000/9001`.

## 4. Compilacion, exportacion e importacion

### Compilar sin tocar contenedores

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action build -Source code
```

### Exportar bundle completo

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action export-images
```

Este flujo deja `deploy-bundle/` preparado con `docs/`, `scripts/` y `project/`, incluyendo los ficheros de compose reales del proyecto.

### Cargar imagenes exportadas

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action load-images
```

## 5. Migraciones y seeding

### Produccion interactiva

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action seed
```

### Desarrollo automatizado

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action seed -Dev
```

El sembrado aplica migraciones con Alembic durante el flujo de inicializacion.

## 6. Parada, reinicio y limpieza

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action down
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Source code
.\scripts\script-maestro.ps1 -Engine podman -Action purge-images
.\scripts\script-maestro.ps1 -Engine podman -Action purge-volumes
.\scripts\script-maestro.ps1 -Engine podman -Action purge-all
```

## 7. Comparativa rapida de acciones con `-Source code`

| Comando | Compila codigo | Detiene app/web | Detiene Postgres/Redis | Reemplaza contenedores |
|---|---:|---:|---:|---:|
| `up -Source code` | Si | Si, solo app | No | Si |
| `restart -Source code` | Si | Si, total | Si | Si |
| `build -Source code` | Si | No | No | No |

## 8. Verificacion manual

```powershell
podman machine start
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code -Dev
```

Verifica despues:
- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000/api/docs`

Para una maquina destino con bundle ya cargado:

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source bundle
.\scripts\script-maestro.ps1 -Engine podman -Action seed
```
