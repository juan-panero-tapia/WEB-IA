# Módulo: Integrations

Sprint 3. Gestión de credenciales, sincronización incremental de datos y consulta de actividades, wellness y sueño procedentes de Garmin Connect e Intervals.icu.

---

## Índice

1. [Visión general](#1-visión-general)
2. [Diseño de seguridad](#2-diseño-de-seguridad)
3. [Fuentes de datos](#3-fuentes-de-datos)
4. [Sincronización incremental](#4-sincronización-incremental)
5. [Streams de actividad (datos segundo a segundo)](#5-streams-de-actividad-datos-segundo-a-segundo)
6. [Proveniencia y deduplicación](#6-proveniencia-y-deduplicación)
7. [Rate limiting](#7-rate-limiting)
8. [Arquitectura del módulo](#8-arquitectura-del-módulo)
9. [Modelos de base de datos](#9-modelos-de-base-de-datos)
9. [Endpoints](#9-endpoints)
10. [Tareas Celery](#10-tareas-celery)
11. [Frontend](#11-frontend)
12. [Datos de ejemplo (seed)](#12-datos-de-ejemplo-seed)

---

## 1. Visión general

El módulo Integrations permite a atletas y admins conectar sus cuentas de **Garmin Connect** e **Intervals.icu** para sincronizar datos de entrenamiento de forma incremental y bajo demanda.

**Capacidades:**

- Cada atleta gestiona sus propias credenciales (o un admin las gestiona por él)
- Los admins pueden iniciar syncs para cualquier atleta o para todos a la vez
- Las cargas son **incrementales**: solo se descargan registros nuevos desde el último sync
- El sistema mantiene un historial completo: actividades, registros de wellness diarios y datos de sueño
- Las syncs se ejecutan de forma asíncrona via **Celery** — el cliente hace polling del estado del job

---

## 2. Diseño de seguridad

### Cifrado de credenciales

Las credenciales (email/password de Garmin, athlete_id/api_key de Intervals.icu) **nunca se almacenan en texto plano**. El flujo es:

```
credentials (dict)
  → json.dumps()
  → Fernet.encrypt()  (AES-128-CBC + HMAC-SHA256)
  → base64url string
  → stored in integration_credentials.encrypted_data
```

La clave Fernet se deriva de `SHA-256(settings.SECRET_KEY)` → base64url (32 bytes → 44 chars).

Esto garantiza:
- Las credenciales no son legibles si se accede directamente a la BD
- No hay endpoints que devuelvan credenciales en claro — la API es **write-only** para secretos
- Los tokens OAuth de Garmin se almacenan junto a las credenciales en el mismo campo cifrado y se refrescan automáticamente en cada sync

### API write-only

Los endpoints de credenciales solo devuelven `CredentialStatus`:
```json
{ "service": "garmin", "is_configured": true, "verification_status": "ok", ... }
```
Nunca `email`, `password`, `api_key` u otros campos sensibles.

---

## 3. Fuentes de datos

### Garmin Connect

- **Librería:** `garminconnect` (wrapper no oficial de la API de Garmin Connect)
- **Auth:** OAuth con `di_token` / `di_refresh_token` / `di_client_id`. El token se almacena cifrado en `encrypted_data` junto a email/password y se refresca en cada sync
- **Patrón de login:** se crea un directorio temporal con subdirectorio `tokens/`, se escriben los token files (`oauth1_token.json`, `oauth2_token.json`) si existen, se llama a `api.login(str(token_dir))`, se hace snapshot de todos los `.json` del directorio de vuelta a un dict y se persiste cifrado. La instancia `api` mantiene el estado en memoria para las llamadas posteriores
- **Datos descargados:**
  - **Actividades ciclistas** (`fetch_activities`): se descargan con `get_activities_by_date`, se filtran por tipo (`cycling`, `road_biking`, `gravel_cycling`, `mountain_biking`, `indoor_cycling`, `virtual_ride`, `bike`, `cycling_generic`). Se mapean los campos disponibles: `external_id`, `date`, `name`, `activity_type`, `moving_time_seconds`, `distance_meters`, `avg_power_watts`, `normalized_power_watts`, `avg_heart_rate`. Los campos de potencia avanzada (TSS, IF, EF, kJ) son `null` desde Garmin.
  - **Sueño diario** (`fetch_sleep`): se itera día a día entre `start` y `end`, omitiendo días sin datos

### Intervals.icu

- **Auth:** HTTP Basic Auth — usuario literal `"API_KEY"`, contraseña = api_key del atleta
- **Endpoints usados:**
  - `GET /api/v1/athlete/{id}/activities` — actividades paginadas por fecha
  - `GET /api/v1/athlete/{id}/wellness` — registros diarios de wellness (CTL/ATL/TSB/HRV)
  - `GET /api/v1/athlete/{id}` — perfil del atleta (FTP cycling)
  - `GET /api/v1/athlete/{id}/activities/{actId}/streams` — datos canal a canal segundo a segundo (watts, heartrate, cadence, altitude, distance, time…)
- **Filtro de tipo:** solo se procesan actividades con `type == "Ride"` (ciclismo)
- **FTP:** se consulta primero el FTP específico de ciclismo (`sports[Cycling].ftp`); si no existe, se usa el FTP general del perfil

### Cálculos en ingestión

Cuando se importa una actividad de Intervals.icu, se calculan en el momento de la inserción:

| Campo | Fórmula |
|---|---|
| `intensity_factor` | `normalized_power / ftp` (si ambos disponibles) |
| `efficiency_factor` | `normalized_power / avg_heart_rate` (si ambos disponibles) |

---

## 4. Sincronización incremental

### Lógica de ventana de tiempo

```python
# Para Intervals.icu:
if last_sync_at:
    start = last_sync_at.date() - timedelta(days=3)  # buffer de 3 días
else:
    start = config.intervals_sync_from or (today - timedelta(days=90))

# Para Garmin:
if last_sync_at:
    start = last_sync_at.date() - timedelta(days=3)
else:
    start = config.garmin_sync_from or (today - timedelta(days=30))

end = today
```

El **buffer de 3 días** evita perder datos que llegan tarde (ej. un entrenamiento sincronizado con retraso desde el dispositivo).

### UPSERT idempotente

Las inserciones usan `INSERT ... ON CONFLICT DO UPDATE` de PostgreSQL para que los syncs sean idempotentes:

- `activity_records`: antes del upsert estándar se comprueba si el `(source, external_id)` ya existe en el campo `source_external_ids` de alguna fila (registro fusionado). Si existe, se actualiza esa fila en lugar de crear una nueva. Si no existe, conflicto en `(user_id, source, external_id)` → actualiza todos los campos.
- `wellness_records`: conflicto en `(user_id, date, source)` → actualiza todos los campos
- `sleep_records`: conflicto en `(user_id, date, source)` → actualiza todos los campos

Esto permite re-sincronizar un rango sin duplicar registros, y garantiza que tras una fusión de actividades el re-sync actualice la fila fusionada en lugar de crear un duplicado.

### Actualización del timestamp

Al completar cada sync exitosamente:
- `user_sync_configs.last_intervals_sync_at = now()` (si se sincronizó Intervals.icu)
- `user_sync_configs.last_garmin_sync_at = now()` (si se sincronizó Garmin)

---

## 5. Streams de actividad (datos segundo a segundo)

### Modelo `activity_streams`

Cada fila almacena los canales de datos de una actividad individual (potencia, FC, cadencia, altitud, distancia, tiempo…) tal como los devuelve Intervals.icu. Se usa una única columna JSONB (`channels`) para que el esquema sea flexible ante distintos tipos de actividad y dispositivo.

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | int PK | |
| `activity_id` | int FK(activity_records) | CASCADE on delete · Unique — un stream por actividad |
| `external_id` | varchar(200) | ID en Intervals.icu (para depuración) |
| `channels` | jsonb | Mapa `{canal: [valor, ...]}`, p. ej. `{"time":[0,1,…], "watts":[150,155,…], "heartrate":[140,…]}` |
| `sample_count` | int | Número de muestras (máximo de las longitudes de los arrays) |
| `fetched_at` | timestamptz | Cuándo se descargó el stream |

Migración: `0011_add_activity_streams`.

### Cuándo se descargan

Durante cada `sync_intervals`, tras hacer upsert de las actividades, el código comprueba cuáles no tienen stream almacenado (vía `has_activity_stream`) y fetcha el stream para las actividades de los **últimos 60 días** (`_STREAM_LOOKBACK_DAYS`). El fallo en la descarga de un stream es no-fatal — se ignora silenciosamente para que un error de red no bloquee el sync completo.

```python
_STREAM_LOOKBACK_DAYS = 60  # solo actividades recientes reciben stream automático
```

### Endpoint HTTP

| Endpoint | Auth | Descripción |
|---|---|---|
| `GET /integrations/activities/{id}/stream` | cualquier rol | Devuelve `channels`, `sample_count` y `fetched_at` del stream, o `null` si no hay datos. Verifica que la actividad pertenezca al usuario antes de responder. |

Ver especificación completa en [`docs/api-reference.md` → GET /integrations/activities/{activity_id}/stream](../api-reference.md#get-integrationsactivitiesactivity_idstream).

### Funciones de repositorio relacionadas

| Función | Descripción |
|---|---|
| `has_activity_stream(db, activity_id)` | `True` si ya hay un stream para esa actividad |
| `upsert_activity_stream(db, activity_id, external_id, channels)` | Insert o replace del stream |
| `get_activity_stream(db, activity_id)` | Devuelve el `ActivityStream` o `None` |
| `list_activities_for_report(db, user_id, since)` | Lista todas las actividades desde una fecha, sin paginación — usada por los generadores de informes PDF |

### Ejemplo de `channels`

```json
{
  "time":       [0, 1, 2, 3, ...],
  "watts":      [0, 150, 155, 158, ...],
  "heartrate":  [0, 138, 140, 142, ...],
  "cadence":    [0, 88, 90, 91, ...],
  "altitude":   [320.0, 320.1, 320.5, ...],
  "distance":   [0, 6.2, 12.5, 18.9, ...]
}
```

Los canales disponibles dependen del dispositivo del atleta; un canal ausente simplemente no aparece en el dict.

---

## 6. Proveniencia y deduplicación

### Problema

Cuando un atleta tiene tanto Garmin como Intervals.icu conectados, el mismo entrenamiento aparece en ambas fuentes. Sin gestión explícita, cada sync crearía dos filas en `activity_records` para el mismo pedaleo.

### Campos de proveniencia

Cada `ActivityRecord` tiene dos columnas JSONB para rastrear el origen de sus datos:

| Columna | Tipo | Ejemplo |
|---|---|---|
| `sources` | JSONB array | `["intervals_icu", "garmin"]` |
| `source_external_ids` | JSONB map | `{"intervals_icu": "12345678", "garmin": "987654321"}` |

Tras una fusión, `sources` contiene los dos servicios y `source_external_ids` registra el ID externo de cada uno. Este mapa actúa como **memoria del sistema**: si se re-sincroniza Garmin después de una fusión, el `upsert_activity` detecta que ese `external_id` ya vive dentro de `source_external_ids` y actualiza la fila fusionada en lugar de crear un duplicado.

### Criterio de deduplicación

Se consideran el mismo entrenamiento dos actividades que cumplan:

- Mismo `user_id` y misma `date`
- Una es `source=intervals_icu` y la otra `source=garmin`
- Ambas tienen `jsonb_array_length(sources) = 1` (no fusionadas aún)
- Al menos una de estas condiciones es verdadera:
  - `|moving_time_seconds_A − moving_time_seconds_B| ≤ 60 s`
  - `|distance_meters_A − distance_meters_B| ≤ 200 m`

La búsqueda de candidatos usa un self-join SQL en PostgreSQL para ser eficiente con múltiples pares.

### Lógica de fusión

`intervals_icu` es siempre el **registro primario** (contiene campos ricos: NP, TSS, IF, EF, kJ que Garmin no ofrece). El proceso de fusión:

1. Enriquece el registro primario con campos `NULL` que el secundario (Garmin) sí tiene (ej. `avg_power_watts`, `avg_heart_rate`, `distance_meters`). Nunca sobreescribe un valor no-`NULL` del primario.
2. Actualiza `primary.sources = ["intervals_icu", "garmin"]`
3. Actualiza `primary.source_external_ids = {"intervals_icu": "...", "garmin": "..."}`
4. Elimina el registro secundario (Garmin).

### Cuándo se ejecuta

La deduplicación se ejecuta automáticamente al final de cada `sync_athlete_task`, después de que todos los servicios han terminado de sincronizar. Así se detectan pares que no existían antes del sync actual.

```
sync intervals_icu  →  sync garmin  →  run_dedup_for_user()  →  commit
```

### Transparencia hacia el usuario

- `GET /integrations/activities` devuelve el campo `sources: string[]` en cada actividad
- En el dashboard, el módulo de actividades muestra un badge de color por fila:
  - **ICU** (azul) — solo de Intervals.icu
  - **GAR** (naranja) — solo de Garmin
  - **ICU+GAR** (violeta) — actividad fusionada de ambas fuentes
- El filtro `?source=garmin` de la API utiliza `sources @> '["garmin"]'` (operador de contenido JSONB), por lo que las actividades fusionadas aparecen en el filtro de ambas fuentes.

---

## 7. Rate limiting

El rate limiting se aplica por atleta y se comprueba en la capa de servicio antes de despachar la tarea Celery:

| Parámetro | Default | Campo en BD |
|---|---|---|
| Cooldown entre syncs | 300 s | `user_sync_configs.cooldown_seconds` |
| Máximo syncs/hora | 5 | `user_sync_configs.max_syncs_per_hour` |

**Lógica:**
1. Se comprueba cuántos jobs se han creado en la última hora (`count_recent_jobs`)
2. Se comprueba cuándo fue el último job (`get_last_job_time`)
3. Si alguna condición falla → `HTTP 400`

**Bypass para admin:** Los endpoints admin (`POST /{user_id}/sync` y `POST /sync-all`) pasan `bypass_rate_limit=True` al service, saltándose ambas comprobaciones.

Los admins pueden ajustar los límites por atleta via `PATCH /{user_id}/sync-config`.

---

## 8. Arquitectura del módulo

```
backend/app/modules/integrations/
├── __init__.py
├── crypto.py       — encrypt/decrypt con Fernet
├── garmin.py       — login + fetch_activities + fetch_sleep (wrapper garminconnect)
├── intervals.py    — fetch_activities + fetch_wellness + fetch_ftp + fetch_activity_streams + verify
├── models.py       — 5 modelos SQLAlchemy: IntegrationCredential, SyncJob, ActivityRecord, ActivityStream, UserSyncConfig
├── repository.py   — todas las operaciones de BD (incluye dedup y streams)
├── router.py       — 25 endpoints FastAPI
├── schemas.py      — Pydantic I/O schemas
├── service.py      — lógica de negocio: sync, rate limit, credentials, stream fetch
└── tasks.py        — tarea Celery: sync_athlete_task
```

**Flujo de una sync (Intervals.icu):**

```
POST /integrations/sync
  → service.trigger_sync()
      → rate limit check
      → SyncJob created (status=pending)
      → celery: sync_athlete_task.delay(job_id, user_id, services)
  → return SyncJobOut(status=pending)

[celery worker]
  sync_athlete_task(job_id, user_id, services)
    → asyncio.run(asyncio.wait_for(_do_sync(...), timeout=2700s))
        → job.status = "running"  (no-op si ya está en estado terminal)
        → for service in services:
            → service.sync_intervals()
                → upsert activities + wellness
                → para actividades de los últimos 60 días sin stream:
                    → intervals.fetch_activity_streams(ext_id)
                    → repository.upsert_activity_stream(...)
              o service.sync_garmin()
                → upsert actividades ciclistas + sueño
        → repository.run_dedup_for_user()  — fusiona duplicados entre fuentes
        → job.status = "completed" / "failed"  (no-op si el job fue cancelado)
    → si TimeoutError: job.status = "failed" ("exceeded 45-minute timeout")

[cancelación por el usuario]
  POST /integrations/sync-jobs/{id}/cancel
    → job.status = "cancelled"  (solo si pending/running)
    → el worker, si sigue ejecutando, no podrá sobreescribir "cancelled"

[expiración automática]
  GET /integrations/sync-jobs
    → expire_stale_jobs(user_id, timeout_minutes=60)
        → jobs pending/running con >60 min → status = "failed"

[frontend polling]
  GET /integrations/sync-jobs  (refetchInterval: 2s while running)
```

---

## 9. Modelos de base de datos

### `integration_credentials`

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | |
| `service` | varchar(50) | `garmin` \| `intervals_icu` |
| `encrypted_data` | text | JSON cifrado con Fernet |
| `is_configured` | bool | `true` si hay credenciales almacenadas |
| `verification_status` | varchar(20) | `unchecked` \| `ok` \| `error` |
| `verification_message` | text | Mensaje de la última verificación |
| `last_verified_at` | timestamptz | |
| Unique | `(user_id, service)` | |

### `sync_jobs`

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | Atleta sincronizado |
| `triggered_by` | int FK(users) nullable | Quien inició el sync (puede ser admin) |
| `service` | varchar(50) nullable | Servicio sincronizado; `null` = todos |
| `status` | varchar(20) | `pending` \| `running` \| `completed` \| `failed` \| `cancelled` |
| `started_at` | timestamptz nullable | |
| `completed_at` | timestamptz nullable | |
| `records_synced` | int | Total de registros upsertados |
| `error_message` | text nullable | |
| `created_at` | timestamptz | |

### `activity_records`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK | |
| `source` | varchar(50) | Fuente de inserción primaria: `garmin` \| `intervals_icu` |
| `external_id` | varchar(200) | ID en el sistema de origen primario |
| `sources` | jsonb | Array de todas las fuentes contribuyentes: `["intervals_icu"]` → `["intervals_icu","garmin"]` tras fusión |
| `source_external_ids` | jsonb | Mapa `{servicio: external_id}` de cada fuente; actúa como memoria del dedup para evitar duplicados en re-sync |
| `date` | date | |
| `name` | varchar(500) nullable | |
| `activity_type` | varchar(100) nullable | `Ride`, `VirtualRide`, `cycling`, etc. |
| `moving_time_seconds` | int nullable | |
| `distance_meters` | numeric(12,2) nullable | |
| `avg_power_watts` | numeric(8,2) nullable | |
| `normalized_power_watts` | numeric(8,2) nullable | Solo desde Intervals.icu |
| `avg_heart_rate` | numeric(6,2) nullable | |
| `training_load` | numeric(10,4) nullable | TSS; solo desde Intervals.icu |
| `intensity_factor` | numeric(8,4) nullable | NP/FTP; solo desde Intervals.icu |
| `efficiency_factor` | numeric(8,4) nullable | NP/FC; solo desde Intervals.icu |
| `kilojoules` | numeric(10,2) nullable | Solo desde Intervals.icu |
| `raw_data` | jsonb nullable | Payload completo del origen primario |
| Unique | `(user_id, source, external_id)` | |

### `activity_streams`

Ver descripción completa en [sección 5](#5-streams-de-actividad-datos-segundo-a-segundo).

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `activity_id` | int FK(activity_records) | Unique · CASCADE on delete |
| `external_id` | varchar(200) | ID en Intervals.icu |
| `channels` | jsonb | `{canal: [valor, ...]}` |
| `sample_count` | int | Longitud máxima de los arrays |
| `fetched_at` | timestamptz | |
| Migración | `0011` | |

### `wellness_records`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK | |
| `date` | date | |
| `source` | varchar(50) | default: `intervals_icu` |
| `ctl` | numeric(8,4) nullable | Fitness crónico |
| `atl` | numeric(8,4) nullable | Fatiga aguda |
| `tsb` | numeric(8,4) nullable | Forma (CTL − ATL) |
| `hrv` | numeric(8,4) nullable | |
| `resting_hr` | int nullable | |
| Unique | `(user_id, date, source)` | |

### `sleep_records`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK | |
| `date` | date | |
| `source` | varchar(50) | `garmin` (por defecto); preparado para futuros proveedores |
| `total_sleep_seconds` | int nullable | |
| `deep_sleep_seconds` | int nullable | |
| `rem_sleep_seconds` | int nullable | |
| `light_sleep_seconds` | int nullable | |
| `awake_count` | int nullable | |
| `avg_spo2` | numeric(6,2) nullable | |
| `avg_heart_rate` | int nullable | |
| `avg_respiration` | numeric(6,2) nullable | |
| `sleep_score` | int nullable | Puntuación Garmin |
| Unique | `(user_id, date, source)` | Permite que coexistan datos de distintas fuentes para la misma noche |

### `user_sync_configs`

| Columna | Tipo | Default | Descripción |
|---|---|---|---|
| `id` | int PK | | |
| `user_id` | int FK | | Unique |
| `max_syncs_per_hour` | int | 5 | Rate limit |
| `cooldown_seconds` | int | 300 | Cooldown entre syncs |
| `intervals_sync_from` | date nullable | — | Fecha mínima de sync; `null` = 90 días atrás |
| `garmin_sync_from` | date nullable | — | Fecha mínima de sync; `null` = 30 días atrás |
| `last_intervals_sync_at` | timestamptz nullable | — | |
| `last_garmin_sync_at` | timestamptz nullable | — | |

---

## 10. Endpoints

31 endpoints totales. Ver documentación completa en [`docs/api-reference.md` → Sección 5](../api-reference.md#5-integrations).

**Resumen por categoría:**

| Categoría | Endpoints | Auth |
|---|---|---|
| Credenciales propias | GET/PUT credentials, POST verify (×2), DELETE credentials/{service} | Cualquier rol |
| Sync propio | GET sync-config, POST sync, GET sync-jobs, GET sync-jobs/{id}, POST sync-jobs/{id}/cancel | Cualquier rol |
| Datos propios | GET activities, GET activities/{id}, GET activities/{id}/stream, wellness, sleep | Cualquier rol |
| Admin: sync masivo | POST sync-all | `admin` |
| Admin: credenciales atleta | GET/PUT /{id}/credentials, POST /{id}/verify (×2), DELETE /{id}/credentials/{service} | `admin` |
| Admin: config atleta | GET/PATCH /{id}/sync-config | `admin` |
| Admin: sync atleta | POST /{id}/sync, GET /{id}/sync-jobs, POST /{id}/sync-jobs/{jobId}/cancel | `admin` |
| Admin: datos atleta | GET /{id}/activities, GET /{id}/activities/{actId}, GET /{id}/activities/{actId}/stream, wellness, sleep | `admin` |

---

## 11. Tareas Celery

**Cola:** `default` (Celery con Redis como broker).

**Tarea:** `integrations.sync_athlete`

```python
@celery_app.task(name="integrations.sync_athlete", bind=True, max_retries=0)
def sync_athlete_task(self, job_id: int, user_id: int, services: list[str]) -> dict
```

Patrón: `asyncio.run(asyncio.wait_for(_do_sync(...), timeout=2700))` — la tarea tiene un **timeout de 45 minutos**. Si se agota, el job se marca como `failed` con un mensaje explicativo. Cada servicio y el paso de dedup usan sesiones independientes para aislar fallos.

**Estados del job:**

```
pending → running → completed
                  ↘ failed
                  ↘ cancelled  (cancelado por el usuario antes o durante la ejecución)
```

El worker actualiza el job en BD al pasar a `running` y al terminar. La función `update_job_status` **no sobreescribe un estado terminal** (`completed`, `failed`, `cancelled`): si el usuario cancela mientras el worker sigue ejecutando, el estado `cancelled` persiste cuando el worker intenta escribir `completed`/`failed`.

El frontend hace polling cada 2s mientras el job esté en `pending` o `running`. Al cancelar, la respuesta inmediata de la API actualiza la UI sin esperar el siguiente poll.

**Expiración de jobs atascados:** los handlers de `GET /sync-jobs` y `GET /{user_id}/sync-jobs` llaman a `expire_stale_jobs(db, user_id, timeout_minutes=60)` antes de devolver la lista. Cualquier job en `pending`/`running` con más de 60 minutos de antigüedad se marca automáticamente como `failed` en ese momento.

**Paso de deduplicación:** al terminar de sincronizar todos los servicios, se ejecuta `repository.run_dedup_for_user(db, user_id)` en su propia sesión de BD. Si falla, el error se añade a `error_message` pero no marca el job como `failed` si ya hay registros sincronizados.

---

## 12. Frontend

### Rutas

| Ruta | Componente | Acceso |
|---|---|---|
| `/integrations` | `MyIntegrationsPage` | Cualquier rol autenticado |
| `/athletes/:userId/integrations` | `AdminAthleteIntegrationsPage` | Solo `admin` |

### `MyIntegrationsPage`

Página de integraciones propias del usuario:
- Tarjetas de credenciales para Garmin y Intervals.icu (editar/verificar)
- Desconexión de credenciales con confirmación en dos pasos (botón "Disconnect" → "Confirm disconnect" / "Cancel")
- Panel de sync: últimas syncs, botón "Sync Now", info de rate limit. El botón se deshabilita mientras hay un job activo.
- Historial de sync jobs (auto-refresh cada 2s mientras hay jobs activos). Cada fila con estado `pending` o `running` muestra un enlace "Cancelar" que llama a `POST /integrations/sync-jobs/{id}/cancel`.
- Badge `cancelled` en gris en el historial; colores: verde=completed, rojo=failed, azul=running, amarillo=pending, gris=cancelled.

### `AdminAthleteIntegrationsPage`

Página de gestión de integraciones para un atleta concreto (acceso desde `/athletes/:userId/integrations`):
- Tarjetas de credenciales gestionables por el admin
- Desconexión de credenciales con confirmación en dos pasos
- Sync manual (sin rate limit)
- Editor de rate limit config (max_syncs_per_hour, cooldown_seconds, intervals_sync_from, garmin_sync_from)
- Historial de sync jobs del atleta, con enlace "Cancelar" en jobs activos (llama a `POST /integrations/{userId}/sync-jobs/{id}/cancel`)

### Dashboard — módulos de datos

En `frontend/src/modules/dashboard/modules/`:

| Componente | Datos | Notas |
|---|---|---|
| `ActivitiesModule` | `GET /integrations/activities` | Tabla de las últimas 15 actividades con badge de fuente (ICU / GAR / ICU+GAR) |
| `SleepModule` | `GET /integrations/sleep` | Gráfico de barras apiladas (Profundo / REM / Ligero) |
| `FitnessFormModule` | `GET /integrations/wellness` | LineChart CTL/ATL/TSB últimos 90 días |

El `ActivitiesModule` muestra un badge de color por fila para indicar la proveniencia:
- **ICU** (azul) — actividad solo de Intervals.icu
- **GAR** (naranja) — actividad solo de Garmin
- **ICU+GAR** (violeta) — actividad fusionada de ambas fuentes

### Tipos TypeScript (`types.ts`)

```typescript
interface ActivityRecord {
  sources: string[];  // ["intervals_icu"] | ["garmin"] | ["intervals_icu","garmin"]
  source: string;     // fuente primaria de inserción
  // ... resto de campos
}

interface SleepRecord {
  source: string;     // "garmin"
  // ... resto de campos
}
```

### Hooks TanStack Query

En `frontend/src/modules/integrations/hooks/useIntegrations.ts`:

| Hook | Descripción |
|---|---|
| `useMyCredentials` | Estado de credenciales propias |
| `useSaveGarminCredentials` | Mutation: guardar credenciales Garmin propias |
| `useSaveIntervalsCredentials` | Mutation: guardar credenciales Intervals propias |
| `useVerifyCredential(service)` | Mutation: verificar credencial propia |
| `useMySyncConfig` | Config de sync propia (read-only) |
| `useTriggerSync` | Mutation: iniciar sync propio |
| `useMySyncJobs` | Jobs propios, auto-poll 2s si running |
| `useMyActivities(page, perPage)` | Actividades propias paginadas |
| `useMyWellness` | Registros wellness propios |
| `useMySleep` | Registros sueño propios |
| `useDisconnectCredential` | Mutation: eliminar credencial propia (`DELETE /integrations/credentials/{service}`) |
| `useActivityDetail(activityId)` | Detalle completo de una actividad propia |
| `useActivityStream(activityId)` | Stream segundo a segundo de una actividad propia |
| `useAdminActivityDetail(userId, activityId)` | Admin: detalle completo de la actividad de un atleta |
| `useAdminActivityStream(userId, activityId)` | Admin: stream segundo a segundo de la actividad de un atleta |
| `useAthleteCredentials(userId)` | Admin: credenciales de un atleta |
| `useAdminSaveGarmin(userId)` | Admin: guardar credenciales Garmin |
| `useAdminSaveIntervals(userId)` | Admin: guardar credenciales Intervals |
| `useAdminVerifyCredential(userId, svc)` | Admin: verificar credencial atleta |
| `useAdminDisconnectCredential(userId)` | Admin: mutation para eliminar credencial de atleta (`DELETE /integrations/{userId}/credentials/{service}`) |
| `useAdminSyncConfig(userId)` | Admin: config de sync de atleta |
| `useUpdateSyncConfig(userId)` | Admin: actualizar config de sync |
| `useTriggerAthleteSync(userId)` | Admin: iniciar sync de atleta |
| `useAthleteSyncJobs(userId)` | Admin: jobs de atleta, auto-poll 2s |
| `useCancelSync` | Mutation: cancelar job propio (`POST /integrations/sync-jobs/{id}/cancel`) |
| `useAdminCancelSync(userId)` | Admin: cancelar job de atleta (`POST /integrations/{userId}/sync-jobs/{id}/cancel`) |
| `useSyncAll` | Admin: sync masivo de todos los atletas |

---

## 13. Datos de ejemplo (seed)

El script `backend/scripts/seed_dev.py` no crea credenciales de integración — estas son específicas de cada entorno y usuario real. Los servicios quedan en estado `is_configured: false, verification_status: unchecked`.

Para probar el módulo en desarrollo:
1. Hacer login con un usuario (admin o atleta)
2. Navegar a `/integrations`
3. Configurar las credenciales reales de Garmin Connect e/o Intervals.icu
4. Verificar la conexión con el botón "Verify"
5. Iniciar una sync con "Sync Now"
6. Observar el historial de jobs (se refresca automáticamente)

> **Para Intervals.icu:** encontrar el `athlete_id` en la URL de la plataforma (ej. `i12345`) y el `api_key` en Settings → API Access.
> **Para Garmin:** usar el email y contraseña de Garmin Connect.
