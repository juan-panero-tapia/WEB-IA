import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { WidgetSize } from "./useDashboardConfig";

const FormTrendsWidget = lazy(() => import("./widgets/FormTrendsWidget"));
const FormTSBWidget = lazy(() => import("./widgets/FormTSBWidget"));
const PowerCurveWidget = lazy(() => import("./widgets/PowerCurveWidget"));
const WeeklyLoadWidget = lazy(() => import("./widgets/WeeklyLoadWidget"));
const ZoneDistributionWidget = lazy(() => import("./widgets/ZoneDistributionWidget"));
const RecentActivitiesWidget = lazy(() => import("./widgets/RecentActivitiesWidget"));
const TrainingActivitiesWidget = lazy(() => import("./widgets/TrainingActivitiesWidget"));
const CalendarioWidget = lazy(() => import("./widgets/CalendarioWidget"));
const SleepNightsWidget = lazy(() => import("./widgets/SleepNightsWidget"));
const SleepSummaryWidget = lazy(() => import("./widgets/SleepSummaryWidget"));
const SleepPhasesWidget = lazy(() => import("./widgets/SleepPhasesWidget"));
const SleepTotalHoursWidget = lazy(() => import("./widgets/SleepPhasesWidget").then((mod) => ({ default: mod.SleepTotalHoursWidget })));
const SleepTableWidget = lazy(() => import("./widgets/SleepDetailWidget").then((mod) => ({ default: mod.SleepTableWidget })));
const SleepHrvWidget = lazy(() => import("./widgets/SleepDetailWidget").then((mod) => ({ default: mod.SleepHrvWidget })));
const WellnessSurveyWidget = lazy(() => import("./widgets/WellnessSurveyWidget"));
const TrainingCommentsWidget = lazy(() => import("./widgets/TrainingCommentsWidget"));
const PerformanceFactorsWidget = lazy(() => import("./widgets/PerformanceFactorsWidget"));
const WeightWidget = lazy(() => import("./widgets/WeightWidget"));
const HistoricalVolumeWidget = lazy(() => import("./widgets/HistoricalVolumeWidget"));
const MeasurementsWidget = lazy(() => import("./widgets/MeasurementsWidget"));
const AiReportsWidget = lazy(() => import("./widgets/AiReportsWidget"));
const PmcHrvWidget = lazy(() => import("./widgets/PmcHrvWidget"));
const CriticalPowerWidget = lazy(() => import("./widgets/CriticalPowerWidget"));
const EvaluationWidget = lazy(() => import("./widgets/EvaluationWidget"));
const CoachReadingWidget = lazy(() => import("./widgets/CoachReadingWidget"));
const ActivityEvaluationWidget = lazy(() => import("./widgets/ActivityEvaluationWidget"));
const RecordsWidget = lazy(() => import("./widgets/RecordsWidget"));
const PedalingWidget = lazy(() => import("./widgets/PedalingWidget"));
const RunningDynamicsWidget = lazy(() => import("./widgets/RunningDynamicsWidget"));
const YearProgressionsWidget = lazy(() => import("./widgets/YearProgressionsWidget"));

export interface WidgetDef {
  id: string;
  label: string;
  description: string;
  section: string;
  sectionLabel: string;
  defaultSize: WidgetSize;
  component: ComponentType | LazyExoticComponent<ComponentType>;
}

