# Módulo: Form (Estado de forma)

Métricas diarias de **fitness, fatiga y forma**: CTL (Chronic Training Load), ATL (Acute Training Load), TSB (Training Stress Balance), HRV (Heart Rate Variability) y FC en reposo. Los datos proceden de integraciones externas (principalmente Intervals.icu; algunos campos como `resting_hr` también desde Garmin cuando está conectado).

> Este módulo fue extraído del antiguo `integrations` en el refactor del sprint 8 para que el dominio "forma" tenga su propio router, service y página dedicada.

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

CTL/ATL/TSB son las tres métricas centrales del modelo PMC (Performance Management Chart) que se usan para guiar la planificación de entrenamiento:

| Métrica | Significado | Dirección |
|---|---|---|
| **CTL** | Fitness (carga crónica, ~42 días) | Más alto → mejor estado |
| **ATL** | Fatiga (carga aguda, ~7 días) | Más alto → más cansancio |
| **TSB** | Forma = CTL − ATL | > 5 = fresco · −5..−20 = neutro · < −20 = sobreentrenado |
| **HRV** | Variabilidad cardíaca (ms) | Más alto → mejor recuperación |
| **FC reposo** | Frecuencia cardíaca en reposo (bpm) | Más bajo → mejor recuperación |

Estas métricas se almacenan y se exponen como:

- **Summary** (resumen) — últimos valores + medias móviles 7d para HRV y FC reposo. Pensado para los stat cards.
- **Timeline** (serie temporal) — array diario ordenado, para construir gráficos.
- **Power Curve** (curva de potencia) — mejor potencia media en W para 1, 3, 5, 12 y 20 minutos. Calculada sobre `activity_streams` con ventana deslizante.

---

## 2. Arquitectura del módulo

```
backend/app/modules/form/
├── __init__.py
├── models.py       — FormRecord (table: wellness_records, conservada por compat)
├── schemas.py      — FormPoint, FormSummary
├── repository.py   — upsert_form_record, list_form_records, list_form_records_since
├── service.py      — list_timeline, get_summary, get_power_curve (rolling mean sobre streams)
└── router.py       — 6 endpoints bajo /form
```

```
frontend/src/modules/form/
├── types.ts
├── hooks/
│   └── useForm.ts   — useFormSummary, useFormTimeline, usePowerCurve, useAthletePowerCurve, useAthleteFormTimeline
└── pages/
    └── FitnessPage.tsx   — /fitness (página de estado de forma)
```

**Decisión de naming:** El modelo Python se llama `FormRecord` y vive en el módulo `form`, pero el `__tablename__` sigue siendo `wellness_records` para no romper datos existentes ni el código de sincronización de Garmin (que el usuario pidió no tocar). Las migraciones futuras pueden renombrar la tabla cuando sea conveniente.

---

## 3. Modelos de base de datos

### `wellness_records` (modelo `FormRecord`)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `user_id` | int FK(users) | CASCADE |
| `date` | date | |
| `source` | varchar(50) | `intervals_icu` · `garmin` |
| `ctl` | numeric(8,4) nullable | |
| `atl` | numeric(8,4) nullable | |
| `tsb` | numeric(8,4) nullable | |
| `hrv` | numeric(8,4) nullable | ms |
| `resting_hr` | int nullable | bpm |
| `synced_at` | timestamptz | Auto |
| Unique | `(user_id, date, source)` | |

---

## 4. Endpoints

Prefijo: `/api/v1/form`. Ver detalle en [`docs/api-reference.md`](../api-reference.md).

| Endpoint | Auth | Notas |
|---|---|---|
| `GET /form/summary` | Cualquier rol | Latest values + medias móviles 7d (HRV, RHR) |
| `GET /form/timeline?days=N` | Cualquier rol | Serie diaria desc. `days` opcional (1–3650). Sin `days` → todo el histórico |
| `GET /form/power-curve` | Cualquier rol | Devuelve `curve` + `ppu` (modelo v2) para la curva de potencia |
| `GET /form/{user_id}/summary` | `admin` | |
| `GET /form/{user_id}/timeline?days=N` | `admin` | |
| `GET /form/{user_id}/power-curve` | `admin` | Igual que el endpoint propio, incluyendo `ppu` |

