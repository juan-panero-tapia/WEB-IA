# Estructura del Proyecto y Guia de Despliegue

> Todas las rutas son relativas a `web_ia/`, la raiz del proyecto.
> El proyecto se crea y valida en Windows con Podman y se despliega con el mismo runtime en el equipo destino.

## Entornos de trabajo

| Entorno | Sistema | Proposito |
|---|---|---|
| PC local | Windows + Podman | Desarrollo, edicion y validacion |
| Servidor | Windows + Podman | Produccion y operacion |

El flujo habitual es: editar en local -> validar -> copiar proyecto -> desplegar.

## Que transferir y que no

No transferir:
- `project/.env`
- volumenes de datos
- credenciales cifradas fuera del flujo normal de backup y restore

Si transferir:
- codigo fuente
- imagenes exportadas con Podman
- configuracion de nginx
- bundles y backups controlados

## Estructura de directorios

```text
web_ia/
- project/
  - composicion principal de servicios
  - composicion de desarrollo
  - backend/
  - frontend/
  - nginx/
- backend/
- frontend/
- scripts/
- docs/
```

Las configuraciones principal y de desarrollo se conservan dentro de `project/` y se usan con Podman Compose.

## Contenedores y compose

La composicion principal vive dentro de `project/`.

Comando de despliegue en el equipo destino:

```powershell
Set-Location project
podman-compose up -d
```

## Flujo de trabajo rapido

1. Editar en `backend/`, `frontend/` o `docs/`.
2. Sincronizar los cambios necesarios a `project/` antes de compilar.
3. Reconstruir con Podman cuando cambie codigo empaquetado.
4. Verificar con `podman ps`, `podman logs` e `Invoke-WebRequest`.

## Ejemplos utiles

```powershell
podman build -t juan-cycling-platform-frontend:latest project\frontend
podman build -t juan-cycling-platform-backend:latest --target prod project\backend
podman restart cycling-platform-frontend
podman restart cycling-platform-backend
Set-Location project
podman-compose up -d
```
