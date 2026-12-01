# Cycling Platform - Bundle para Podman

## Información del Bundle

**Archivo:** `cycling-platform-podman-20260722_153356.zip`  
**Tamaño:** 2.09 MB  
**Fecha de generación:** 22/07/2026 15:33

## Contenido

### Aplicación
- **Backend:** FastAPI + Celery (141 archivos)
- **Frontend:** React + Vite (112 archivos)
- **Nginx:** Proxy reverso (2 archivos)
- **Base de datos:** PostgreSQL 16
- **Cache:** Redis 7
- **Storage:** MinIO

### Documentacion destacada
- `INDEX.md` - Punto de entrada del arbol canonico de docs
- `base-conocimiento.md` - Base de conocimiento tecnico
- `despliegue.txt` - Instrucciones de despliegue
- `glosario-de-comandos.md` - Comandos utiles
- `guia-definitiva.md` - Guia completa de uso
- `guia-migracion-bundle-ligero.md` - Guía de migración
- `informe-estado-forma.md` - Informes de estado de forma
- `plan-6-semanas.md` - Planificación de entrenamientos
- `protocolo-test-ftp.md` - Protocolo de test FTP
- Y más...

### Scripts (27 archivos)
- Scripts Python para análisis de datos
- Scripts PowerShell para gestión y backup
- Utilidades de importación/exportación
- Generadores de PDFs e informes

## Configuración de Red

### Puertos Expuestos
- **Puerto 80** → Aplicación web (Frontend + API)
- **Puerto 9001** → MinIO Console (gestión de archivos)

### Endpoints
- Frontend: `http://localhost/`
- API Docs: `http://localhost/api/docs`
- MinIO Console: `http://localhost:9001`

Si despliegas y restauras el backup operativo incluido en este proyecto, el acceso actual es:
- Admin: `roval@xfragil.org` / `Juanpa00`

## Despliegue Rápido

### Requisitos
- Podman 4.0+
- Podman Compose
- 4GB RAM mínimo
- 10GB espacio en disco

### Pasos

1. **Extraer:**
   ```bash
   unzip cycling-platform-podman-20260722_153356.zip
   cd cycling-platform-podman-20260722_153356
   ```

2. **Configurar:**
   ```bash
   cp .env.example .env
   nano .env
   ```
   
   Variables críticas:
   - `POSTGRES_PASSWORD` - Contraseña de PostgreSQL
   - `MINIO_ROOT_PASSWORD` - Contraseña de MinIO  
   - `JWT_SECRET_KEY` - Secreto para autenticación

3. **Desplegar:**
   ```bash
   podman-compose up -d --build
   ```

4. **Verificar:**
   ```bash
   podman-compose ps
   podman-compose logs -f backend
   ```

## Gestión de Datos

### Volúmenes Persistentes
- `postgres_data` - Base de datos
- `minio_data` - Archivos (FIT, PDFs, etc.)

### Backup
```bash
bash backup.sh
```

### Restore
```bash
bash restore.sh <nombre_backup>
```

## Servicios Incluidos

1. **postgres** - Base de datos principal
2. **redis** - Cache y broker de Celery
3. **minio** - Almacenamiento de objetos
4. **backend** - API FastAPI
5. **celery-worker** - Procesamiento asíncrono
6. **celery-beat** - Tareas programadas
7. **frontend** - SPA React
8. **nginx** - Proxy reverso

## Características

### Análisis de Entrenamiento
- Importación de archivos FIT/TCX
- Cálculo de métricas (TSS, IF, NP)
- Curvas de potencia
- Análisis de zonas

### Integración con Servicios
- Garmin Connect
- Intervals.icu
- Instagram (publicación automática)

### Informes y PDFs
- Informes de estado de forma
- Análisis de entrenamientos
- Comparativas de rendimiento
- Tests de estrés (FTP)

### Gestión de Sueño
- Tracking de fases de sueño
- Análisis de recuperación
- Tendencias y patrones

## Optimizaciones

El bundle está optimizado para:
- Tamaño reducido (sin node_modules, __pycache__, etc.)
- Build rapido con cache de imagenes
- Reinicio automático de servicios
- Health checks para todos los servicios

## Troubleshooting

### Error de permisos en puerto 80
```bash
# En Linux, puede requerir privilegios
sudo podman-compose up -d --build
```

### Servicios no saludables
```bash
podman-compose down
podman volume rm postgres_data minio_data
podman-compose up -d --build
```

### Ver logs
```bash
podman-compose logs -f [servicio]
```

## Regenerar Bundle

Para crear un nuevo bundle actualizado:
```powershell
.\export-podman-bundle.ps1
```

## Soporte

Consulta la documentacion completa en `docs/INDEX.md` dentro del bundle.

---

**Generado con:** `export-podman-bundle.ps1`  
**Compatible con:** Podman 4.0+, Podman Compose