export const WIDGET_REGISTRY: WidgetDef[] = [
  // ── Forma ──────────────────────────────────────────────────────────────────────
  {
    id: "pmc-hrv",
    label: "PMC + HRV",
    description: "Performance Management Chart con CTL/ATL/TSB + HRV con medias y zonas de frescura/fatiga coloreadas",
    section: "form",
    sectionLabel: "Forma",
    defaultSize: "full",
    component: PmcHrvWidget,
  },
  {
    id: "critical-power",
    label: "Critical Power",
    description: "CP y W' calculados con tus mejores esfuerzos de 3, 5, 12 y 20 min en el periodo seleccionado",
    section: "form",
    sectionLabel: "Forma",
    defaultSize: "half",
    component: CriticalPowerWidget,
  },
  {
    id: "form-trends",
    label: "Tendencias (PMC)",
    description: "CTL, ATL, TSB, HRV y FC reposo con selector de período y presets",
    section: "form",
    sectionLabel: "Forma",
    defaultSize: "full",
    component: FormTrendsWidget,
  },
  {
    id: "form-tsb",
    label: "Forma (TSB)",
    description: "Barras verde/rojo de Training Stress Balance día a día",
    section: "form",
    sectionLabel: "Forma",
    defaultSize: "half",
    component: FormTSBWidget,
  },
  {
    id: "power-curve",
    label: "Curva de potencia",
    description: "Curva MMP con comparacion por periodos o por actividad",
    section: "form",
    sectionLabel: "Forma",
    defaultSize: "full",
    component: PowerCurveWidget,
  },

  // ── Entrenamiento ──────────────────────────────────────────────────────────────
  {
    id: "weekly-load",
    label: "Carga semanal",
    description: "TSS, distancia u horas de entrenamiento por semana",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "half",
    component: WeeklyLoadWidget,
  },
  {
    id: "zone-distribution",
    label: "Distribución por zonas",
    description: "Tiempo en cada zona de intensidad basado en IF",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "half",
    component: ZoneDistributionWidget,
  },
  {
    id: "recent-activities",
    label: "Actividades recientes",
    description: "Tabla de las últimas actividades con distancia, duración y TSS",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "half",
    component: RecentActivitiesWidget,
  },
  {
    id: "training-activities",
    label: "Actividades de entrenamiento",
    description: "Lista paginada de actividades con filtro de fechas, detalle, exportación y borrado",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "full",
    component: TrainingActivitiesWidget,
  },
  {
    id: "calendario",
    label: "Calendario",
    description: "Próximos entrenamientos de Garmin + actividades recientes con sincronización y borrado",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "full",
    component: CalendarioWidget,
  },
  {
    id: "evaluation",
    label: "Evaluación",
    description: "Comparativa diaria de TSS, IF, EF y HRV frente al RPE (1-10) y la sensación (1-5) del deportista, con la encuesta diaria",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "full",
    component: EvaluationWidget,
  },
  {
    id: "coach-reading",
    label: "Lectura del coach",
    description: "Análisis con IA de la última sesión: calidad de ejecución, récords y fatiga, con la decisión del entrenador",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "full",
    component: CoachReadingWidget,
  },
  {
    id: "activity-evaluation",
    label: "Evaluación relativa",
    description: "Compara la última actividad con tu historial: ranking, récords y mejores potencias por ventana",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "full",
    component: ActivityEvaluationWidget,
  },
  {
    id: "records",
    label: "Récords y mejores marcas",
    description: "Mejor potencia y mejor tiempo por ventana: récord absoluto frente al periodo seleccionado",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "full",
    component: RecordsWidget,
  },
  {
    id: "pedaling",
    label: "Dinámica de pedaleo",
    description: "Suavidad, torque efectivo, balance izquierda/derecha y eficiencia dinámica",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "half",
    component: PedalingWidget,
  },
  {
    id: "running-dynamics",
    label: "Dinámica de carrera",
    description: "Oscilación vertical, contacto con el suelo, ratio vertical, zancada y cadencia",
    section: "training",
    sectionLabel: "Entrenamiento",
    defaultSize: "half",
    component: RunningDynamicsWidget,
  },

  // ── Sueño ──────────────────────────────────────────────────────────────────────
  {
    id: "sleep-7nights",
    label: "Sueño (7 noches)",
    description: "Gráfica de fases de sueño de los últimos 7 días",
    section: "sleep",
    sectionLabel: "Sueño",
    defaultSize: "half",
    component: SleepNightsWidget,
  },
  {
    id: "sleep-summary",
    label: "Resumen de sueño",
    description: "Métricas clave: total, profundo, score y media 7d",
    section: "sleep",
    sectionLabel: "Sueño",
    defaultSize: "half",
    component: SleepSummaryWidget,
  },
  {
    id: "sleep-phases",
    label: "Fases de sueño",
    description: "Distribución de fases (profundo, REM, ligero) con Sleep Score",
    section: "sleep",
    sectionLabel: "Sueño",
    defaultSize: "full",
    component: SleepPhasesWidget,
  },
  {
    id: "sleep-hours",
    label: "Horas de sueño",
    description: "Área de horas totales de sueño a lo largo del tiempo",
    section: "sleep",
    sectionLabel: "Sueño",
    defaultSize: "half",
    component: SleepTotalHoursWidget,
  },
  {
    id: "sleep-table",
    label: "Detalle diario de sueño",
    description: "Tabla detallada día a día con semáforo de colores de score, fases, RHR, HRV y SpO2",
    section: "sleep",
    sectionLabel: "Sueño",
    defaultSize: "full",
    component: SleepTableWidget,
  },
  {
    id: "sleep-hrv",
    label: "HRV (2 semanas)",
    description: "Gráfica de barras de HRV coloreada por nivel de recuperación de las últimas 2 semanas",
    section: "sleep",
    sectionLabel: "Sueño",
    defaultSize: "half",
    component: SleepHrvWidget,
  },

  // ── Seguimiento ────────────────────────────────────────────────────────────────
  {
    id: "wellness-survey",
    label: "Encuesta diaria",
    description: "Formulario de bienestar diario configurable",
    section: "seguimiento",
    sectionLabel: "Seguimiento",
    defaultSize: "half",
    component: WellnessSurveyWidget,
  },
  {
    id: "training-comments",
    label: "Comentarios de entrenamiento",
    description: "Registro de sensaciones y notas por sesión",
    section: "seguimiento",
    sectionLabel: "Seguimiento",
    defaultSize: "half",
    component: TrainingCommentsWidget,
  },
  {
    id: "performance-factors",
    label: "Factores de rendimiento",
    description: "Registro de factores externos que afectan al rendimiento",
    section: "seguimiento",
    sectionLabel: "Seguimiento",
    defaultSize: "half",
    component: PerformanceFactorsWidget,
  },
  {
    id: "measurements",
    label: "Mediciones personalizadas",
    description: "Seguimiento de cualquier métrica personalizada con campos libres y gráfica de evolución",
    section: "seguimiento",
    sectionLabel: "Seguimiento",
    defaultSize: "half",
    component: MeasurementsWidget,
  },
  // ── Peso ───────────────────────────────────────────────────────────────────────
  {
    id: "weight",
    label: "Peso corporal",
    description: "Registro y gráfica de peso con media móvil y composición corporal",
    section: "peso",
    sectionLabel: "Peso",
    defaultSize: "full",
    component: WeightWidget,
  },

  // ── Historia por año ───────────────────────────────────────────────────────────
  {
    id: "historical-volume",
    label: "Historial por año",
    description: "Horas de entrenamiento por año (histórico WKO4 y actividades sincronizadas)",
    section: "historia",
    sectionLabel: "Historia",
    defaultSize: "full",
    component: HistoricalVolumeWidget,
  },
  {
    id: "year-progressions",
    label: "Progresión anual",
    description: "Comparativa de la evolución acumulada por año (estilo WKO5): totales por año, líneas de referencia y área del año en curso",
    section: "historia",
    sectionLabel: "Historia",
    defaultSize: "full",
    component: YearProgressionsWidget,
  },

  // ── Coach IA ───────────────────────────────────────────────────────────────────
  {
    id: "ai-reports",
    label: "Informes IA",
    description: "Últimos informes generados por el Coach IA con acceso directo a descarga",
    section: "ia",
    sectionLabel: "Coach IA",
    defaultSize: "half",
    component: AiReportsWidget,
  },
];

export function getWidgetDef(id: string): WidgetDef | undefined {
  return WIDGET_REGISTRY.find((w) => w.id === id);
}

export const WIDGET_SECTIONS = [
  { key: "form", label: "Forma" },
  { key: "training", label: "Entrenamiento" },
  { key: "sleep", label: "Sueño" },
  { key: "seguimiento", label: "Seguimiento" },
  { key: "peso", label: "Peso" },
  { key: "historia", label: "Historia" },
  { key: "ia", label: "Coach IA" },
] as const;
