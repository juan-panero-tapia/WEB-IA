# Módulo: Stress Tests

Sprint 6. Carga de pruebas de esfuerzo desde CSV/Excel con series temporales relativas al inicio de la prueba, valores objetivo configurables, gráficas y resumen estadístico.

---

## Índice

1. [Visión general](#1-visión-general)
2. [Modelo de datos](#2-modelo-de-datos)
3. [Formato de ficheros](#3-formato-de-ficheros)
4. [Arquitectura del módulo](#4-arquitectura-del-módulo)
5. [Endpoints](#5-endpoints)
6. [Frontend](#6-frontend)
7. [Datos de ejemplo (seed)](#7-datos-de-ejemplo-seed)

---

## 1. Visión general

Cada **prueba de esfuerzo** (stress test) combina dos tipos de datos:

- **Metadatos**: nombre, tipo, fecha, notas y **valores objetivo** — las referencias esperadas que el entrenador define para comparar con los resultados reales (p. ej., FTP estimado, VO2max esperado, umbral de lactato).
- **Serie temporal**: mediciones discretas tomadas a intervalos regulares o irregulares durante la prueba, indexadas por tiempo transcurrido desde el inicio (`elapsed_seconds`). Cada punto de medición puede contener cualquier número de variables (potencia, frecuencia cardíaca, lactato, VO2, etc.).

Los datos se cargan mediante fichero CSV o Excel. El sistema detecta automáticamente la columna de tiempo y convierte formatos `0`, `1:30` y `1:00:30` a segundos. Se pueden guardar múltiples pruebas por atleta, cada una completamente independiente.

La vista de detalle ofrece:
- Cards de valores objetivo vs esperados
- Gráfica interactiva (recharts) con toggle por métrica
- Tabla de resumen estadístico (min/max/avg/último)
- Tabla de datos raw plegable

> **Estado del módulo**: la parte de gráficas e informes es intencionalmente básica en Sprint 6 y se refinará en sprints posteriores (ejes duales, normalización, informes PDF, comparación entre pruebas).

---

## 2. Modelo de datos

### `stress_tests`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | CASCADE |
| `name` | varchar(200) | Nombre libre de la prueba |
| `test_type` | varchar(50) | `ramp` \| `step` \| `incremental` \| `field` \| `custom` |
| `date` | date | Fecha de realización |
| `notes` | text nullable | Notas del protocolo, condiciones, etc. |
| `expected_values` | jsonb | Array de `[{key, label, value, unit}]` — valores objetivo |
| `column_meta` | jsonb | `{col_key: {label, unit}}` — metadatos de visualización |
| `file_name` | varchar(255) nullable | Nombre del fichero original |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | Auto-actualizado |

### `stress_test_data_points`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `test_id` | int FK(stress_tests) | CASCADE |
| `elapsed_seconds` | float | Tiempo desde el inicio de la prueba |
| `values` | jsonb | `{col_key: numeric_value}` — mediciones en ese instante |
| `seq` | int | Orden de inserción (para desempate en timestamps iguales) |

### Estructura de `expected_values`

```json
[
  {"key": "ftp_estimate", "label": "FTP Estimate", "value": 315.0, "unit": "W"},
  {"key": "vo2max",       "label": "VO2max",        "value": 62.0,  "unit": "ml/kg/min"}
]
```

### Estructura de `column_meta`

```json
{
  "power":      {"label": "Power",        "unit": "W"},
  "heart_rate": {"label": "Heart Rate",   "unit": "bpm"},
  "lactate":    {"label": "Blood Lactate","unit": "mmol/L"}
}
```

`column_meta` se genera automáticamente en el upload a partir de las cabeceras del fichero. Puede actualizarse vía `PATCH /stress-tests/{id}` para mejorar las etiquetas de visualización.

---

## 3. Formato de ficheros

### CSV

Formato tabular estándar. El delimitador se auto-detecta (`,` `;` `\t` `|`).

```
elapsed,power,heart_rate,lactate
0,100,95,0.9
30,125,102,1.0
60,150,110,1.1
90,175,119,1.3
...
```

- **Columna de tiempo**: auto-detectada si el nombre es `time`, `elapsed`, `elapsed_time`, `t`, `seconds`, `tiempo`, `seg` o `s`. Si no coincide ninguna, se usa la primera columna. El usuario puede especificar explícitamente el nombre con `time_column`.
- **Formatos de tiempo aceptados**: entero o decimal en segundos (`90`, `1.5`), formato `MM:SS` (`1:30`), formato `HH:MM:SS` (`0:01:30`).
- **Filas vacías o no numéricas**: ignoradas automáticamente.

### Excel (.xlsx / .xls)

- Se procesa la primera hoja activa.
- El comportamiento es idéntico al CSV: fila de cabecera + filas de datos.
- La fila de cabecera es configurable (`header_row`, por defecto 1) para saltarse filas de metadatos que algunos equipos incluyen antes de los datos.
- Celdas vacías dentro de filas de datos se ignoran (la columna queda ausente en ese punto).

### Formatos de equipos específicos

Los ficheros de equipos de análisis de gases o lactato (Cosmed, Cortex Metamax, Lactate Pro, etc.) suelen tener layouts propietarios con múltiples cabeceras, hojas adicionales o filas de unidades. El parámetro `header_row` cubre la mayoría de casos. Los parsers específicos por marca se añadirán en sprints futuros si se necesitan.

---

## 4. Arquitectura del módulo

```
backend/app/modules/stress_tests/
├── __init__.py
├── models.py       — StressTest, StressTestDataPoint
├── schemas.py      — Pydantic schemas (In/Out)
├── repository.py   — operaciones de BD (bulk insert, queries)
├── service.py      — parsing CSV/Excel, lógica de negocio
└── router.py       — 7 endpoints FastAPI
```

```
frontend/src/modules/stress_tests/
├── types.ts
├── hooks/
│   └── useStressTests.ts   — TanStack Query hooks
└── pages/
    ├── StressTestsPage.tsx       — /stress-tests (lista)
    ├── StressTestUploadPage.tsx  — /stress-tests/upload
    └── StressTestDetailPage.tsx  — /stress-tests/:testId
```

### Bulk insert de data points

El servicio usa `pg_insert` (SQLAlchemy) con una lista de dicts para insertar todos los puntos de una prueba en una sola operación, en vez de un INSERT por fila. Esto mantiene el tiempo de upload razonable incluso para pruebas con cientos o miles de puntos.

---

## 5. Endpoints

7 endpoints. Ver documentación completa en [`docs/api-reference.md` → Sección 7](../api-reference.md#7-stress-tests).

**Resumen:**

| Categoría | Endpoints | Auth |
|---|---|---|
| Tests propios (lectura) | `GET /stress-tests` · `GET /stress-tests/{id}` | Cualquier rol |
| Tests propios (escritura) | `POST /stress-tests/upload` · `PATCH /stress-tests/{id}` · `DELETE /stress-tests/{id}` | Cualquier rol |
| Admin: ver datos de atleta | `GET /stress-tests/athlete/{user_id}` · `GET /stress-tests/athlete/{user_id}/{test_id}` | `admin` |

---

## 6. Frontend

### Rutas

| Ruta | Componente | Acceso |
|---|---|---|
| `/stress-tests` | `StressTestsPage` | Cualquier rol autenticado |
| `/stress-tests/upload` | `StressTestUploadPage` | Cualquier rol autenticado |
| `/stress-tests/:testId` | `StressTestDetailPage` | Cualquier rol autenticado |
| `/athletes/:userId/overview` → pestaña *Pruebas de esfuerzo* | `AdminAthleteDashboardPage` (inline) | Solo `admin` |

### `StressTestsPage` (`/stress-tests`)

Lista de todas las pruebas del atleta autenticado, ordenadas por fecha descendente. Muestra nombre, tipo, fecha y número de puntos. Botón de eliminación con confirmación por fila. Botón principal para navegar al upload.

### `StressTestUploadPage` (`/stress-tests/upload`)

Formulario en tres bloques:

1. **Test info** — nombre, tipo (dropdown), fecha, notas.
2. **Data file** — selector de fichero (CSV/xlsx). Opciones avanzadas plegables: nombre de la columna de tiempo y número de fila de cabecera.
3. **Target values** — tabla dinámica de valores objetivo (add/remove). Cada fila tiene: label (auto-genera el `key`), valor numérico y unidad opcional.

Al enviar, el backend parsea el fichero y redirige automáticamente a la vista de detalle del test creado.

### `StressTestDetailPage` (`/stress-tests/:testId`)

Cuatro secciones:

1. **Cabecera** — nombre, tipo, fecha, notas, botón de eliminación.
2. **Target Values** — cards con cada valor objetivo (label + valor + unidad).
3. **Time Series** — gráfica `recharts LineChart`:
   - Eje X: tiempo transcurrido en formato `MM:SS`
   - Eje Y: valores de las métricas seleccionadas
   - Toggle de métricas visibles mediante pills clicables
   - Tooltip con unidades
   - Sin animación (`isAnimationActive={false}`) para datasets grandes
4. **Summary** — tabla de min/max/avg/último por cada métrica.
5. **Raw Data** — tabla completa plegable con todos los puntos, scrollable (max 320px).

### Vista admin (inline en `AdminAthleteDashboardPage`)

La pestaña **Pruebas de esfuerzo** del panel de administrador (`/athletes/:userId/overview`) ofrece la misma información sin abandonar el contexto del atleta:

- **Lista**: nombre, tipo, fecha, número de puntos y número de valores objetivo por prueba. Botón "Ver" por fila.
- **Detalle inline**: al pulsar "Ver", se muestra en la misma pestaña: valores objetivo en cards, gráfica de serie temporal con toggle de canales, tabla de resumen estadístico. Botón "← Volver a la lista" para regresar sin navegar fuera de la pestaña.
- Es de **solo lectura** — el admin no puede subir ni eliminar pruebas desde esta vista.

### Hooks (`useStressTests.ts`)

| Hook | Descripción |
|---|---|
| `useMyStressTests(page, perPage)` | Lista paginada de tests propios |
| `useStressTestDetail(testId)` | Detalle con data points y columnas |
| `useUploadStressTest()` | Mutation: upload multipart/form-data |
| `useUpdateStressTest(testId)` | Mutation: PATCH metadatos y targets |
| `useDeleteStressTest()` | Mutation: eliminar test |
| `useAthleteStressTests(userId)` | Admin: lista tests de un atleta — usado en `AdminAthleteDashboardPage` |
| `useAthleteStressTestDetail(userId, testId)` | Admin: detalle test de un atleta — usado en `AdminAthleteDashboardPage` |

---

## 7. Datos de ejemplo (seed)

El script `backend/scripts/seed_dev.py` crea dos pruebas para `prueba1@example.com`:

**Ramp Test — May 2026** (`test_type: ramp`)
- 216 puntos a intervalos de 15s durante 18 etapas de 3 min
- Columnas: `power` (W), `heart_rate` (bpm), `cadence` (rpm)
- Potencia inicial 100W, aumentando 25W por etapa
- Valores objetivo: FTP Estimate 315W · Max HR 182 bpm · VO2max 62 ml/kg/min

**Lactate Step Test — April 2026** (`test_type: step`)
- 80 puntos a intervalos de 30s, 8 escalones de 5 min
- Columnas: `power` (W), `heart_rate` (bpm), `lactate` (mmol/L)
- Potencia 150–325W en escalones de 25W
- Valores objetivo: LT1 220W · LT2 295W

---

## 8. Widgets del dashboard

Los elementos visuales de este módulo están implementados como widgets reutilizables. Ver la guía completa en [`docs/frontend-widgets.md`](../frontend-widgets.md).

| Widget ID | Archivo | Descripción |
|---|---|---|
| `stress-tests` | `StressTestsWidget.tsx` | Lista compacta de los últimos 5 tests subidos con fecha, tipo y enlace al detalle. Incluye acceso directo a subir un nuevo test. Muestra "Ver todos (N tests) →" si hay más de 5. |

`StressTestsPage` es una página completa con historial paginado y botón de subida; el widget es una vista compacta pensada para el dashboard.
