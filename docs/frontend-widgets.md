# Sistema de Widgets del Dashboard

## Qué es un widget

Un **widget** es un componente React reutilizable, autocontenido (fetcha sus propios datos) y registrado en el catálogo global. Una vez registrado, el usuario puede añadirlo, quitarlo y reordenarlo en su dashboard personal sin ningún cambio de código.

Cada elemento visual relevante de cada sección —una gráfica, un formulario, una tabla— debe existir como widget. Esto garantiza que la información pueda aparecer tanto en su sección de origen como en el dashboard configurable de cualquier usuario.

---

## Estructura de archivos

```
frontend/src/modules/dashboard/
├── widgets/                        ← todos los widgets del sistema
│   ├── FormTrendsWidget.tsx        (Forma)
│   ├── FormTSBWidget.tsx           (Forma)
│   ├── PowerCurveWidget.tsx        (Forma)
│   ├── WeeklyLoadWidget.tsx        (Entrenamiento)
│   ├── ZoneDistributionWidget.tsx  (Entrenamiento)
│   ├── RecentActivitiesWidget.tsx  (Entrenamiento)
│   ├── SleepNightsWidget.tsx       (Sueño)
│   ├── SleepSummaryWidget.tsx      (Sueño)
│   ├── SleepPhasesWidget.tsx       (Sueño — también exporta SleepTotalHoursWidget)
│   ├── WellnessSurveyWidget.tsx    (Seguimiento)
│   ├── TrainingCommentsWidget.tsx  (Seguimiento)
│   ├── PerformanceFactorsWidget.tsx(Seguimiento)
│   ├── WeightWidget.tsx            (Seguimiento)
│   └── StressTestsWidget.tsx       (Tests de esfuerzo)
├── widgetRegistry.tsx              ← catálogo global de widgets
├── useDashboardConfig.ts           ← configuración por usuario (localStorage)
├── modules/                        ← módulos legacy del dashboard (no tocar)
│   ├── ActivitiesModule.tsx
│   └── SleepModule.tsx
└── pages/
    └── DashboardPage.tsx           ← dashboard configurable
```

---

## Cómo crear un widget nuevo

### 1. Crear el componente en `widgets/`

Archivo: `frontend/src/modules/dashboard/widgets/MiNuevoWidget.tsx`

Reglas obligatorias:
- **Autocontenido**: el widget fetcha sus propios datos con sus propios hooks. No recibe datos como props.
- **Props opcionales de control**: si la página de origen necesita sincronizar el período con otros widgets, acepta props opcionales `period`/`days` + `onPeriodChange`/`onDaysChange`. Cuando no se pasan, el widget gestiona su propio estado (modo standalone para el dashboard).
- **Maneja sus propios estados**: loading, empty state, error.
- **Se envuelve en `<Card>`**: el widget renderiza su propio Card de shadcn/ui. El dashboard nunca añade un wrapper extra.

```tsx
// Patrón de widget con período opcional
interface Props {
  period?: number;
  onPeriodChange?: (p: number) => void;
}

export default function MiNuevoWidget({ period: propPeriod, onPeriodChange }: Props = {}) {
  const [internalPeriod, setInternalPeriod] = useState(30);
  const period = propPeriod ?? internalPeriod;
  const setPeriod = onPeriodChange ?? setInternalPeriod;
  const standalone = propPeriod === undefined; // true en dashboard, false en página de sección

  const { data, isLoading } = useMiHook(period);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Mi Widget</CardTitle>
          {standalone && <PeriodSelector value={period} onChange={setPeriod} />}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-4">Cargando…</p>
        ) : !data ? (
          <p className="text-sm text-muted-foreground py-4">Sin datos.</p>
        ) : (
          <>{/* contenido */}</>
        )}
      </CardContent>
    </Card>
  );
}
```

### 2. Registrar el widget en `widgetRegistry.tsx`

Añadir una entrada al array `WIDGET_REGISTRY`:

```tsx
// En: frontend/src/modules/dashboard/widgetRegistry.tsx

import MiNuevoWidget from "./widgets/MiNuevoWidget";

export const WIDGET_REGISTRY: WidgetDef[] = [
  // ...widgets existentes...

  {
    id: "mi-nuevo-widget",           // identificador único, kebab-case
    label: "Mi Nuevo Widget",        // nombre legible para el usuario
    description: "Descripción corta visible en el panel de añadir widgets",
    section: "training",             // sección a la que pertenece (ver WIDGET_SECTIONS)
    sectionLabel: "Entrenamiento",   // etiqueta legible de la sección
    defaultSize: "half",             // "full" (anchura completa) o "half" (media columna)
    component: MiNuevoWidget,
  },
];
```

Secciones disponibles: `"form"` · `"training"` · `"sleep"` · `"seguimiento"` · `"stress-tests"`

Si el nuevo módulo introduce una sección nueva, añadir también su entrada en `WIDGET_SECTIONS`:

```tsx
export const WIDGET_SECTIONS = [
  { key: "form",         label: "Forma" },
  { key: "training",     label: "Entrenamiento" },
  { key: "sleep",        label: "Sueño" },
  { key: "seguimiento",  label: "Seguimiento" },
  { key: "stress-tests", label: "Tests de esfuerzo" },
  { key: "mi-seccion",   label: "Mi Sección" },   // ← nueva sección
] as const;
```

