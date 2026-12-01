# Módulo: Wellness

Seguimiento subjetivo del atleta: encuesta diaria, registro de peso, comentarios de entrenamiento y factores de rendimiento. Antes llamado `recovery` — se renombró porque el módulo ya solo cubre datos subjetivos. Los datos objetivos (sueño, HRV, FC reposo) viven en [sleep](sleep.md) y [form](form.md).

---

## Índice

1. [Visión general](#1-visión-general)
2. [Diseño de la encuesta](#2-diseño-de-la-encuesta)
3. [Arquitectura del módulo](#3-arquitectura-del-módulo)
4. [Modelos de base de datos](#4-modelos-de-base-de-datos)
5. [Endpoints](#5-endpoints)
6. [Frontend](#6-frontend)
7. [Datos de ejemplo (seed)](#7-datos-de-ejemplo-seed)

---

## 1. Visión general

El módulo Wellness cubre cuatro tipos de registro subjetivo:

- **Encuesta de seguimiento** — cuestionario diario con preguntas configurables (fatiga, estado de ánimo, calidad del sueño percibida, etc.)
- **Registro de peso** — historial de peso corporal con entradas manuales y detección automática desde Garmin y Intervals.icu
- **Comentarios de entrenamiento** — notas cualitativas sobre entrenamientos concretos con valoración de sensación
- **Factores de rendimiento** — registro de eventos externos que pueden afectar al rendimiento (viajes, enfermedad, nutrición, etc.) con impacto positivo/neutro/negativo

La configuración de la encuesta vive **dentro de la página `/wellness`** (botón de engranaje → modal). No hay una página de configuración separada.

---

## 2. Diseño de la encuesta

### Configuración de campos

Hay dos capas de configuración de la encuesta:

1. **Config global** — definida por el admin. Es la configuración por defecto que ven todos los atletas que no han personalizado la suya.
2. **Config personal** — cada atleta puede sobrescribir la config global con sus propios campos. Si existe config personal, se usa en lugar de la global. El atleta puede volver a los valores por defecto con "Reset to defaults".

La encuesta de hoy resuelve la config efectiva con: **config personal (si existe) → config global**.

**Tipos de campo soportados:**

| Tipo | UI | Almacenamiento |
|---|---|---|
| `scale` | Slider numérico (min–max configurable) | `int` |
| `boolean` | Toggle on/off | `bool` |
| `text` | Campo de texto libre | `string` |

**Campos por defecto (creados en seed):** Fatigue, Mood, Sleep Quality, Muscle Soreness, Motivation, Stress (todos scale 1–10).

### Respuestas

Las respuestas se almacenan en `wellness_entries.values` como JSONB. Estructura flexible — añadir, renombrar o desactivar campos no requiere migraciones. Los registros históricos conservan sus valores originales aunque el campo cambie.

### Validación de keys

Al enviar `POST /wellness/entries`, el servicio valida que las keys en `values` correspondan a campos activos en la config. Keys desconocidas → `422`.

### Upsert por fecha

Tanto los registros de peso como los de encuesta son **upsert**: un atleta solo puede tener un registro por día. Enviar una segunda vez sobreescribe el primero.

---

## 3. Arquitectura del módulo

```
backend/app/modules/wellness/
├── __init__.py
├── models.py       — WeightEntry, WellnessConfig, UserWellnessConfig, WellnessEntry,
│                     TrainingComment, PerformanceFactor
├── schemas.py      — Pydantic schemas (In / Out)
├── repository.py   — operaciones de BD (upserts, listas, CRUD)
├── service.py      — lógica: validación de keys, serialización
└── router.py       — 22 endpoints FastAPI bajo /wellness
```

```
frontend/src/modules/wellness/
├── types.ts
├── hooks/
│   └── useWellness.ts            — TanStack Query hooks
├── components/
│   └── WellnessConfigDialog.tsx  — modal con la config (admin → global, atleta → personal)
└── pages/
    └── WellnessPage.tsx          — /wellness (encuesta, comentarios, factores, peso, historial)
```

---

## 4. Modelos de base de datos

### `weight_entries`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | |
| `date` | date | |
| `weight_kg` | numeric(6,2) | 0 < valor < 1000 |
| `source` | varchar(20) | `manual` \| `garmin` (default: `manual`) |
| `notes` | text nullable | |
| `created_at` | timestamptz | |
| Unique | `(user_id, date)` | Un registro por día |

### `wellness_config`

Singleton global (máx. 1 fila).

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `fields` | jsonb | Array de `WellnessFieldDef` |
| `updated_at` | timestamptz | Auto-actualizado |
| `updated_by` | int FK(users) nullable | Admin que hizo el último cambio |

### `user_wellness_config`

Config personal por atleta. Ausente = usa la global.

| Columna | Tipo | Notas |
|---|---|---|
| `user_id` | int PK FK(users) | CASCADE |
| `fields` | jsonb | Config personal completa |
| `updated_at` | timestamptz | Auto-actualizado |

### `wellness_entries`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | |
| `date` | date | |
| `values` | jsonb | `{key: valor}` |
| `notes` | text nullable | |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | Auto-actualizado en upsert |
| Unique | `(user_id, date)` | Un registro por día |

### `training_comments`

Comentarios cualitativos sobre entrenamientos. Se pueden vincular a una actividad concreta o ser genéricos.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | CASCADE |
| `activity_id` | int FK(activity_records) nullable | SET NULL si se borra la actividad |
| `comment` | text | Texto libre (1–2000 caracteres) |
| `sensation` | varchar(20) | `muy_mal` \| `mal` \| `normal` \| `bien` \| `muy_bien` |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

### `performance_factors`

Factores externos que pueden explicar el rendimiento en un periodo dado.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | CASCADE |
| `date` | date | Fecha a la que aplica el factor |
| `title` | varchar(200) | Descripción breve |
| `category` | varchar(50) | `sueño` \| `nutrición` \| `trabajo` \| `familia` \| `enfermedad` \| `viaje` \| `clima` \| `equipamiento` \| `otro` |
| `impact` | varchar(20) | `positivo` \| `neutro` \| `negativo` |
| `notes` | text nullable | Detalles adicionales |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

**Índices:** `(user_id)`, `(user_id, date)` para queries de rango por fecha.

---

## 5. Endpoints

22 endpoints bajo el prefijo `/wellness`. Ver detalle en [`docs/api-reference.md` → Sección 6](../api-reference.md#6-wellness).

| Categoría | Endpoints | Auth |
|---|---|---|
| Config global (read) | `GET /wellness/config` | Cualquier rol |
| Config global (write) | `PUT /wellness/config` | `admin` |
| Config personal | `GET /wellness/my-config` · `PUT /wellness/my-config` · `DELETE /wellness/my-config` | Cualquier rol |
| Peso propio | `GET, POST /wellness/weight` · `DELETE /wellness/weight/{date}` | Cualquier rol |
| Encuesta propia | `GET /wellness/entries/today` · `GET, POST /wellness/entries` · `DELETE /wellness/entries/{date}` | Cualquier rol |
| Comentarios entrenamiento | `GET, POST /wellness/training-comments` · `DELETE /wellness/training-comments/{id}` | Cualquier rol |
| Factores de rendimiento | `GET, POST /wellness/performance-factors` · `DELETE /wellness/performance-factors/{id}` | Cualquier rol |
| Admin: datos atleta | `GET /wellness/{user_id}/weight` · `GET /wellness/{user_id}/entries` · `GET /wellness/{user_id}/training-comments` · `GET /wellness/{user_id}/performance-factors` | `admin` |

---

## 6. Frontend

### Rutas

| Ruta | Componente | Acceso |
|---|---|---|
| `/wellness` | `WellnessPage` | Cualquier rol autenticado |

### `WellnessPage` (`/wellness`)

Cinco secciones + botón de engranaje en el header que abre el modal de configuración.

1. **Encuesta de hoy** — muestra la encuesta de hoy si ya fue enviada; formulario para rellenarla si no. Campos dinámicos según la config efectiva del usuario (personal si existe, global si no). Soporte para editar o borrar la encuesta del día.

2. **Comentarios de entrenamiento** — lista cronológica de comentarios con sensación codificada por color. Formulario inline: selecciona actividad (dropdown de las últimas 30), elige sensación, escribe comentario. Botón de eliminar por ítem.

3. **Factores de rendimiento** — lista de factores con badge de impacto (verde/gris/rojo) y categoría. Formulario inline: fecha, título, categoría (select), impacto (botones), notas. Botón de eliminar por ítem.

4. **Peso corporal** — gráfica de línea (peso diario + media móvil 7 puntos), formulario para registrar, tabla de las últimas 10 entradas con botón de eliminar.

5. **Historial de encuestas** — tabla con historial completo, columnas generadas dinámicamente según los campos activos.

### `WellnessConfigDialog` (modal)

Se abre desde el botón de engranaje (`⚙ Configurar encuesta`) en el header de `/wellness`.

- **Admin** — edita la config global. Afecta a todos los atletas sin config personal.
- **Atleta** — edita su config personal. Botón "Reset to defaults" elimina la config personal y vuelve a la global.

Mismo formulario de campos en ambos casos: añadir/eliminar/reordenar campos, tipo (scale/boolean/text), min/max para scale, toggle activo/inactivo.

### Hooks (`useWellness.ts`)

| Hook | Descripción |
|---|---|
| `useWellnessConfig` | Config global de encuesta |
| `useUpdateWellnessConfig` | Mutation: reemplazar config global (admin) |
| `useMyWellnessConfig` | Config personal del usuario autenticado (o null) |
| `useUpdateMyWellnessConfig` | Mutation: guardar config personal |
| `useDeleteMyWellnessConfig` | Mutation: eliminar config personal (revertir a global) |
| `useTodayWellness` | Encuesta de hoy (o null) |
| `useMyWellness(page, perPage)` | Historial de encuestas |
| `useSubmitWellness` | Mutation: enviar/actualizar encuesta |
| `useDeleteWellness` | Mutation: borrar encuesta de una fecha |
| `useMyWeight(page, perPage)` | Historial de peso |
| `useLogWeight` | Mutation: registrar peso |
| `useDeleteWeight` | Mutation: borrar peso de una fecha |
| `useMyTrainingComments(page, perPage)` | Lista de comentarios de entrenamiento |
| `useCreateTrainingComment` | Mutation: crear comentario |
| `useDeleteTrainingComment` | Mutation: borrar comentario por ID |
| `useMyPerformanceFactors(page, perPage)` | Lista de factores de rendimiento |
| `useCreatePerformanceFactor` | Mutation: crear factor |
| `useDeletePerformanceFactor` | Mutation: borrar factor por ID |
| `useAthleteWeight(userId)` | Admin: peso de un atleta |
| `useAthleteWellness(userId)` | Admin: encuestas de un atleta |
| `useAthleteTrainingComments(userId)` | Admin: comentarios de un atleta |
| `useAthletePerformanceFactors(userId)` | Admin: factores de un atleta |

---

## 7. Datos de ejemplo (seed)

El script `backend/scripts/seed_dev.py` crea:

- **`wellness_config`** — 6 campos por defecto (fatigue, mood, sleep_quality, muscle_soreness, motivation, stress), todos `scale` 1–10
- **Registros de peso** — 7 entradas para `prueba1@example.com`, una por día los últimos 7 días (~74.5 kg)
- **Registros de encuesta** — 7 entradas para `prueba1@example.com`, una por día los últimos 7 días, con valores variados realistas

Los demás atletas comienzan sin registros para simular cuentas nuevas.

---

## 8. Widgets del dashboard

Los elementos visuales de este módulo están implementados como widgets reutilizables. Ver la guía completa en [`docs/frontend-widgets.md`](../frontend-widgets.md).

| Widget ID | Archivo | Descripción |
|---|---|---|
| `wellness-survey` | `WellnessSurveyWidget.tsx` | Encuesta de bienestar diaria. Muestra el formulario si no se ha completado, o el resumen con opción de editar si ya está hecha. Usa `useWellnessConfig` + `useTodayWellness`. |
| `training-comments` | `TrainingCommentsWidget.tsx` | Lista de comentarios de entrenamiento con formulario para añadir nuevos (sensación + actividad + texto). |
| `performance-factors` | `PerformanceFactorsWidget.tsx` | Lista de factores de rendimiento externos con formulario para añadir (fecha, categoría, impacto, notas). |
| `weight` | `WeightWidget.tsx` | Gráfico de peso corporal con media móvil de 7 puntos + tabla de registros recientes + formulario de entrada. |

`WellnessPage` usa directamente estos cuatro widgets. El historial de encuestas (`WellnessHistoryCard`) es la única excepción: permanece como componente interno de `WellnessPage` porque es un elemento exclusivo de la página completa y no tiene valor como widget de dashboard.
