# Módulo: Reports (Informes PDF)

Sistema de generación de informes PDF para las distintas áreas de la plataforma. Cada tipo de informe vive en su propio fichero generador para que modificar uno no afecte a los demás.

**Stack:** `fpdf2` (maquetación PDF) + `matplotlib` con backend `Agg` (gráficas PNG embebidas).

---

## Índice

1. [Visión general](#1-visión-general)
2. [Arquitectura del módulo](#2-arquitectura-del-módulo)
3. [Informes disponibles](#3-informes-disponibles)
4. [Endpoints](#4-endpoints)
5. [Frontend](#5-frontend)
6. [Diseño visual](#6-diseño-visual)
7. [Modelo ReportLog](#7-modelo-reportlog)

---

## 1. Visión general

Los informes se generan on-demand en el servidor: el frontend llama al endpoint correspondiente, el backend consulta la base de datos, genera las gráficas con matplotlib, maqueta el PDF con fpdf2 y devuelve el binario como `application/pdf`.

No hay almacenamiento de PDFs: cada descarga genera el informe de nuevo con los datos actuales.

---

## 2. Arquitectura del módulo

```
backend/app/modules/reports/
├── __init__.py
├── models.py                       — ReportLog (tabla report_log, migración 0010)
├── repository.py                   — log_report(), list_report_logs()
├── utils.py                        — Paleta, clase ReportPDF, helpers matplotlib
├── router.py                       — Todos los endpoints /reports/*
└── generators/
    ├── __init__.py
    ├── training_overview.py        — Informe 1: Resumen de entrenamiento
    ├── activity_detail.py          — Informe 2: Detalle de actividad
    ├── fitness_report.py           — Informe 3: Estado de forma (PMC)
    ├── sleep_report.py             — Informe 4: Sueño y recuperación
    ├── wellness_report.py          — Informe 5: Seguimiento y peso
    └── power_curve_report.py       — Informe 6: Curva de potencia
```

Cada generador expone una única función async:

```python
async def generate(db: AsyncSession, user_id: int, ..., user_name: str) -> bytes
```

---

## 3. Informes disponibles

### Informe 1 — Resumen de entrenamiento (`training_overview.py`)

**Dominio:** Entrenamiento (datos de `activity_records`)
**Parámetro:** `days` (7–365, por defecto 90)

Contenido:
- **Stat cards**: actividades totales, distancia, tiempo, TSS total, IF medio
- **Gráfica de carga semanal**: barras de TSS por semana ISO (barra más reciente en ámbar)
- **Gráfica de volumen semanal**: barras agrupadas de distancia (km) y tiempo (h) con ejes Y duales
- **Tabla de actividades**: hasta 50 actividades con fecha, nombre, tipo, distancia, tiempo, potencia media, FC media, TSS, IF
- **Nota explicativa**: definición de TSS e IF

### Informe 2 — Detalle de actividad (`activity_detail.py`)

**Dominio:** Entrenamiento
**Parámetro:** `activity_id`

Contenido:
- **Stat cards (fila 1)**: duración, distancia, potencia media, potencia normalizada, FC media
- **Stat cards (fila 2)**: TSS, IF, EF, kilojulios, tipo
- **Metadatos**: fecha, nombre, tipo, fuente, ID externo
- **Gráfica potencia/FC** (solo si `raw_data` contiene streams segundo a segundo)
- **Interpretación del IF**: zona de entrenamiento según valor

### Informe 3 — Estado de forma (`fitness_report.py`)

**Dominio:** Form (`wellness_records`) + Actividades (`activity_records`)
**Parámetro:** `days` (7–730, por defecto 90)
**Páginas:** 7

Informe completo de diagnóstico del estado de forma. Combina los datos de forma diarios con el análisis de actividades para ofrecer una visión integral. Las recomendaciones se generan dinámicamente según los valores actuales del atleta.

**Datos consultados:**
- `list_form_records_since(db, user_id, since)` — todos los FormRecord del período
- `list_activities_for_report(db, user_id, since)` — todas las actividades sin paginación
- `get_weekly_training_summary(db, user_id, weeks)` — agregados semanales de TSS

**Estructura de páginas:**

| Página | Sección | Contenido |
|---|---|---|
| 1 | Resumen Ejecutivo | Banner de estado (CTL/ATL/TSB), stat cards (5), tabla de evaluación por áreas (Fitness, Recuperación, Progresión aeróbica, Durabilidad, Control IF, Riesgo), nota resumen |
| 2 | PMC dual | Gráfico de dos subplots: CTL+ATL (líneas, subplot superior) + TSB (barras verdes/rojas, subplot inferior); mini-dashboard de 4 stat cards |
| 3 | Análisis CTL/ATL/TSB | Tabla de métricas actuales vs rango ideal, tabla de tendencia 4 semanas, gráfico de carga semanal (TSS) |
| 4 | Durabilidad y actividades | Top 10 sesiones por duración, scatter duración vs kJ (coloreado por IF), tabla de sesiones con IF >0.85 y duración >2h |
| 5 | Riesgo y recuperación | Tabla de indicadores de sobreentrenamiento, banner de nivel de riesgo, historial TSB con zona de peligro (<−25), gráfico HRV + FC reposo (doble eje) |
| 6 | Progresión aeróbica | Tabla EF mensual (Efficiency Factor = NP/FC), gráfico de barras EF por mes con línea de tendencia, interpretación |
| 7 | Recomendaciones | Lista generada dinámicamente basada en TSB, HRV, FC reposo, IF y EF actuales; tabla histórica de los últimos 30 registros diarios |

**Funciones de scoring (automáticas):**

| Función | Métrica evaluada | Resultado |
|---|---|---|
| `_score_ctl(ctl)` | CTL numérico | Nota x/10 + texto |
| `_score_recovery(tsb, hrv, rhr)` | TSB + HRV + FC reposo | Nota x/10 combinada |
| `_score_aerobic(ef_monthly)` | Variación porcentual del EF | Nota x/10 + delta % |
| `_score_overtraining(tsb_history)` | Días con TSB <−25 | Nivel BAJO / BAJO-MOD / MODERADO / ALTO |

**Gráficas generadas:**

| Función | Tipo | Descripción |
|---|---|---|
| `_chart_pmc_dual` | 2 subplots | CTL/ATL (líneas) encima, TSB (barras verde/rojo) debajo |
| `_chart_weekly_tss` | BarChart | TSS por semana con línea de media y límite de 700 |
| `_chart_hrv_rhr` | LineChart doble eje | HRV (ms, morado) + FC reposo (bpm, rojo) |
| `_chart_ef_monthly` | BarChart + trendline | EF por mes con línea de regresión lineal |
| `_chart_tsb_danger` | Area chart | TSB con relleno rojo en zona <−25 y verde en zona óptima |
| `_chart_durability` | Scatter | Duración (h) vs kJ, puntos coloreados por IF |

### Informe completo de actividad / entrenamiento (`workout_analysis.py`)

El PDF de analisis completo incorpora ahora dos graficas extra de curva de potencia de la actividad:
- actividad vs mejores valores de los ultimos `90` dias
- actividad vs mejores valores de los ultimos `365` dias

En ambas comparativas se pinta un area roja cuando la potencia de la actividad iguala la referencia historica para esa duracion.

### Informe 4 — Sueño y recuperación (`sleep_report.py`)

**Dominio:** Sleep (`sleep_records`)
**Parámetro:** `days` (7–365, por defecto 30)

Contenido:
- **Stat cards**: sueño total medio, profundo medio, REM medio, Sleep Score medio, noches registradas
- **Stat cards última noche**: fecha, total, profundo, REM, score
- **Gráfica de fases apiladas**: barras apiladas deep/REM/light por noche + línea de Sleep Score en eje Y derecho
- **Gráfica de tendencia del Sleep Score**: área + línea con referencias en 50 y 70
- **Nota interpretativa**: guía de puntuaciones y fases
- **Tabla por noche**: hasta 40 noches con total, profundo, REM, score, FC media, SpO2

### Informe 5 — Seguimiento y peso (`wellness_report.py`)

**Dominio:** Wellness (`weight_entries`, `wellness_entries`, `wellness_config`)
**Parámetro:** `days` (7–365, por defecto 30)

Contenido:
- **Sección Peso**:
  - Stat cards: peso actual, mínimo, máximo, media, variación del período
  - Gráfica de evolución del peso con línea de tendencia
- **Sección Encuesta**:
  - Stat cards con media por campo (hasta 5)
  - Gráfica multi-línea de puntuaciones por campo
  - Tabla historial (hasta 30 entradas)

### Informe 6 — Curva de potencia (`power_curve_report.py`)

**Dominio:** Actividades + streams (`activity_records`, `activity_streams`)
**Parámetro:** `days` (7–3650, por defecto 90)

Contenido:
- **Stat cards**: pico actual, pico previo, delta y media de la curva
- **Gráfica de curva de potencia**: mejor potencia media por duración para `1s 5s 15s 30s 1m 3m 5m 8m 10m 12m 15m 20m 25m 30m 40m 60m 90m 120m 180m`
- **Comparación automática**: periodo actual vs periodo inmediatamente anterior de igual duración
- **Tabla por duración**: potencia actual, previa y diferencia en vatios

---

## 4. Endpoints

Prefijo: `/api/v1/reports`.

### Generación de PDF (devuelven `application/pdf`)

| Endpoint | Auth | Descripción |
|---|---|---|
| `GET /reports/training/overview?days=90` | Cualquier rol | Resumen de entrenamiento propio |
| `GET /reports/training/activity/{id}` | Cualquier rol | Detalle de actividad propia |
| `GET /reports/form/fitness?days=90` | Cualquier rol | Estado de forma propio |
| `GET /reports/form/power-curve?days=90` | Cualquier rol | Curva de potencia propia |
| `GET /reports/sleep?days=30` | Cualquier rol | Informe de sueño propio |
| `GET /reports/wellness?days=30` | Cualquier rol | Seguimiento y peso propio |
| `GET /reports/training/overview/{user_id}` | `admin` | Resumen entrenamiento de atleta |
| `GET /reports/training/activity/{user_id}/{id}` | `admin` | Detalle actividad de atleta |
| `GET /reports/form/fitness/{user_id}` | `admin` | Estado de forma de atleta |
| `GET /reports/form/power-curve/{user_id}` | `admin` | Curva de potencia de atleta |
| `GET /reports/sleep/{user_id}` | `admin` | Sueño de atleta |
| `GET /reports/wellness/{user_id}` | `admin` | Seguimiento de atleta |

Todos los endpoints de generación devuelven `application/pdf` con cabecera `Content-Disposition: attachment`. Cada llamada registra automáticamente una fila en `report_log`.

> **Nota:** El nombre del fichero en `Content-Disposition` lo decide el servidor, pero el frontend lo sobreescribe siempre con el nombre calculado por el hook (ver [Sección 5](#5-frontend)). El nombre definitivo del fichero descargado es siempre el generado por el hook.

### Historial de informes (devuelven JSON)

| Endpoint | Auth | Descripción |
|---|---|---|
| `GET /reports/history` | Cualquier rol | Últimos 50 informes generados por el usuario autenticado |
| `GET /reports/history/{user_id}` | `admin` | Últimos 50 informes de un atleta |

**Respuesta de historial (`200`):**
```json
{
  "data": [
    {
      "id": 12,
      "report_type": "training_overview",
      "period_days": 90,
      "activity_id": null,
      "generated_at": "2026-05-18T10:30:00+00:00"
    }
  ]
}
```

`report_type` puede ser: `training_overview`, `activity_detail`, `fitness`, `fitness_visual`, `power_curve`, `sleep`, `wellness`, `workout_analysis`.

---

## 5. Frontend

### Hook compartido

`frontend/src/modules/reports/hooks/useReports.ts`

Exporta un hook por tipo de informe. Cada hook devuelve `{ download, isLoading, error }`.
La función `download()` llama al endpoint y dispara la descarga directamente en el navegador sin navegación.

#### Convención de nombres de fichero

**Todos los PDFs incluyen la fecha y hora exacta de descarga** en el nombre del fichero, con el formato:

```
{base_descriptivo}_{YYYYMMDD}_{HHmm}.pdf
```

El timestamp se genera en el momento en que el usuario pulsa "Descargar" (no en el render del componente), por lo que descargar el mismo informe dos veces siempre produce ficheros con nombres distintos y ninguno sobreescribe al otro. Tampoco es necesario renombrar el fichero para identificar cuándo se generó.

Ejemplos de nombres generados:
- `training_overview_90d_20260524_1432.pdf`
- `forma_u12_60d_20260524_0910.pdf`
- `Salida_por_el_puerto_20260524_1547.pdf`  ← informe de actividad con nombre real
- `sueno_30d_20260524_2201.pdf`

Los informes de actividad además incorporan el **nombre real de la actividad** (sanitizado: sin acentos, sin caracteres especiales, espacios convertidos a `_`, máximo 60 caracteres) en lugar de un ID numérico.

#### Tabla de hooks

| Hook | Parámetros | Nombre de fichero generado |
|---|---|---|
| `useTrainingOverviewReport(days?)` | `days` (default 90) | `training_overview_{days}d_{stamp}.pdf` |
| `useActivityDetailReport(activityId, activityName?)` | `activityId`, nombre opcional | `{nombre_actividad}_{stamp}.pdf` |
| `useAthleteActivityDetailReport(userId, activityId, activityName?)` | Admin | `{nombre_actividad}_{stamp}.pdf` |
| `useFitnessReport(days?)` | `days` (default 90) | `forma_{days}d_{stamp}.pdf` |
| `useSleepReport(days?)` | `days` (default 30) | `sueno_{days}d_{stamp}.pdf` |
| `useWellnessReport(days?)` | `days` (default 30) | `seguimiento_{days}d_{stamp}.pdf` |
| `useAthleteTrainingOverviewReport(userId, days?)` | Admin | `training_overview_u{uid}_{days}d_{stamp}.pdf` |
| `useAthleteFitnessReport(userId, days?)` | Admin | `forma_u{uid}_{days}d_{stamp}.pdf` |
| `useAthleteSleepReport(userId, days?)` | Admin | `sueno_u{uid}_{days}d_{stamp}.pdf` |
| `useAthleteWellnessReport(userId, days?)` | Admin | `seguimiento_u{uid}_{days}d_{stamp}.pdf` |

### Página de informes (`ReportsPage`)

`frontend/src/modules/reports/pages/ReportsPage.tsx`

Página centralizada accesible desde `/reports` con todas las tarjetas de descarga en un grid. Los admins ven adicionalmente un selector de atleta para generar informes en nombre de cualquier usuario.

**Tarjetas disponibles:**

| Tarjeta | Hook usado | Selector de período |
|---|---|---|
| Resumen de entrenamiento | `useTrainingOverviewReport` / `useAthleteTrainingOverviewReport` | 7–365 días |
| Estado de forma (PMC) | `useFitnessReport` / `useAthleteFitnessReport` | 7–365 días |
| Sueño y recuperación | `useSleepReport` / `useAthleteSleepReport` | 7–90 días |
| Seguimiento y peso | `useWellnessReport` / `useAthleteWellnessReport` | 7–90 días |
| **Informe de actividad** | `useActivityDetailReport` / `useAthleteActivityDetailReport` | Selector de actividad |

#### Tarjeta "Informe de actividad"

La tarjeta de actividad funciona en dos estados para no ocupar espacio visual permanentemente:

**Estado colapsado** (por defecto):
- Muestra un botón con el texto "Seleccionar actividad…" o el nombre de la actividad ya elegida (con ✓)
- Botón "Descargar PDF" habilitado solo si hay una actividad seleccionada

**Estado expandido** (al hacer clic en el botón):
- **Selector de fecha** (`<input type="date">`): filtra la lista para mostrar únicamente las actividades del día elegido. Si se deja vacío, muestra las actividades de los últimos 30 días
- **Buscador de texto**: filtra por nombre dentro de los resultados del selector de fecha
- **Lista scrollable** (máx. 200px): muestra nombre, tipo, duración, potencia media y fecha de cada actividad
- Al hacer clic en una actividad, el picker se colapsa y la actividad queda seleccionada

### Botones de descarga en páginas de dominio

Cada página de dominio también tiene su propio botón PDF integrado:

| Página | Hook usado | `days` |
|---|---|---|
| `TrainingPage` | `useTrainingOverviewReport` / `useAthleteTrainingOverviewReport` | según `DateRange` |
| `ActivityDetailPage` | `useActivityDetailReport(id, activity.name)` | — |
| `FitnessPage` | `useFitnessReport` | según selector de período |
| `SleepPage` | `useSleepReport` | según selector de período |
| `WellnessPage` | `useWellnessReport` | 30 |

`ActivityDetailPage` pasa el nombre real de la actividad al hook para que el fichero descargado lleve ese nombre en lugar de un ID numérico.

---

## 6. Diseño visual

Los PDFs usan A4 vertical con márgenes de 15 mm y tipografía Helvetica (incluida en fpdf2, soporta caracteres Latin-1 con acentos españoles).

**Paleta de colores:**

| Uso | Hex | RGB |
|---|---|---|
| Primario (azul) | `#1E40AF` | (30, 64, 175) |
| Teal | `#0D9488` | (13, 148, 136) |
| Ámbar | `#D97706` | (217, 119, 6) |
| Verde | `#059669` | (5, 150, 105) |
| Rojo | `#DC2626` | (220, 38, 38) |
| Texto | `#1E293B` | (30, 41, 59) |
| Muted | `#64748B` | (100, 116, 139) |
| Fondo sección | `#F1F5F9` | (241, 245, 249) |

**Estructura de cada página:**
- Cabecera: nombre de la plataforma, línea azul, título del informe, usuario · período
- Pie: fecha de generación (izq.) · número de página (dcha.)
- Stat cards: fila horizontal de tarjetas con fondo gris claro
- Section headers: barra azul a la izquierda + título en negrita
- Tablas: cabecera azul con texto blanco, filas alternas blanco/#F1F5F9

**Dependencias Python añadidas:**
```
fpdf2==2.7.9
matplotlib==3.9.4
numpy==2.2.5
```

---

## 7. Modelo ReportLog

Tabla `report_log` — migración `0010`.

```python
class ReportLog(Base):
    __tablename__ = "report_log"

    id:           int           # PK
    user_id:      int           # FK → users.id (ON DELETE CASCADE)
    generated_by: int | None    # FK → users.id (ON DELETE SET NULL) — quién lo generó (puede ser admin ≠ atleta)
    report_type:  str           # "training_overview" | "activity_detail" | "fitness" | "sleep" | "wellness"
    period_days:  int | None    # días del período; NULL para activity_detail
    activity_id:  int | None    # ID de actividad; solo para report_type="activity_detail"
    generated_at: datetime      # server_default=now(), timezone-aware
```

**Repository (`repository.py`):**

| Función | Descripción |
|---|---|
| `log_report(db, user_id, generated_by, report_type, period_days?, activity_id?)` | Inserta una fila y hace `flush()` (el commit lo hace el router) |
| `list_report_logs(db, user_id, limit=50)` | Devuelve los últimas `limit` filas de un atleta, ordenadas por `generated_at desc` |

**Nota de integración con Alembic:** `app.modules.reports.models` debe estar importado en `backend/alembic/env.py` para que la autogeneración de migraciones detecte el modelo. Ya está añadido.