Con este paso el widget aparece automáticamente en el panel "Añadir widgets" del dashboard de todos los usuarios.

### 3. Usar el widget en la página de sección

La página de sección importa el widget y lo renderiza. Si necesita sincronizar el período con otros widgets de la misma página, gestiona el estado del período a nivel de página y lo pasa como prop:

```tsx
// En: frontend/src/modules/mi-modulo/pages/MiPaginaPage.tsx

import MiNuevoWidget from "@/modules/dashboard/widgets/MiNuevoWidget";

export default function MiPaginaPage() {
  const [period, setPeriod] = useState(30);

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h2>Mi Módulo</h2>
        <PeriodSelector value={period} onChange={setPeriod} />
      </header>

      {/* El widget usa el período de la página; no muestra su propio selector */}
      <MiNuevoWidget period={period} onPeriodChange={setPeriod} />

      {/* Otros widgets de la misma página, también sincronizados */}
      <OtroWidgetRelacionado period={period} onPeriodChange={setPeriod} />
    </div>
  );
}
```

---

## Cómo funciona la configuración por usuario

`useDashboardConfig(userId)` gestiona la configuración de widgets de cada usuario de forma independiente:

- **Almacenamiento**: `localStorage` del navegador, clave `dashboard-config-v1-{userId}`.
- **Formato**: `{ widgets: [{ id: string, size: "full" | "half" }] }`.
- **Config por defecto** (primera vez o tras restablecer):
  ```ts
  { widgets: [
    { id: "form-trends",        size: "full" },
    { id: "recent-activities",  size: "half" },
    { id: "sleep-7nights",      size: "half" },
  ]}
  ```
- **Operaciones disponibles**: `addWidget`, `removeWidget`, `toggleSize`, `moveWidget`, `resetConfig`.

El frontend lo consume todo, el backend no interviene. Cambiar la configuración no genera ninguna llamada a la API.

---

## Catálogo de widgets actuales

| ID | Label | Sección | Tamaño por defecto | Fuente de datos |
|---|---|---|---|---|
| `form-trends` | Tendencias (PMC) | Forma | full | `useFormSummary` + `useFormTimeline` |
| `form-tsb` | Forma (TSB) | Forma | half | `useFormTimeline` |
| `power-curve` | Curva de potencia | Forma | half | `usePowerCurve` |
| `weekly-load` | Carga semanal | Entrenamiento | half | `useTrainingSummary` |
| `zone-distribution` | Distribución por zonas | Entrenamiento | half | `useTrainingActivities` |
| `recent-activities` | Actividades recientes | Entrenamiento | half | `useMyActivities` |
| `sleep-7nights` | Sueño (7 noches) | Sueño | half | `useSleepTimeline` |
| `sleep-summary` | Resumen de sueño | Sueño | half | `useSleepSummary` |
| `sleep-phases` | Fases de sueño | Sueño | full | `useSleepTimeline` |
| `sleep-hours` | Horas de sueño | Sueño | half | `useSleepTimeline` |
| `wellness-survey` | Encuesta diaria | Seguimiento | half | `useTodayWellness` + `useWellnessConfig` |
| `training-comments` | Comentarios de entrenamiento | Seguimiento | half | `useMyTrainingComments` |
| `performance-factors` | Factores de rendimiento | Seguimiento | half | `useMyPerformanceFactors` |
| `weight` | Peso corporal | Seguimiento | half | `useMyWeight` |
| `stress-tests` | Tests de esfuerzo | Tests de esfuerzo | half | `useMyStressTests` |

---

## Layout del dashboard

El dashboard usa un grid de 2 columnas en escritorio (`lg:grid-cols-2`) y 1 columna en móvil:

- `size: "full"` → `lg:col-span-2` (ocupa toda la fila)
- `size: "half"` → `lg:col-span-1` (ocupa media fila; dos widgets half llenan una fila)

El usuario puede cambiar el tamaño de cada widget en el modo edición. El sistema siempre produce un layout válido independientemente de la combinación de tamaños.

---

## Modo edición del dashboard

El usuario activa el modo edición con el botón **"Personalizar"** (esquina superior derecha del dashboard). En ese modo:

- Cada widget muestra un borde azul y los controles ↑ ↓ (mover) y ✕ (eliminar).
- Un botón en la esquina inferior izquierda de cada widget alterna entre "Completo" y "Mitad".
- Al final del grid aparece el panel **"Añadir widgets"**, agrupado por sección, con los widgets que aún no están en el dashboard.
- El botón **"Restablecer"** (junto a "Listo") vuelve a la configuración por defecto tras confirmación.

Todos los cambios se guardan automáticamente en `localStorage` en tiempo real.

---

## Regla general para nuevos sprints

> Cada elemento visual nuevo que se cree en cualquier sección del frontend **debe implementarse como un widget** siguiendo los tres pasos de esta guía: crear el componente, registrarlo en `widgetRegistry.tsx`, y usarlo desde la página de sección. Esto garantiza que el dashboard permanezca actualizado sin trabajo adicional.
