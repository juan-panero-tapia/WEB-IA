# Módulo: Sleep (Sueño)

Datos nocturnos de sueño: duración total y por fases (profundo, REM, ligero), Sleep Score, awake count, SpO2, FC media, respiración media. Los datos proceden de la integración con Garmin Connect.

> Este módulo fue extraído del antiguo `integrations` en el refactor del sprint 8 para que el dominio "sueño" tenga su propio router, service y página dedicada.

> **Aviso:** El usuario aún no ha activado la integración Garmin. La página `/sleep` muestra un estado vacío con un enlace al perfil para conectarla cuando se active.

---

## Índice

1. [Visión general](#1-visión-general)
2. [Arquitectura del módulo](#2-arquitectura-del-módulo)
3. [Modelos de base de datos](#3-modelos-de-base-de-datos)
4. [Endpoints](#4-endpoints)
5. [Frontend](#5-frontend)
6. [Notas sobre el flujo de datos](#6-notas-sobre-el-flujo-de-datos)

---

## 1. Visión general

El módulo expone:

- **Summary** — última noche con duración (total/deep/REM), Sleep Score y medias 7d. Pensado para los stat cards.
- **Timeline** — array diario ordenado, para construir gráficos de distribución de fases y tendencias.

---

## 2. Arquitectura del módulo

```
backend/app/modules/sleep/
├── __init__.py
├── models.py       — SleepRecord (table: sleep_records)
├── schemas.py      — SleepPoint, SleepSummary
├── repository.py   — upsert_sleep_record, list_sleep_records, list_sleep_records_since
├── service.py      — list_timeline, get_summary (con medias 7d)
└── router.py       — 4 endpoints bajo /sleep
```

```
frontend/src/modules/sleep/
├── types.ts
├── hooks/
│   └── useSleep.ts   — useSleepSummary, useSleepTimeline, useAthleteSleepTimeline
└── pages/
    └── SleepPage.tsx   — /sleep (página de sueño)
```

---

## 3. Modelos de base de datos

### `sleep_records`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | CASCADE |
| `date` | date | |
| `source` | varchar(50) | `garmin` (default) |
| `total_sleep_seconds` | int nullable | |
| `deep_sleep_seconds` | int nullable | |
| `rem_sleep_seconds` | int nullable | |
| `light_sleep_seconds` | int nullable | |
| `awake_count` | int nullable | |
| `avg_spo2` | numeric(6,2) nullable | % |
| `avg_heart_rate` | int nullable | bpm |
| `avg_respiration` | numeric(6,2) nullable | rpm |
| `sleep_score` | int nullable | 0–100 (Garmin) |
| `synced_at` | timestamptz | Auto |
| Unique | `(user_id, date, source)` | |

---

## 4. Endpoints

Prefijo: `/api/v1/sleep`. Ver detalle en [`docs/api-reference.md`](../api-reference.md).

| Endpoint | Auth | Notas |
|---|---|---|
| `GET /sleep/summary` | Cualquier rol | Última noche + medias 7d (total hours, score) |
| `GET /sleep/timeline?days=N` | Cualquier rol | Serie diaria desc. `days` opcional (1–3650) |
| `GET /sleep/{user_id}/summary` | `admin` | |
| `GET /sleep/{user_id}/timeline?days=N` | `admin` | |

---

## 5. Frontend

### Rutas

| Ruta | Componente | Acceso |
|---|---|---|
| `/sleep` | `SleepPage` | Cualquier rol autenticado |

### `SleepPage` (`/sleep`)

Estado vacío gracioso cuando no hay datos (sin Garmin conectado): mensaje + enlace al perfil.

Cuando hay datos:

- **Selector de período**: 7d · 14d · 30d · 60d
- **Stat cards (4)** — Sueño total (último) · Profundo (último) · Sleep Score (último) · Media 7d total
- **Gráfico apilado de fases** — barras apiladas (profundo + REM + ligero) y línea de Sleep Score con eje Y derecho 0–100
- **Gráfico de horas totales** — área de horas totales con gradiente

### Hooks (`useSleep.ts`)

| Hook | Descripción |
|---|---|
| `useSleepSummary()` | Última noche + medias 7d |
| `useSleepTimeline(days?)` | Serie diaria del usuario autenticado |
| `useAthleteSleepTimeline(userId, days?)` | Serie diaria de un atleta (admin) |

---

## 6. Notas sobre el flujo de datos

- Los datos los **escribe** el sync de Garmin Connect (en `app.modules.integrations.garmin`) llamando a `app.modules.sleep.repository.upsert_sleep_record(...)`.
- La capa de compatibilidad `app.modules.integrations.repository.upsert_sleep(...)` delega en `upsert_sleep_record` para no tocar la lógica de sync de Garmin existente.

---

## 7. Widgets del dashboard

Los elementos visuales de este módulo están implementados como widgets reutilizables. Ver la guía completa en [`docs/frontend-widgets.md`](../frontend-widgets.md).

| Widget ID | Archivo | Descripción |
|---|---|---|
| `sleep-7nights` | `SleepNightsWidget.tsx` | Barras apiladas de fases (profundo/REM/ligero) de las últimas 7 noches + media de horas y score. |
| `sleep-summary` | `SleepSummaryWidget.tsx` | 4 stat cards: total, profundo, Sleep Score y media 7d. |
| `sleep-phases` | `SleepPhasesWidget.tsx` | Gráfico apilado de fases del sueño + línea de Sleep Score en eje secundario, período configurable. |
| `sleep-hours` | `SleepTotalHoursWidget` (exportado desde `SleepPhasesWidget.tsx`) | Área de horas totales de sueño con gradiente, período configurable. |

`SleepPage` usa `SleepPhasesWidget` y `SleepTotalHoursWidget` con el período controlado desde la página; `SleepSummaryWidget` siempre muestra los datos más recientes y es independiente del período.
