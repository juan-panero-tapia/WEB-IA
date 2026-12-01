# Comandos Ãštiles para Podman

## GestiÃ³n de Servicios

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

# Limpiar imÃ¡genes no utilizadas
podman image prune -a

# Limpiar volÃºmenes no utilizados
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
