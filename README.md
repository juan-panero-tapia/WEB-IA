# Cycling Platform - Despliegue con Podman

Este bundle contiene todo lo necesario para desplegar la plataforma de ciclismo con Podman.

## Contenido del Bundle

- **backend/**: AplicaciÃ³n FastAPI + Celery
- **frontend/**: AplicaciÃ³n React + Vite
- **nginx/**: ConfiguraciÃ³n del proxy reverso
- **docs/**: DocumentaciÃ³n completa del proyecto
- **scripts/**: Scripts de utilidad (Python/PowerShell)
- **docker-compose.yml**: OrquestaciÃ³n de servicios con Podman Compose

## Requisitos

- Podman 4.0+
- Podman Compose
- 4GB RAM mÃ­nimo
- 10GB espacio en disco

## InstalaciÃ³n RÃ¡pida

### 1. Configurar variables de entorno

```bash
# Copiar y editar el archivo de configuraciÃ³n
cp .env.example .env
nano .env
```

Variables importantes:
- `POSTGRES_PASSWORD`: ContraseÃ±a de PostgreSQL
- `MINIO_ROOT_PASSWORD`: ContraseÃ±a de MinIO
- `JWT_SECRET_KEY`: Secreto para JWT (generado automÃ¡ticamente)

### 2. Construir y levantar servicios

```bash
# Con Podman Compose
podman-compose up -d --build
```

### 3. Verificar estado

```bash
podman-compose ps
podman-compose logs -f backend
```

### 4. Acceder a la aplicaciÃ³n

- **Frontend**: http://localhost
- **API Docs**: http://localhost/docs
- **MinIO Console**: http://localhost:9001

## GestiÃ³n de Datos

### Backup

```bash
bash backup.sh
```

### Restore

```bash
bash restore.sh <backup-file.tar.gz>
```

## Estructura de VolÃºmenes

- `postgres_data`: Base de datos PostgreSQL
- `minio_data`: Almacenamiento de objetos (archivos FIT, PDFs, etc.)

## Scripts Ãštiles

- `scripts/analyze_wko4_structured.py`: AnÃ¡lisis de datos WKO4
- `scripts/generar_pdfs.py`: GeneraciÃ³n de informes PDF
- `scripts/download_all_streams.py`: Descarga de streams de Garmin

## DocumentaciÃ³n

Ver carpeta `docs/` para:
- `guia-definitiva.md`: GuÃ­a completa de uso
- `despligue.txt`: Detalles de despliegue
- `base-conocimiento.md`: Base de conocimiento tÃ©cnico
- `glosario-de-comandos.md`: Comandos Ãºtiles

## Troubleshooting

### Los contenedores no inician

```bash
podman-compose down
podman volume prune
podman-compose up -d --build
```

### Error de conexiÃ³n a PostgreSQL

Verificar que el servicio estÃ© saludable:
```bash
podman exec -it postgres pg_isready -U cycling_user
```

### Error de permisos en volÃºmenes

```bash
podman unshare chown -R 999:999 postgres_data
podman unshare chown -R 1000:1000 minio_data
```

## Soporte

Consulta la documentaciÃ³n en `docs/` o revisa los logs:
```bash
podman-compose logs -f [servicio]
```

---

**Generado**: 20260722_153356
