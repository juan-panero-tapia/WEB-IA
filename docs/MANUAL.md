# Juan Cycling Platform — Manual de Usuario

**Versión:** 1.0  
**Stack:** FastAPI · React · PostgreSQL · Celery · MinIO · Podman  

---

## Índice

1. [Instalacion con Podman](#1-instalacion-con-podman)
2. [Primer acceso y usuarios](#2-primer-acceso-y-usuarios)
3. [Dashboard](#3-dashboard)
4. [Entrenamientos](#4-entrenamientos)
5. [Fitness / Forma (CTL · ATL · TSB)](#5-fitness--forma-ctl--atl--tsb)
6. [Peso y Composición Corporal](#6-peso-y-composición-corporal)
7. [Sueño](#7-sueño)
8. [Wellness](#8-wellness)
9. [Tests de Estrés](#9-tests-de-estrés)
10. [Informes](#10-informes)
11. [Academia](#11-academia)
12. [Perfil y Contraseña](#12-perfil-y-contraseña)
13. [Integraciones (Garmin + Intervals.icu)](#13-integraciones-garmin--intervalsicu)
14. [Gestión de Atletas (Admin)](#14-gestión-de-atletas-admin)
15. [Administración del sistema](#15-administración-del-sistema)

---

## 1. Instalacion con Podman

### Requisitos

| Herramienta | Versión mínima |
|-------------|----------------|
| Podman | 4.0+ |
| Podman Compose | 1.0+ |

> En Windows, inicia antes la maquina de Podman: `podman machine init` y `podman machine start`.  
> En Linux, instala `podman` y `podman-compose`.

### Pasos

```bash
# 1. Descomprimir el paquete
unzip juan-cycling-platform.zip
cd juan-cycling-platform

# 2. Ejecutar el script de instalación automática
chmod +x setup.sh
./setup.sh
```

El script hace automáticamente:
- Crea el fichero `.env` con configuración por defecto y contraseña JWT aleatoria
- Construye las imagenes de la aplicacion (frontend, backend)
- Arranca todos los servicios
- En el primer arranque: crea el schema de BD y los usuarios iniciales

**La aplicación queda disponible en: `http://localhost`**

### Instalación manual (paso a paso)

```bash
# 1. Crear configuración
cp .env.example .env
# Editar .env con tus contraseñas y claves API

# 2. Construir imágenes
podman-compose build

# 3. Arrancar
podman-compose up -d

# 4. Verificar estado
podman-compose ps
```

### Variables de entorno importantes (`.env`)

| Variable | Descripción | Obligatoria |
|----------|-------------|-------------|
| `POSTGRES_PASSWORD` | Contraseña de PostgreSQL | Sí |
| `MINIO_ROOT_PASSWORD` | Contraseña de MinIO (almacenamiento) | Sí |
| `SECRET_KEY` | Clave JWT (64 chars aleatorios) | Sí |
| `ANTHROPIC_API_KEY` | API key de Claude AI (informes IA) | No |
| `TELEGRAM_BOT_TOKEN` | Token del bot de Telegram | No |

---

## 2. Primer Acceso y Usuarios

### Usuarios predefinidos

| Rol | Email | Contraseña |
|-----|-------|------------|
| Administrador | `admin@admin.com` | `adminadmin` |
| Atleta | `juanpanero@gmail.com` | `changeme123` |

> **Cambia las contraseñas inmediatamente** tras el primer acceso (Perfil → Cambiar contraseña).

### Inicio de sesión

1. Abre `http://localhost` en el navegador
2. Introduce email y contraseña
3. Haz clic en **Iniciar sesión**

El sistema usa tokens JWT con refresco automático — la sesión se mantiene activa sin necesidad de re-login frecuente.

---

## 3. Dashboard

La página de inicio muestra un resumen personalizable del estado del atleta.

### Widgets disponibles

| Widget | Descripción |
|--------|-------------|
| **Forma (CTL/ATL/TSB)** | Gráfica de carga de entrenamiento |
| **Sueño** | Últimas noches con puntuación y fases |
| **Peso** | Evolución de peso y composición corporal |
| **Actividades recientes** | Últimos entrenamientos sincronizados |

### Navegación rápida

- Sidebar izquierdo: acceso directo a todos los módulos
- Click en cualquier widget lleva a la página detallada del módulo

---

## 4. Entrenamientos

**Ruta:** `/training`

Lista completa de actividades ciclistas sincronizadas desde Garmin Connect e Intervals.icu.

### Vista de lista

- Fecha, nombre, tipo de actividad
- Tiempo en movimiento, distancia, potencia media/normalizada
- TSS (Training Stress Score), kJ, FC media
- Indicador de fuente: `GAR` (Garmin), `ICU` (Intervals.icu), `ICU+GAR` (ambas)

### Detalle de actividad

Haz clic en cualquier fila para ver:
- Métricas completas de la sesión
- Distribución por zonas de potencia y FC
- Datos de eficiencia (IF, EF)
- Stream de potencia/FC si está disponible

### Fuentes de datos

La plataforma fusiona automáticamente los datos de Garmin e Intervals.icu para la misma actividad, evitando duplicados. La prioridad es Intervals.icu para métricas de entrenamiento, Garmin para datos fisiológicos.

---

## 5. Fitness / Forma (CTL · ATL · TSB)

**Ruta:** `/fitness`

Modelo de Performance Management Chart (PMC) basado en los datos de Intervals.icu.

### Métricas

| Métrica | Nombre completo | Descripción |
|---------|----------------|-------------|
| **CTL** | Chronic Training Load | Forma crónica — carga de las últimas 6 semanas (42 días). Representa el nivel de entrenamiento sostenido. |
| **ATL** | Acute Training Load | Fatiga aguda — carga de los últimos 7 días. Sube rápido tras entrenar duro. |
| **TSB** | Training Stress Balance | Forma = CTL − ATL. Positivo = fresco, negativo = fatigado. |

### Interpretación del TSB

| TSB | Estado |
|-----|--------|
| > +10 | Descansado, pico de forma potencial |
| -10 a +10 | Equilibrio, entrenamiento normal |
| -10 a -30 | Fatigado, carga alta |
| < -30 | Sobreentrenamiento, riesgo de lesión |

### Gráfica

- Eje izquierdo: CTL y ATL (unidades TSS/día)
- Eje derecho: TSB
- Selector de periodo: 30, 60, 90, 180 días o todo el historial

---

## 6. Peso y Composición Corporal

**Ruta:** `/weight`

Seguimiento completo de peso y composición corporal sincronizado desde **Garmin Connect**.

### Métricas disponibles

| Métrica | Unidad | Fuente |
|---------|--------|--------|
| Peso | kg | Garmin |
| Grasa corporal | % | Garmin |
| Masa muscular | kg | Garmin |
| Agua corporal | % | Garmin |
| Masa ósea | kg | Garmin |
| BMI | — | Garmin |

> **Nota:** La grasa visceral no aparece — requiere báscula Garmin Index S2 o superior.

### Presets de visualización

- **Composición:** Peso + Grasa + Músculo
- **Hidratación:** Peso + Agua
- **Completo:** Todas las métricas

### Gráfica interactiva

- Multi-línea con doble eje Y (kg a la izquierda, % a la derecha)
- **Fines de semana destacados en naranja** en el eje X
- Toggles individuales para mostrar/ocultar cada métrica
- Selector de periodo: 30d / 60d / 90d / 180d / Todo

### Registro manual de peso

En la parte inferior de la página puedes añadir una entrada manualmente si no tienes la báscula Garmin conectada:
1. Introduce el peso en kg
2. Opcionalmente: grasa %, músculo kg, agua %, hueso kg, BMI
3. Haz clic en **Guardar**

### Sincronización automática

El peso se sincroniza automáticamente con Garmin Connect según la programación de Celery Beat (cada hora por defecto). Para forzar una sync inmediata: **Perfil → Sincronizar**.

---

## 7. Sueño

**Ruta:** `/sleep`

Análisis del descanso nocturno sincronizado desde Garmin Connect.

### Vista de lista

- Cada noche con fecha, horas totales de sueño y puntuación Garmin
- Desglose por fases: Profundo / REM / Ligero / Despierto
- SpO2 medio, FC media nocturna, respiración

### Detalle de noche

Haz clic en cualquier fila para ver el detalle completo:
- Gráfica de fases de sueño por horas
- Evolución de SpO2 y FC durante la noche
- Comparación con la media de las últimas 4 semanas

### Indicadores de calidad

| Puntuación | Estado |
|------------|--------|
| 80-100 | Excelente |
| 60-79 | Bueno |
| 40-59 | Regular |
| < 40 | Malo |

---

## 8. Wellness

**Ruta:** `/wellness`

Métricas de bienestar diario: HRV, FC en reposo y datos adicionales de Intervals.icu.

- Gráfica de HRV (Heart Rate Variability) — indicador de recuperación
- FC en reposo diaria
- Tendencias semanales

---

## 9. Tests de Estrés

**Ruta:** `/stress-tests`

Gestión de tests de esfuerzo y pruebas de laboratorio.

### Subir un test

1. Ir a **Tests de Estrés → Subir test**
2. Seleccionar el fichero (formato compatible: CSV, JSON)
3. Rellenar los metadatos (fecha, tipo de test, notas)
4. Confirmar la subida

### Ver resultados

- Lista de todos los tests con fecha y tipo
- Haz clic en un test para ver el detalle completo con gráficas

---

## 10. Informes

**Ruta:** `/reports`

Generación de informes de rendimiento en PDF.

### Tipos de informe disponibles

- **Resumen semanal:** actividades, TSS acumulado, sueño, wellness
- **Informe mensual:** tendencias, CTL/ATL, comparativa períodos
- **Informe personalizado:** rango de fechas libre

### Generar un informe

1. Selecciona el tipo de informe y el período
2. Haz clic en **Generar**
3. El informe se genera en segundo plano (Celery)
4. Cuando esté listo, aparece el botón **Descargar PDF**

> Los informes con análisis IA requieren `ANTHROPIC_API_KEY` configurado en `.env`.

---

## 11. Academia

**Ruta:** `/academy`

Base de conocimiento y artículos de formación ciclista.

### Leer artículos

- Navega por la lista de artículos disponibles
- Haz clic en un artículo para leerlo en formato completo

### Gestión de contenido (solo Admin)

1. Ve a **Academia → Administrar** (`/academy/admin`)
2. Crea, edita o elimina artículos
3. Los artículos soportan formato Markdown

---

## 12. Perfil y Contraseña

**Ruta:** `/profile`

### Editar perfil

- Nombre, apellidos, fecha de nacimiento, teléfono
- Bio / notas personales

### Cambiar contraseña

1. Introduce la contraseña actual
2. Escribe la nueva contraseña (mínimo 8 caracteres)
3. Confirma la nueva contraseña
4. Haz clic en **Cambiar contraseña**

### Sincronizar datos

El botón **Sincronizar** en la página de perfil lanza una sync manual inmediata de todos los servicios integrados (Garmin + Intervals.icu).

---

## 13. Integraciones (Garmin + Intervals.icu)

**Ruta:** `/profile` → sección Integraciones (o vía Admin: `/athletes/:id/integrations`)

### Configurar Garmin Connect

1. En la sección **Garmin Connect**, haz clic en **Configurar**
2. Introduce tu email y contraseña de Garmin Connect
3. Las credenciales se guardan **cifradas** en la base de datos
4. Haz clic en **Verificar** para comprobar la conexión
5. Una vez verificado, la sync se realizará automáticamente cada hora

**Datos que se sincronizan desde Garmin:**
- Peso y composición corporal (90 días de historial en la primera sync)
- Sueño nocturno
- Actividades ciclistas

### Configurar Intervals.icu

1. En la sección **Intervals.icu**, haz clic en **Configurar**
2. Introduce tu **Athlete ID** y **API Key** de Intervals.icu
   - API Key: en Intervals.icu → Perfil → Ajustes → API
3. Haz clic en **Verificar**

**Datos que se sincronizan desde Intervals.icu:**
- Actividades con métricas de potencia (TSS, IF, NP, etc.)
- CTL / ATL / TSB diarios
- HRV y FC en reposo

### Frecuencia de sync

| Servicio | Frecuencia automática |
|----------|-----------------------|
| Garmin | Cada hora |
| Intervals.icu | Cada hora |
| Manual (botón Sincronizar) | Bajo demanda |

---

## 14. Gestión de Atletas (Admin)

Solo disponible para usuarios con rol **Admin**.

### Lista de atletas

**Ruta:** `/athletes`

- Ver todos los atletas registrados
- Buscar por nombre o email
- Acceder al perfil completo de cada atleta

### Crear atleta

**Ruta:** `/athletes/new`

1. Rellena email, nombre, apellidos
2. Establece una contraseña temporal
3. Haz clic en **Crear atleta**
4. El atleta podrá cambiar su contraseña en el primer acceso

### Vista de atleta (Admin)

**Ruta:** `/athletes/:id/overview`

El admin puede ver todos los datos de cualquier atleta:
- Dashboard de rendimiento
- Entrenamientos (`/athletes/:id/training`)
- Integraciones configuradas (`/athletes/:id/integrations`)
- Sueño y wellness

---

## 15. Administración del Sistema

### Comandos útiles de Podman

```bash
# Ver estado de todos los servicios
podman-compose ps

# Ver logs en tiempo real
podman-compose logs -f

# Ver logs de un servicio específico
podman-compose logs -f backend
podman-compose logs -f celery-worker

# Reiniciar un servicio
podman-compose restart backend

# Parar todo (datos conservados)
podman-compose down

# Parar y borrar todos los datos (¡irreversible!)
podman-compose down -v
```

### Acceso a la base de datos

```bash
# Abrir consola psql
podman-compose exec postgres psql -U cycling cycling_platform

# Ejemplos de consultas útiles
# Ver todos los usuarios:
SELECT id, email, role, is_active FROM users;

# Forzar re-sync completo de Garmin (borra timestamp):
UPDATE user_sync_configs SET last_garmin_sync_at = NULL WHERE user_id = 1;

# Ver últimas actividades:
SELECT date, name, training_load FROM activity_records WHERE user_id = 1 ORDER BY date DESC LIMIT 10;
```

### Ejecutar seed de usuarios manualmente

```bash
podman-compose exec backend python seed.py
```

### Aplicar migraciones de BD manualmente

```bash
podman-compose exec backend alembic upgrade head
```

### Actualizar la plataforma

```bash
# 1. Sustituir los ficheros del proyecto
# 2. Reconstruir imágenes
podman-compose build

# 3. Reiniciar (las migraciones se aplican automáticamente)
podman-compose up -d
```

### Backup de la base de datos

```bash
# Crear backup
podman-compose exec postgres pg_dump -U cycling cycling_platform > backup_$(date +%Y%m%d).sql

# Restaurar backup
cat backup_20260601.sql | podman-compose exec -T postgres psql -U cycling cycling_platform
```

### Backup de ficheros (MinIO)

Los ficheros subidos (informes PDF, tests de estrés) se guardan en el volumen `minio_data`. Para exportarlos:

```bash
podman run --rm -v juan-cycling-platform_minio_data:/data -v $(pwd):/backup alpine \
  tar czf /backup/minio_backup_$(date +%Y%m%d).tar.gz /data
```

---

## Solución de problemas frecuentes

### La app no carga en `http://localhost`

```bash
# Verificar que nginx está corriendo
podman-compose ps nginx

# Ver logs de nginx
podman-compose logs nginx
```

### Error de login: "Invalid credentials"

- Verifica que estás usando las credenciales correctas
- Si acabas de instalar, ejecuta el seed: `podman-compose exec backend python seed.py`
- Comprueba que el usuario está activo: `SELECT email, is_active FROM users;`

### Los datos de Garmin no aparecen

1. Verifica que las credenciales de Garmin están configuradas en Perfil → Integraciones
2. Haz clic en **Verificar** para comprobar la conexión
3. Haz clic en **Sincronizar** para forzar una sync inmediata
4. Revisa los logs del worker: `podman-compose logs -f celery-worker`

### El frontend muestra datos desactualizados

Los datos se cachean con React Query. Para forzar la recarga:
- Refresca la página con `Ctrl+Shift+R` (fuerza recarga sin caché)

### Los informes PDF no se generan

- Verifica que `ANTHROPIC_API_KEY` está configurado en `.env` (si el informe usa IA)
- Revisa los logs: `podman-compose logs -f celery-worker`

---

## Arquitectura de la plataforma

```
┌─────────────────────────────────────────────────────┐
│                    Navegador                         │
└──────────────────────┬──────────────────────────────┘
                       │ HTTP :80
┌──────────────────────▼──────────────────────────────┐
│                    nginx                             │
│         (reverse proxy + SPA routing)                │
└──────┬───────────────────────────────┬──────────────┘
       │ /api/*                        │ /*
┌──────▼──────────┐          ┌─────────▼─────────────┐
│    FastAPI      │          │   React SPA (nginx)    │
│    backend      │          │   frontend             │
└──────┬──────────┘          └────────────────────────┘
       │
┌──────┼──────────────────────────────────────┐
│      │                                       │
│  ┌───▼────┐  ┌───────┐  ┌───────┐          │
│  │ Postgres│  │ Redis │  │ MinIO │          │
│  └─────────┘  └───┬───┘  └───────┘          │
│                   │                          │
│  ┌────────────────▼──────────────────────┐  │
│  │  Celery Worker + Celery Beat          │  │
│  │  (sync Garmin, Intervals.icu, reports)│  │
│  └───────────────────────────────────────┘  │
└─────────────────────────────────────────────┘
```

---

*Juan Cycling Platform — Plataforma de seguimiento y análisis de rendimiento ciclista*
