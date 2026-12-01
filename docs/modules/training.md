# Módulo: Training Dashboard

Sprint 7. Dashboard de entrenamiento: análisis de carga semanal, curva de fitness/fatiga/forma, distribución de intensidad por zonas y listado paginado de actividades con vista de detalle.

---

## Índice

1. [Visión general](#1-visión-general)
2. [Arquitectura del módulo](#2-arquitectura-del-módulo)
3. [Fuentes de datos](#3-fuentes-de-datos)
4. [Componentes](#4-componentes)
5. [Páginas y rutas](#5-páginas-y-rutas)
6. [Hooks](#6-hooks)
7. [Lógica de zonas de intensidad](#7-lógica-de-zonas-de-intensidad)
8. [Backend: endpoints utilizados](#8-backend-endpoints-utilizados)

---

## 1. Visión general

El Training Dashboard proporciona una vista analítica completa del entrenamiento de un atleta. Está diseñado para ser **modular** — cada sección es un componente independiente — y **multiusuario** — el admin puede ver el dashboard de cualquier atleta pasando un `userId` como prop.

**Capacidades del sprint:**

- Selector de período (4 semanas, 8, 16, 6 meses, 1 año) que filtra todos los módulos de forma coordinada
- Gráfico de carga semanal (TSS / Distancia / Horas) con toggle entre las tres métricas
- Curva CTL/ATL/TSB disponible en `/fitness` y Dashboard (eliminada de Training para evitar redundancia)
- Distribución por zonas de intensidad (Z1–Z5, modelo Coggan basado en IF)
- Listado paginado de actividades con panel de detalle expandible por fila
- Vista admin: el admin puede ver el dashboard de cualquier atleta vía `/athletes/:userId/training`

---

## 2. Arquitectura del módulo

```
frontend/src/modules/training/
├── components/
│   ├── DateRangeFilter.tsx      — selector de período (4s/8s/16s/6m/1a)
│   ├── WeeklyLoadChart.tsx      — BarChart TSS/Distancia/Horas por semana
│   ├── FitnessFormChart.tsx     — LineChart CTL/ATL/TSB (solo usado en Dashboard)
│   ├── ZoneDistribution.tsx     — BarChart horizontal tiempo en zonas Z1–Z5
│   └── ActivityList.tsx         — tabla paginada + panel de detalle expandible
└── pages/
    ├── TrainingPage.tsx             — página propia (/training) y componente admin reutilizable
    ├── ActivityDetailPage.tsx       — detalle completo de actividad, contexto propio y admin
    └── AdminAthleteTrainingPage.tsx — wrapper admin (/athletes/:id/training)
```

> **Nota:** `FitnessFormChart` existe como componente reutilizable pero **ya no se renderiza en `TrainingPage`**. El gráfico PMC (CTL/ATL/TSB) se muestra en el Dashboard y en la página dedicada `/fitness`. Si se incluía también en Training era redundante; se eliminó en el sprint de mayo 2026 para evitar triplicar la misma visualización.

**Principio de diseño:** cada componente recibe sus datos como props (`data`, `isLoading`) o toma un `userId` para el fetching. No hay acoplamiento entre componentes — todos se pueden mover o reusar en otros dashboards sin cambios.

---

## 3. Fuentes de datos

| Dato | Origen | Endpoint |
|---|---|---|
| Resumen semanal (TSS, volumen, horas) | `activity_records` | `GET /integrations/training-summary` |
| Lista de actividades | `activity_records` | `GET /integrations/activities` |
| CTL / ATL / TSB / HRV | `wellness_records` | `GET /integrations/wellness` |
| Distribución por zonas | calculado client-side desde activities | — |

---

## 4. Componentes

### `DateRangeFilter`

Selector de período con botones de opción rápida. Al cambiar el período, `TrainingPage` actualiza `startDate`, `weeks` y resetea a página 1.

```typescript
type DateRange = "4w" | "8w" | "16w" | "26w" | "52w";

// Helpers exportados:
rangeToWeeks(r: DateRange): number       // "16w" → 16
rangeToStartDate(r: DateRange): string   // "16w" → "2026-01-21" (ISO date de hace N semanas)
```

**Uso:** reutilizable en cualquier otro dashboard que necesite filtrar por período.

---

### `WeeklyLoadChart`

BarChart de Recharts con datos por semana ISO. Tiene un toggle interno (sin props) para cambiar entre tres métricas:

| Métrica | Campo fuente | Color |
|---|---|---|
| TSS | `total_tss` | Azul |
| Distancia | `total_distance_m / 1000` (km) | Verde |
| Horas | `total_seconds / 3600` | Ámbar |

Las semanas sin actividades simplemente no aparecen (el backend no devuelve filas vacías).

**Props:**
```typescript
interface Props {
  data: WeeklyTrainingSummary[];
  isLoading: boolean;
}
```

---

### `FitnessFormChart`

LineChart de CTL (azul), ATL (rojo) y TSB (verde punteado). Encima del gráfico muestra cuatro tarjetas de resumen con los valores más recientes.

Acepta un `userId` opcional: si se proporciona, hace fetch desde `GET /integrations/{userId}/wellness` (endpoint admin); si no, usa `GET /integrations/wellness` (propio). Esto permite que el admin vea los datos de cualquier atleta sin duplicar el componente.

**Props:**
```typescript
interface Props {
  userId?: number | null;  // null = datos propios
}
```

**Colores de TSB:**
- TSB > 5 → verde (forma positiva, frescos)
- TSB < −20 → rojo (sobrecarga)
- Resto → ámbar (zona de rendimiento óptimo)

---

### `ZoneDistribution`

BarChart horizontal con el tiempo acumulado por zona de intensidad. Los datos se calculan **client-side** a partir de las actividades filtradas por período (ver [sección 7](#7-lógica-de-zonas-de-intensidad)).

Muestra también una fila de chips con el tiempo total por zona bajo el gráfico.

Si ninguna actividad tiene `intensity_factor` (ej. solo datos de Garmin sin potencia), muestra un estado vacío con instrucciones.

**Props:**
```typescript
interface Props {
  activities: ActivityRecord[];
  isLoading: boolean;
}
```

---

### `ActivityList`

Tabla paginada de actividades. Al hacer clic en una fila se expande un panel de detalle con métricas resumidas y un enlace a la página de detalle completo.

**Columnas de la tabla:** Fecha · Src (badge de fuente) · Nombre · Distancia · Duración · NP · TSS

**Panel de detalle** (expandible por fila): grid 2–3 columnas con los 11 campos disponibles (fecha, tipo, duración, distancia, potencia media, NP, FC media, TSS, IF, EF, kJ). Al pie del panel aparece el botón **"Ver detalle completo →"** que navega a `/training/:id` en contexto propio o a `/athletes/:userId/training/:id` en contexto admin.

**Paginación:** navegación anterior/siguiente visible solo cuando hay más de una página.

**Props:**
```typescript
interface Props {
  activities: ActivityRecord[];
  total: number;
  isLoading: boolean;
  page: number;
  perPage: number;
  onPageChange: (p: number) => void;
  athleteUserId?: number | null;  // si se proporciona, la navegación al detalle incluye el userId
}
```

---

## 5. Páginas y rutas

### `/training` — `TrainingPage`

Página principal del dashboard de entrenamiento. Renderiza los cuatro componentes en este orden:

```
┌─────────────────────────────────────────────────────────┐
│ Título + DateRangeFilter + botón PDF                     │
├───────────────────────────┬─────────────────────────────┤
│ WeeklyLoadChart           │ ZoneDistribution             │
├───────────────────────────┴─────────────────────────────┤
│ ActivityList (ancho completo, paginada)                  │
└─────────────────────────────────────────────────────────┘
```

> El gráfico PMC (CTL/ATL/TSB) se eliminó de esta vista. Consultar el estado de forma en `/fitness`.

El `DateRangeFilter` controla:
- `weeks` → enviado a `useTrainingSummary` para el gráfico semanal
- `startDate` → enviado a `useTrainingActivities` para la lista y las zonas

Cambiar el período resetea a `page = 1`.

**Props:**
```typescript
interface Props {
  userId?: number | null;      // si se proporciona, usa endpoints admin
  athleteName?: string;        // si se proporciona, lo muestra en el título
}
```

### `/training/:activityId` y `/athletes/:userId/training/:activityId` — `ActivityDetailPage`

El mismo componente sirve ambas rutas. Lee el parámetro opcional `:userId` del path para determinar el contexto:

- **Contexto propio** (`/training/:activityId`): usa `useActivityDetail` y `useActivityStream` — endpoints propios que verifican ownership.
- **Contexto admin** (`/athletes/:userId/training/:activityId`): usa `useAdminActivityDetail` y `useAdminActivityStream` — endpoints admin que verifican rol `admin` y buscan la actividad por su propietario real.

Accesible desde:
- La tabla de actividades recientes del **Dashboard** (click en fila → contexto propio)
- El botón **"Ver detalle completo →"** de `ActivityList` en `/training` (contexto propio)
- El botón **"Ver detalle completo →"** de `ActivityList` dentro de `AdminAthleteDashboardPage` (contexto admin, navega a `/athletes/:userId/training/:activityId`)

**Contenido:**

- **Toolbar:** botón "← Volver" (usa `navigate(-1)`) + botón PDF (desactivado en contexto admin)
- **Stat cards fila 1** — Distancia · Duración · TSS · Potencia normalizada
- **Stat cards fila 2** — IF (con etiqueta de zona Z1–Z5) · EF · FC media · Trabajo (kJ)
- **Sección "Evolución segundo a segundo"** — charts de stream con toggle por canal:
  - Potencia (W), Frecuencia cardíaca (bpm), Cadencia (rpm), Altitud (m), Velocidad (km/h)
  - Si no hay stream, muestra mensaje explicativo
  - Los datos se muestrean a ~600 puntos por canal para mantener el rendimiento del gráfico
- **Métricas de rendimiento** — tabla completa de todos los campos disponibles
- **Fuente y sincronización** — IDs externos por fuente, timestamps de sync y creación
- **Datos raw** — colapsado por defecto, muestra `raw_data` en JSON formateado

**Fuente de datos (contexto propio):** `useActivityDetail` + `useActivityStream`  
**Fuente de datos (contexto admin):** `useAdminActivityDetail` + `useAdminActivityStream`

### `/athletes/:userId/training` — `AdminAthleteTrainingPage`

Wrapper ligero solo para admins. Obtiene el `userId` de los params de ruta, resuelve el nombre del atleta desde `GET /athletes/:userId`, y renderiza `<TrainingPage userId={uid} athleteName={...} />`.

El guard de rol es implícito: el endpoint `GET /athletes/:userId` devuelve 403 si el usuario no es admin; el endpoint `GET /integrations/:userId/training-summary` también.

---

## 6. Hooks

En `frontend/src/modules/integrations/hooks/useIntegrations.ts`:

| Hook | Endpoint | Descripción |
|---|---|---|
| `useTrainingSummary(userId, weeks)` | `GET /integrations[/{userId}]/training-summary` | Resumen semanal. Usa endpoint admin si `userId !== null` |
| `useTrainingActivities(userId, page, perPage, opts)` | `GET /integrations[/{userId}]/activities` | Actividades paginadas con filtro de fecha. Usa endpoint admin si `userId !== null` |
| `useMyActivities(page, perPage, opts)` | `GET /integrations/activities` | Versión propia con filtros `startDate`, `endDate`, `source` |
| `useActivityDetail(activityId)` | `GET /integrations/activities/{id}` | Detalle completo de una actividad propia (métricas + raw_data + source_external_ids) |
| `useActivityStream(activityId)` | `GET /integrations/activities/{id}/stream` | Stream segundo a segundo propio (watts, heartrate, cadence, altitude, velocity_smooth). Devuelve `null` si no hay datos |
| `useAdminActivityDetail(userId, activityId)` | `GET /integrations/{userId}/activities/{id}` | Detalle completo de la actividad de un atleta — contexto admin |
| `useAdminActivityStream(userId, activityId)` | `GET /integrations/{userId}/activities/{id}/stream` | Stream segundo a segundo de la actividad de un atleta — contexto admin |

---

## 7. Lógica de zonas de intensidad

Las zonas se calculan client-side a partir del campo `intensity_factor` (IF = NP/FTP) de cada actividad. Se usa el modelo de 5 zonas de Coggan:

| Zona | Rango de IF | Color |
|---|---|---|
| Z1 Recuperación | IF < 0.55 | Gris |
| Z2 Base aeróbica | 0.55 ≤ IF < 0.75 | Verde |
| Z3 Tempo | 0.75 ≤ IF < 0.90 | Amarillo |
| Z4 Umbral | 0.90 ≤ IF < 1.05 | Naranja |
| Z5 VO₂max+ | IF ≥ 1.05 | Rojo |

Las actividades sin `intensity_factor` (ej. solo datos de Garmin, sin potencia normalizada) se clasifican en Z1 por defecto, pero si **ninguna** actividad tiene IF se muestra el estado vacío en lugar del gráfico.

El tiempo en zona se calcula sumando `moving_time_seconds` de todas las actividades del período que caigan en cada zona.

**Limitación actual:** la distribución se basa en el IF global de la actividad, no en el tiempo real pasado en cada zona durante la sesión (para eso haría falta un endpoint de datos de potencia segundo a segundo). Es una aproximación válida para el análisis de tendencias pero no para un análisis táctico por sesión.

---

## 8. Backend: endpoints utilizados

Los endpoints del Training Dashboard se encuentran en el módulo `integrations` (no se creó un módulo backend nuevo). Documentación completa en [`docs/api-reference.md` → Sección 5](../api-reference.md#5-integrations).

**Nuevos en sprint 7:**

| Endpoint | Auth | Descripción |
|---|---|---|
| `GET /integrations/training-summary?weeks=16` | cualquier rol | Resumen semanal propio |
| `GET /integrations/{user_id}/training-summary?weeks=16` | `admin` | Resumen semanal de un atleta |

**Modificados en sprint 7:**

| Endpoint | Cambio |
|---|---|
| `GET /integrations/activities` | Añadidos params `start_date` y `end_date` |
| `GET /integrations/{user_id}/activities` | Ídem |

**Endpoints de detalle de actividad:**

| Endpoint | Auth | Descripción |
|---|---|---|
| `GET /integrations/activities/{id}` | cualquier rol | Detalle completo de una actividad propia (métricas + raw_data + IDs externos) |
| `GET /integrations/activities/{id}/stream` | cualquier rol | Stream segundo a segundo propio; devuelve `null` si no hay datos |
| `GET /integrations/{user_id}/activities/{id}` | `admin` | Detalle completo de la actividad de un atleta |
| `GET /integrations/{user_id}/activities/{id}/stream` | `admin` | Stream segundo a segundo de la actividad de un atleta |

**Implementación del resumen semanal:**

```sql
SELECT
  DATE_TRUNC('week', date)::date        AS week_start,
  COALESCE(SUM(training_load), 0)       AS total_tss,
  COALESCE(SUM(distance_meters), 0)     AS total_distance_m,
  COALESCE(SUM(moving_time_seconds), 0) AS total_seconds,
  COUNT(*)                               AS activity_count
FROM activity_records
WHERE user_id = :user_id
  AND date >= CURRENT_DATE - (:weeks * INTERVAL '1 week')
GROUP BY DATE_TRUNC('week', date)
ORDER BY week_start ASC
```

La semana ISO comienza en lunes (`DATE_TRUNC('week', ...)` en PostgreSQL).

---

## Widgets del dashboard

Los elementos visuales de este módulo están implementados como widgets reutilizables. Ver la guía completa en [`docs/frontend-widgets.md`](../frontend-widgets.md).

| Widget ID | Archivo | Descripción |
|---|---|---|
| `weekly-load` | `WeeklyLoadWidget.tsx` | Carga semanal (TSS, distancia u horas) con selector de rango temporal. Envuelve `WeeklyLoadChart` añadiendo su propio `useTrainingSummary`. |
| `zone-distribution` | `ZoneDistributionWidget.tsx` | Distribución del tiempo en zonas de intensidad (IF-based). Envuelve `ZoneDistribution` añadiendo su propio `useTrainingActivities`. |
| `recent-activities` | `RecentActivitiesWidget.tsx` | Tabla de las últimas 15 actividades con distancia, duración, NP y TSS. Re-exporta `ActivitiesModule`. |

`TrainingPage` continúa usando directamente `WeeklyLoadChart` y `ZoneDistribution` (los componentes puros que reciben datos como props) porque la página gestiona el estado de rango de fechas a nivel global. Los widgets del dashboard añaden su propia capa de data-fetching encima de esos mismos componentes.