**Storage ilimitado:** El backend no limita cuántos días se almacenan. El query param `days` solo limita lo devuelto en la respuesta.

---

## 5. Frontend

### Rutas

| Ruta | Componente | Acceso |
|---|---|---|
| `/fitness` | `FitnessPage` | Cualquier rol autenticado |

### `FitnessPage` (`/fitness`)

- **Stat cards (5)** — CTL · ATL · TSB · HRV · FC reposo (último valor)
- **Línea de medias móviles 7d** — HRV y FC reposo, debajo de los stat cards
- **Gráfico 1 — Tendencias** — `LineChart` multi-métrica con:
  - **Vistas rápidas**: botones [PMC] [Carga] [Recuperación] que preconfiguran las métricas visibles de un clic:
    - *PMC* → CTL + ATL + TSB (vista por defecto)
    - *Carga* → CTL + ATL superpuestos (fitness vs fatiga)
    - *Recuperación* → HRV + FC reposo (doble eje)
  - **Toggle individual de métricas**: chips de color para afinar la selección manualmente
  - **Selector de período**: 30d · 60d · 90d · 180d · Todo
  - HRV y RHR usan eje Y derecho (ms / bpm); el eje izquierdo se oculta automáticamente cuando solo hay métricas de eje derecho
  - TSB se renderiza con línea discontinua; referencia en `y = 0`
- **Gráfico 2 — Forma (TSB)** — `BarChart` donde cada barra representa un día; verde cuando `TSB ≥ 0` (fresco) y rojo cuando `TSB < 0` (fatigado). Líneas de referencia en +5 (zona óptima) y −20 (zona de alerta). Usa `Cell` de Recharts para colorear individualmente.
- **Curva de potencia** — widget comparativo con línea principal y comparativa opcional. Ahora incorpora **PPU** (primer umbral de potencia) como punto de referencia sobre la curva, con guía horizontal/vertical y resumen interpretativo. El PPU se estima en backend con un modelo híbrido v2 basado en la caída del exceso de potencia sobre FTP.

Ambos gráficos de forma comparten el mismo selector de período.

### Hooks (`useForm.ts`)

| Hook | Descripción |
|---|---|
| `useFormSummary()` | Latest + medias 7d |
| `useFormTimeline(days?)` | Serie diaria del usuario autenticado |
| `usePowerCurve()` | Curva de potencia del usuario autenticado |
| `useAthleteFormSummary(userId)` | Resumen de un atleta (admin) |
| `useAthleteFormTimeline(userId, days?)` | Serie diaria de un atleta (admin) |
| `useAthletePowerCurve(userId)` | Curva de potencia de un atleta (admin) |

---

## 6. Notas sobre el flujo de datos

- Los datos los **escribe** el código de sincronización de Intervals.icu (y Garmin para `resting_hr`) llamando a `app.modules.form.repository.upsert_form_record(...)`. El sync sigue viviendo en `app.modules.integrations` por simplicidad — solo se cambió la ubicación del modelo y los endpoints de lectura.
- La capa de compatibilidad `app.modules.integrations.repository.upsert_wellness(...)` delega en `upsert_form_record` para no tocar el código de sync existente.

---

## 7. Widgets del dashboard

Los elementos visuales de este módulo están implementados como widgets reutilizables. Ver la guía completa en [`docs/frontend-widgets.md`](../frontend-widgets.md).

| Widget ID | Archivo | Descripción |
|---|---|---|
| `form-trends` | `FormTrendsWidget.tsx` | Stat cards (CTL/ATL/TSB/HRV/RHR) + gráfico multi-métrica con presets y selector de período. Widget principal de Forma en el dashboard. |
| `form-tsb` | `FormTSBWidget.tsx` | Barras verde/rojo de TSB día a día con referencia de zona óptima (+5 a -20). |
| `power-curve` | `PowerCurveWidget.tsx` | Curva comparativa de potencia-duración + marcador PPU v2 + tabla de valores. |

`FitnessPage` usa `FormTrendsWidget` y `FormTSBWidget` con el período controlado desde la página (un único selector compartido en la cabecera); `PowerCurveWidget` es independiente. En el dashboard, cada widget gestiona su propio período.
