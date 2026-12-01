import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useSleepTimeline, useAthleteSleepTimeline } from "@/modules/sleep/hooks/useSleep";
import { Activity, Check, Heart, Moon, RotateCcw, Settings2 } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";

// ── Shared helpers ─────────────────────────────────────────────────────────────

function toHours(secs: number | null): string {
  if (secs == null) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return `${h}h ${m}m`;
}

function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

// ── Semaphore helpers (for SleepTableWidget) ───────────────────────────────────

function getScoreColor(val: number | null): "green" | "yellow" | "red" | "none" {
  if (val == null) return "none";
  if (val >= 80) return "green";
  if (val >= 60) return "yellow";
  return "red";
}

function getDurationColor(secs: number | null): "green" | "yellow" | "red" | "none" {
  if (secs == null) return "none";
  const hours = secs / 3600;
  if (hours >= 7.0) return "green";
  if (hours >= 6.0) return "yellow";
  return "red";
}

function getDeepColor(secs: number | null): "green" | "yellow" | "red" | "none" {
  if (secs == null) return "none";
  const hours = secs / 3600;
  if (hours >= 1.2) return "green";
  if (hours >= 0.8) return "yellow";
  return "red";
}

function getLightColor(secs: number | null): "green" | "yellow" | "red" | "none" {
  if (secs == null) return "none";
  const hours = secs / 3600;
  if (hours >= 3.5 && hours <= 5.0) return "green";
  if ((hours >= 2.5 && hours < 3.5) || (hours > 5.0 && hours <= 6.0)) return "yellow";
  return "red";
}

function getRemColor(secs: number | null): "green" | "yellow" | "red" | "none" {
  if (secs == null) return "none";
  const hours = secs / 3600;
  if (hours >= 1.5) return "green";
  if (hours >= 1.0) return "yellow";
  return "red";
}

function getHeartRateColor(val: number | null): "green" | "yellow" | "red" | "none" {
  if (val == null) return "none";
  if (val <= 58) return "green";
  if (val <= 68) return "yellow";
  return "red";
}

function getRestingHrColor(val: number | null): "green" | "yellow" | "red" | "none" {
  if (val == null) return "none";
  if (val <= 55) return "green";
  if (val <= 65) return "yellow";
  return "red";
}

function getSpo2Color(val: number | null): "green" | "yellow" | "red" | "none" {
  if (val == null) return "none";
  if (val >= 95) return "green";
  if (val >= 92) return "yellow";
  return "red";
}

function getHrvTableColor(val: number | null): "green" | "yellow" | "red" | "none" {
  if (val == null) return "none";
  if (val >= 55) return "green";
  if (val >= 40) return "yellow";
  return "red";
}

function isWeekendDate(iso: string): boolean {
  const d = new Date(iso + "T00:00:00");
  return d.getDay() === 0 || d.getDay() === 6;
}

// ── StatusBadge ────────────────────────────────────────────────────────────────

function StatusBadge({ children, color }: { children: ReactNode; color: "green" | "yellow" | "red" | "none" }) {
  if (color === "none" || children == null || children === "—") {
    return <span className="text-muted-foreground">—</span>;
  }
  const colorClasses = {
    green: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    yellow: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
    red: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20",
  };
  return (
    <span className={`inline-flex items-center justify-center rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums border whitespace-nowrap ${colorClasses[color]}`}>
      {children}
    </span>
  );
}

// ── SleepTableWidget ───────────────────────────────────────────────────────────

interface TableProps {
  days?: number;
  onDaysChange?: (d: number) => void;
  userId?: number;
}

export function SleepTableWidget({ days: propDays, onDaysChange, userId }: TableProps = {}) {
  const [internalDays, setInternalDays] = useState(14);
  const days = propDays ?? internalDays;
  const setDays = onDaysChange ?? setInternalDays;
  const standalone = propDays === undefined;
  const navigate = useNavigate();

  const userTimeline = useSleepTimeline(days);
  const athleteTimeline = useAthleteSleepTimeline(userId ?? 0, days);
  const { data: timeline, isLoading } = userId ? athleteTimeline : userTimeline;

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<number | "all">(30);

  const hasData = timeline && timeline.length > 0;
  const sorted = timeline ? [...timeline].sort((a, b) => b.date.localeCompare(a.date)) : [];

  useEffect(() => {
    setPage(1);
  }, [days, perPage]);

  const pageSize = perPage === "all" ? Math.max(sorted.length, 1) : perPage;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const pageEntries = perPage === "all"
    ? sorted
    : sorted.slice((page - 1) * pageSize, page * pageSize);

  const PERIOD_OPTIONS = [
    { label: "7d", value: 7 },
    { label: "30d", value: 30 },
    { label: "90d", value: 90 },
    { label: "180d", value: 180 },
    { label: "360d", value: 360 },
    { label: "Todo", value: 3650 },
  ];

  function handleRowClick(dateStr: string) {
    if (userId) {
      navigate(`/athletes/${userId}/sleep/${dateStr}`);
    } else {
      navigate(`/sleep/${dateStr}`);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Detalle diario de sueño</CardTitle>
            <CardDescription className="text-xs">
              Semáforo de colores: Verde (Bueno) · Amarillo (Normal) · Rojo (Malo) (Haz clic en una fila para ver el análisis detallado)
            </CardDescription>
          </div>
          {standalone && (
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => setDays(o.value)}
                  className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    days === o.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-4">Cargando...</p>
        ) : !hasData ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <Moon className="h-8 w-8 text-muted-foreground/40" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">Sin datos de sueño disponibles.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                  <th className="pb-2 pr-3 font-medium whitespace-nowrap">Fecha</th>
                  <th className="pb-2 pr-3 font-medium text-center">Score</th>
                  <th className="pb-2 pr-3 font-medium text-center">Descanso</th>
                  <th className="pb-2 pr-3 font-medium text-center">Profundo</th>
                  <th className="pb-2 pr-3 font-medium text-center">Ligero</th>
                  <th className="pb-2 pr-3 font-medium text-center">MOR/REM</th>
                  <th className="pb-2 pr-3 font-medium text-center">FC noche</th>
                  <th className="pb-2 pr-3 font-medium text-center">FC reposo</th>
                  <th className="pb-2 pr-3 font-medium text-center">SpO2 med.</th>
                  <th className="pb-2 font-medium text-center">HRV (ms)</th>
                </tr>
              </thead>
              <tbody>
                {pageEntries.map((r) => (
                  <tr
                    key={r.date}
                    onClick={() => handleRowClick(r.date)}
                    className="border-b last:border-0 hover:bg-accent/30 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-3 text-muted-foreground text-xs font-semibold whitespace-nowrap">
                      {fmtDate(r.date)}
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getScoreColor(r.sleep_score)}>{r.sleep_score ?? "—"}</StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getDurationColor(r.total_sleep_seconds)}>{toHours(r.total_sleep_seconds)}</StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getDeepColor(r.deep_sleep_seconds)}>{toHours(r.deep_sleep_seconds)}</StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getLightColor(r.light_sleep_seconds)}>{toHours(r.light_sleep_seconds)}</StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getRemColor(r.rem_sleep_seconds)}>{toHours(r.rem_sleep_seconds)}</StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getHeartRateColor(r.avg_heart_rate)}>
                        {r.avg_heart_rate ? `${r.avg_heart_rate} bpm` : "—"}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getRestingHrColor(r.resting_hr)}>
                        {r.resting_hr ? `${r.resting_hr} bpm` : "—"}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <StatusBadge color={getSpo2Color(r.avg_spo2)}>
                        {r.avg_spo2 ? `${r.avg_spo2.toFixed(1)}%` : "—"}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 text-center">
                      <StatusBadge color={getHrvTableColor(r.hrv)}>
                        {r.hrv ? `${Math.round(r.hrv)} ms` : "—"}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {hasData && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>{sorted.length} noches</span>
              <label className="flex items-center gap-1">
                <span>Mostrar</span>
                <select
                  value={perPage}
                  onChange={(e) => setPerPage(e.target.value === "all" ? "all" : Number(e.target.value))}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-xs"
                >
                  <option value={30}>30</option>
                  <option value={60}>60</option>
                  <option value={100}>100</option>
                  <option value="all">Todo</option>
                </select>
              </label>
            </div>
            {perPage !== "all" && totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="disabled:opacity-40 hover:text-foreground"
                >
                  ← Anterior
                </button>
                <select
                  value={page}
                  onChange={(e) => setPage(Number(e.target.value))}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-xs"
                  title="Ir a la página"
                >
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <option key={p} value={p}>Página {p}</option>
                  ))}
                </select>
                <span>de {totalPages}</span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="disabled:opacity-40 hover:text-foreground"
                >
                  Siguiente →
                </button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── SleepHrvWidget — configurable (single + multi-KPI compare) ─────────────────

type ChartMetricKey =
  | "hrv"
  | "resting_hr"
  | "sleep_score"
  | "total_sleep_seconds"
  | "deep_sleep_seconds"
  | "rem_sleep_seconds"
  | "light_sleep_seconds"
  | "avg_spo2"
  | "avg_heart_rate"
  | "avg_respiration"
  | "awake_count";

interface HrvChartMetricDef {
  key: ChartMetricKey;
  label: string;
  unit: string;
  toDisplay: (raw: number) => number;
  higherIsBetter: boolean;
  goodThreshold: number;
  warnThreshold: number;
  upperBound: number;
}

const CHART_METRICS: HrvChartMetricDef[] = [
  { key: "hrv",                 label: "HRV",          unit: "ms",  toDisplay: (v) => Math.round(v),        higherIsBetter: true,  goodThreshold: 55,  warnThreshold: 40,  upperBound: 150 },
  { key: "resting_hr",          label: "FC reposo",    unit: "bpm", toDisplay: (v) => Math.round(v),        higherIsBetter: false, goodThreshold: 55,  warnThreshold: 65,  upperBound: 120 },
  { key: "sleep_score",         label: "Sleep Score",  unit: "",    toDisplay: (v) => Math.round(v),        higherIsBetter: true,  goodThreshold: 80,  warnThreshold: 60,  upperBound: 100 },
  { key: "total_sleep_seconds", label: "Sueño total",  unit: "h",   toDisplay: (v) => +(v / 3600).toFixed(1), higherIsBetter: true,  goodThreshold: 7,   warnThreshold: 6,   upperBound: 12  },
  { key: "deep_sleep_seconds",  label: "Profundo",     unit: "h",   toDisplay: (v) => +(v / 3600).toFixed(1), higherIsBetter: true,  goodThreshold: 1.2, warnThreshold: 0.8, upperBound: 5   },
  { key: "rem_sleep_seconds",   label: "REM",          unit: "h",   toDisplay: (v) => +(v / 3600).toFixed(1), higherIsBetter: true,  goodThreshold: 1.5, warnThreshold: 1.0, upperBound: 5   },
  { key: "light_sleep_seconds", label: "Ligero",       unit: "h",   toDisplay: (v) => +(v / 3600).toFixed(1), higherIsBetter: true,  goodThreshold: 3.5, warnThreshold: 2.5, upperBound: 8   },
  { key: "avg_spo2",            label: "SpO2",         unit: "%",   toDisplay: (v) => +v.toFixed(1),        higherIsBetter: true,  goodThreshold: 95,  warnThreshold: 92,  upperBound: 100 },
  { key: "avg_heart_rate",      label: "FC noche",     unit: "bpm", toDisplay: (v) => Math.round(v),        higherIsBetter: false, goodThreshold: 58,  warnThreshold: 68,  upperBound: 110 },
  { key: "avg_respiration",     label: "Respiración",  unit: "rpm", toDisplay: (v) => +v.toFixed(1),        higherIsBetter: false, goodThreshold: 15,  warnThreshold: 18,  upperBound: 30  },
  { key: "awake_count",         label: "Despertares",  unit: "",    toDisplay: (v) => Math.round(v),        higherIsBetter: false, goodThreshold: 2,   warnThreshold: 4,   upperBound: 15  },
];

// ── Per-metric colors (used in multi-KPI mode) ─────────────────────────────────

const METRIC_COLORS: Record<ChartMetricKey, string> = {
  hrv:                 "#9333ea",
  resting_hr:          "#ef4444",
  sleep_score:         "#22c55e",
  total_sleep_seconds: "#3b82f6",
  deep_sleep_seconds:  "#6366f1",
  rem_sleep_seconds:   "#a855f7",
  light_sleep_seconds: "#0ea5e9",
  avg_spo2:            "#14b8a6",
  avg_heart_rate:      "#f97316",
  avg_respiration:     "#84cc16",
  awake_count:         "#f59e0b",
};

const MAX_METRICS = 4;

/**
 * Piecewise normalization → 0–100 "performance score".
 *   0–33  = red zone   (below warnThreshold)
 *   33–66 = amber zone (between warn and good)
 *   66–100 = green zone (above goodThreshold)
 * Inverted automatically for "lower is better" metrics.
 */
function normalizeToScore(displayed: number, metric: HrvChartMetricDef): number {
  const { higherIsBetter, goodThreshold: gt, warnThreshold: wt, upperBound: ub } = metric;
  if (higherIsBetter) {
    if (displayed >= gt) return Math.min(100, 66 + ((displayed - gt) / Math.max(1, ub - gt)) * 34);
    if (displayed >= wt) return 33 + ((displayed - wt) / Math.max(1, gt - wt)) * 33;
    return Math.max(0, (displayed / Math.max(1, wt)) * 33);
  } else {
    if (displayed <= gt) return Math.min(100, 66 + ((gt - displayed) / Math.max(1, gt)) * 34);
    if (displayed <= wt) return 33 + ((wt - displayed) / Math.max(1, wt - gt)) * 33;
    return Math.max(0, ((ub - displayed) / Math.max(1, ub - wt)) * 33);
  }
}

// ── Types ──────────────────────────────────────────────────────────────────────

type SleepChartType = "bars" | "line";
type MovingAvgDays = 0 | 7 | 21;

interface HrvWidgetConfig {
  metrics: ChartMetricKey[];  // array — 1 = single mode, 2-4 = multi-KPI compare mode
  chartType: SleepChartType;  // only used in single mode
  movingAvgDays: MovingAvgDays; // only used in single mode
  period: number;
}

const DEFAULT_HRV_CONFIG: HrvWidgetConfig = {
  metrics: ["hrv"],
  chartType: "bars",
  movingAvgDays: 0,
  period: 14,
};

const SLEEP_PERIOD_OPTIONS = [
  { label: "7d", value: 7 },
  { label: "30d", value: 30 },
  { label: "90d", value: 90 },
  { label: "180d", value: 180 },
  { label: "360d", value: 360 },
  { label: "Todo", value: 3650 },
];

const MOVING_AVG_OPTIONS: { label: string; value: MovingAvgDays }[] = [
  { label: "Sin media", value: 0  },
  { label: "Media 7d",  value: 7  },
  { label: "Media 21d", value: 21 },
];

// ── Helper functions ───────────────────────────────────────────────────────────

function getBarColor(val: number, metric: HrvChartMetricDef): string {
  if (metric.higherIsBetter) {
    if (val >= metric.goodThreshold) return "#10b981";
    if (val >= metric.warnThreshold) return "#f59e0b";
    return "#ef4444";
  } else {
    if (val <= metric.goodThreshold) return "#10b981";
    if (val <= metric.warnThreshold) return "#f59e0b";
    return "#ef4444";
  }
}

function computeMovingAvg(values: (number | null)[], windowSize: number): (number | null)[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - windowSize + 1), i + 1);
    const valid = slice.filter((v): v is number => v !== null);
    if (valid.length === 0) return null;
    return +(valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1);
  });
}

function hrvStorageKey(userId: number) {
  return `sleep-hrv-widget-config-v2-${userId}`;
}

// ── Custom tooltip for multi-KPI mode ─────────────────────────────────────────

interface TooltipEntry {
  dataKey: string;
  value: number | null;
  color: string;
  payload: Record<string, unknown>;
}

function MultiMetricTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const entries = payload.filter((p) => !String(p.dataKey).endsWith("_raw"));
  return (
    <div className="rounded border bg-popover p-2.5 shadow-md text-xs space-y-1.5 max-w-[230px]">
      <p className="font-semibold text-foreground border-b border-border pb-1">{label}</p>
      {entries.map((p) => {
        const mDef = CHART_METRICS.find((m) => m.key === p.dataKey);
        const rawVal = p.payload[`${p.dataKey}_raw`] as number | null;
        return (
          <div key={p.dataKey} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color }} />
            <span className="text-muted-foreground flex-1 truncate">{mDef?.label ?? p.dataKey}:</span>
            <span className="font-medium tabular-nums whitespace-nowrap">
              {rawVal != null ? `${rawVal}${mDef?.unit ? " " + mDef.unit : ""}` : "—"}
            </span>
            {p.value != null && (
              <span className="text-muted-foreground">({p.value.toFixed(0)}%)</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── SleepHrvWidget component ───────────────────────────────────────────────────

export function SleepHrvWidget() {
  const userId = useAuthStore((s) => s.user?.id ?? 0);

  const [config, setConfig] = useState<HrvWidgetConfig>(DEFAULT_HRV_CONFIG);
  const [tempConfig, setTempConfig] = useState<HrvWidgetConfig>(DEFAULT_HRV_CONFIG);
  const [showSettings, setShowSettings] = useState(false);

  // Load config from localStorage — with migration from old single-metric format
  useEffect(() => {
    if (!userId) return;
    try {
      const saved = localStorage.getItem(hrvStorageKey(userId));
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<HrvWidgetConfig> & { metric?: ChartMetricKey };
        // Migrate old `metric` (string) → `metrics` (array)
        if (parsed.metric && !parsed.metrics) {
          parsed.metrics = [parsed.metric];
          delete parsed.metric;
        }
        setConfig((c) => ({ ...c, ...parsed }));
      }
    } catch (e) {
      console.error("Error loading HRV widget config", e);
    }
  }, [userId]);

  const isMultiMode = config.metrics.length > 1;

  // In single mode, fetch extra days for MA warmup
  const fetchDays = Math.min(config.period + (!isMultiMode && config.movingAvgDays > 0 ? config.movingAvgDays : 0), 3650);
  const { data: timeline, isLoading } = useSleepTimeline(fetchDays);

  // ── Chart data ─────────────────────────────────────────────────────────────

  type SinglePoint = { date: string; isWeekend: boolean; value: number | null; ma: number | null };
  type MultiPoint  = Record<string, number | string | boolean | null>;
  type MetricStat  = { metricDef: HrvChartMetricDef; avg: number | null; best: number | null; worst: number | null };

  const { singleData, multiData, statsPerMetric } = useMemo(() => {
    const empty = { singleData: [] as SinglePoint[], multiData: [] as MultiPoint[], statsPerMetric: [] as MetricStat[] };
    if (!timeline) return empty;

    const sorted = [...timeline].sort((a, b) => a.date.localeCompare(b.date));
    const displayStart = Math.max(0, sorted.length - config.period);
    const displaySlice = sorted.slice(displayStart);

    if (!isMultiMode) {
      // ── Single metric ────────────────────────────────────────────────────────
      const metricDef = CHART_METRICS.find((m) => m.key === config.metrics[0]) ?? CHART_METRICS[0];

      const allValues = sorted.map((r) => {
        const raw = r[metricDef.key as keyof typeof r] as number | null;
        return raw != null ? metricDef.toDisplay(raw) : null;
      });
      const maValues = config.movingAvgDays > 0
        ? computeMovingAvg(allValues, config.movingAvgDays)
        : allValues.map(() => null as null);

      const displayValues = allValues.slice(displayStart);
      const displayMa     = maValues.slice(displayStart);

      const singleData: SinglePoint[] = displaySlice.map((r, i) => ({
        date:      fmtDate(r.date),
        isWeekend: isWeekendDate(r.date),
        value:     displayValues[i],
        ma:        displayMa[i],
      }));

      const validVals = displayValues.filter((v): v is number => v !== null);
      const avg    = validVals.length > 0 ? +(validVals.reduce((a, b) => a + b, 0) / validVals.length).toFixed(1) : null;
      const maxVal = validVals.length > 0 ? Math.max(...validVals) : null;
      const minVal = validVals.length > 0 ? Math.min(...validVals) : null;

      return {
        singleData,
        multiData: [],
        statsPerMetric: [{
          metricDef,
          avg,
          best:  metricDef.higherIsBetter ? maxVal : minVal,
          worst: metricDef.higherIsBetter ? minVal : maxVal,
        }],
      };
    } else {
      // ── Multi-metric (normalized 0–100 score) ────────────────────────────────
      const multiData: MultiPoint[] = displaySlice.map((r) => {
        const point: MultiPoint = { date: fmtDate(r.date), isWeekend: isWeekendDate(r.date) };
        for (const metricKey of config.metrics) {
          const mDef = CHART_METRICS.find((m) => m.key === metricKey)!;
          const raw      = r[metricKey as keyof typeof r] as number | null;
          const displayed = raw != null ? mDef.toDisplay(raw) : null;
          point[metricKey]          = displayed != null ? +normalizeToScore(displayed, mDef).toFixed(1) : null;
          point[`${metricKey}_raw`] = displayed;
        }
        return point;
      });

      const statsPerMetric: MetricStat[] = config.metrics.map((metricKey) => {
        const mDef = CHART_METRICS.find((m) => m.key === metricKey)!;
        const values = displaySlice
          .map((r) => {
            const raw = r[metricKey as keyof typeof r] as number | null;
            return raw != null ? mDef.toDisplay(raw) : null;
          })
          .filter((v): v is number => v !== null);
        const avg    = values.length > 0 ? +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) : null;
        const maxVal = values.length > 0 ? Math.max(...values) : null;
        const minVal = values.length > 0 ? Math.min(...values) : null;
        return {
          metricDef: mDef,
          avg,
          best:  mDef.higherIsBetter ? maxVal : minVal,
          worst: mDef.higherIsBetter ? minVal : maxVal,
        };
      });

      return { singleData: [], multiData, statsPerMetric };
    }
  }, [timeline, config.metrics, config.period, config.movingAvgDays, isMultiMode]);

  const hasData = isMultiMode
    ? multiData.length > 0 && multiData.some((d) => config.metrics.some((k) => d[k] !== null))
    : singleData.length > 0 && singleData.some((d) => d.value !== null);

  const primaryMetricDef = statsPerMetric[0]?.metricDef ?? CHART_METRICS[0];

  // Recovery note — shown when HRV is in the selected metrics
  const hrvStats = statsPerMetric.find((s) => s.metricDef.key === "hrv");
  let recoveryNote = "";
  if (hrvStats?.avg != null) {
    const avg = hrvStats.avg;
    if (avg >= 55)      recoveryNote = `HRV media excelente (${avg} ms). Sistema nervioso recuperado. Indicado para alta intensidad o series.`;
    else if (avg >= 40) recoveryNote = `HRV media normal (${avg} ms). Recuperación aceptable. Sigue el plan habitual controlando la fatiga.`;
    else                recoveryNote = `HRV media baja (${avg} ms). Fatiga acumulada. Prioriza descanso o sesiones suaves Z1/Z2.`;
  }

  // ── Settings handlers ──────────────────────────────────────────────────────

  function handleOpenSettings() {
    setTempConfig({ ...config, metrics: [...config.metrics] });
    setShowSettings(true);
  }

  function handleSave() {
    setConfig({ ...tempConfig, metrics: [...tempConfig.metrics] });
    try {
      if (userId) localStorage.setItem(hrvStorageKey(userId), JSON.stringify(tempConfig));
    } catch (e) {
      console.error("Error saving HRV widget config", e);
    }
    setShowSettings(false);
  }

  function handleReset() {
    setTempConfig({ ...DEFAULT_HRV_CONFIG, metrics: [...DEFAULT_HRV_CONFIG.metrics] });
  }

  function toggleTempMetric(key: ChartMetricKey) {
    setTempConfig((c) => {
      if (c.metrics.includes(key)) {
        if (c.metrics.length <= 1) return c; // keep at least 1
        return { ...c, metrics: c.metrics.filter((k) => k !== key) };
      } else {
        if (c.metrics.length >= MAX_METRICS) return c; // cap at 4
        return { ...c, metrics: [...c.metrics, key] };
      }
    });
  }

  // Zone reference areas (single mode only)
  const { greenArea, amberArea, redArea } = (() => {
    const { goodThreshold: good, warnThreshold: warn, higherIsBetter, upperBound } = primaryMetricDef;
    if (higherIsBetter) {
      return { greenArea: { y1: good, y2: upperBound }, amberArea: { y1: warn, y2: good }, redArea: { y1: 0, y2: warn } };
    } else {
      return { greenArea: { y1: 0, y2: good }, amberArea: { y1: good, y2: warn }, redArea: { y1: warn, y2: upperBound } };
    }
  })();

  const title = isMultiMode
    ? `Comparativa · ${config.metrics.length} KPI · ${config.period >= 3650 ? "Todo" : `Últimos ${config.period}d`}`
    : `${primaryMetricDef.label} · ${config.period >= 3650 ? "Todo" : `Últimos ${config.period}d`}`;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-1.5">
              <Activity className="h-5 w-5 text-purple-500" />
              {title}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              {isMultiMode
                ? "Score 0–100 normalizado por zonas · ≥66 Óptimo · 33–66 Normal · ≤33 Bajo"
                : "Verde (Óptimo) · Amarillo (Normal) · Rojo (Bajo/Malo)"}
            </CardDescription>
          </div>
          <button
            onClick={showSettings ? () => setShowSettings(false) : handleOpenSettings}
            className={`rounded-md p-1.5 transition-colors border hover:bg-accent text-muted-foreground ${
              showSettings ? "bg-accent border-accent" : "bg-transparent border-transparent"
            }`}
            title="Personalizar métricas y visualización"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-4">Cargando...</p>
        ) : (
          <div className="space-y-4">

            {/* ── Settings panel ── */}
            {showSettings && (
              <div className="rounded-md border bg-muted/30 p-3 space-y-3">

                {/* Metric selector — multi-select up to 4 */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-xs font-semibold text-foreground">
                      Métricas <span className="font-normal text-muted-foreground">({tempConfig.metrics.length}/{MAX_METRICS})</span>
                    </p>
                    {tempConfig.metrics.length >= MAX_METRICS && (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Máximo alcanzado</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CHART_METRICS.map((m) => {
                      const isSelected = tempConfig.metrics.includes(m.key);
                      const isDisabled = !isSelected && tempConfig.metrics.length >= MAX_METRICS;
                      return (
                        <button
                          key={m.key}
                          onClick={() => !isDisabled && toggleTempMetric(m.key)}
                          disabled={isDisabled}
                          style={isSelected ? { borderColor: METRIC_COLORS[m.key], backgroundColor: METRIC_COLORS[m.key] + "22" } : {}}
                          className={`rounded px-2.5 py-1 text-xs font-medium transition-all border ${
                            isSelected
                              ? "text-foreground shadow-sm"
                              : isDisabled
                              ? "opacity-40 cursor-not-allowed bg-background text-muted-foreground border-border"
                              : "bg-background hover:bg-accent text-muted-foreground border-border"
                          }`}
                        >
                          {isSelected && (
                            <span
                              className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                              style={{ background: METRIC_COLORS[m.key] }}
                            />
                          )}
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  {tempConfig.metrics.length > 1 && (
                    <p className="text-[10px] text-muted-foreground mt-1.5">
                      Modo comparativo: escala común 0–100 % por zonas. Los valores reales aparecen en el tooltip.
                    </p>
                  )}
                </div>

                {/* Chart type + MA — only relevant in single-metric mode */}
                {tempConfig.metrics.length === 1 && (
                  <>
                    <div>
                      <p className="text-xs font-semibold text-foreground mb-1.5">Tipo de gráfico:</p>
                      <div className="flex gap-1.5">
                        {(["bars", "line"] as SleepChartType[]).map((t) => (
                          <button
                            key={t}
                            onClick={() => setTempConfig((c) => ({ ...c, chartType: t }))}
                            className={`rounded px-2.5 py-1 text-xs font-medium transition-all border ${
                              tempConfig.chartType === t
                                ? "bg-primary text-primary-foreground border-transparent shadow-sm"
                                : "bg-background hover:bg-accent text-muted-foreground border-border"
                            }`}
                          >
                            {t === "bars" ? "Barras" : "Línea"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-foreground mb-1.5">Media móvil:</p>
                      <div className="flex gap-1.5">
                        {MOVING_AVG_OPTIONS.map((o) => (
                          <button
                            key={o.value}
                            onClick={() => setTempConfig((c) => ({ ...c, movingAvgDays: o.value }))}
                            className={`rounded px-2.5 py-1 text-xs font-medium transition-all border ${
                              tempConfig.movingAvgDays === o.value
                                ? "bg-primary text-primary-foreground border-transparent shadow-sm"
                                : "bg-background hover:bg-accent text-muted-foreground border-border"
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Period */}
                <div>
                  <p className="text-xs font-semibold text-foreground mb-1.5">Período:</p>
                  <div className="flex gap-1.5">
                    {SLEEP_PERIOD_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        onClick={() => setTempConfig((c) => ({ ...c, period: o.value }))}
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-all border ${
                          tempConfig.period === o.value
                            ? "bg-primary text-primary-foreground border-transparent shadow-sm"
                            : "bg-background hover:bg-accent text-muted-foreground border-border"
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border pt-2 flex-wrap gap-2">
                  <span className="text-[10px] text-muted-foreground">Configuración guardada entre sesiones.</span>
                  <div className="flex gap-2">
                    <button
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 rounded border border-input bg-background hover:bg-accent px-2 py-1 text-xs font-medium transition-colors"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restablecer
                    </button>
                    <button
                      onClick={handleSave}
                      className="inline-flex items-center gap-1 rounded bg-primary text-primary-foreground hover:bg-primary/90 px-2.5 py-1 text-xs font-medium transition-colors shadow-sm"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Guardar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!hasData ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <Heart className="h-8 w-8 text-muted-foreground/40" strokeWidth={1.5} />
                <p className="text-sm text-muted-foreground">Sin datos para el período seleccionado.</p>
              </div>
            ) : (
              <>
                {/* ── Stats cards ── */}
                {isMultiMode ? (
                  // Multi-KPI: one card per metric with average and normalized score
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {statsPerMetric.map(({ metricDef: md, avg }) => {
                      const score = avg != null ? normalizeToScore(avg, md) : null;
                      const scoreColor = score == null ? "#94a3b8" : score >= 66 ? "#10b981" : score >= 33 ? "#f59e0b" : "#ef4444";
                      return (
                        <div key={md.key} className="rounded-md border p-2.5">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: METRIC_COLORS[md.key] }} />
                            <p className="text-xs text-muted-foreground truncate">{md.label}</p>
                          </div>
                          <p className="text-lg font-semibold tabular-nums" style={{ color: scoreColor }}>
                            {avg ?? "—"}
                            {md.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{md.unit}</span>}
                          </p>
                          {score != null && (
                            <p className="text-[10px] text-muted-foreground mt-0.5">Score: {score.toFixed(0)}%</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  // Single metric: media / mejor / peor
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: "Media", val: statsPerMetric[0]?.avg, color: statsPerMetric[0]?.avg != null ? getBarColor(statsPerMetric[0].avg, primaryMetricDef) : "#94a3b8" },
                      { label: primaryMetricDef.higherIsBetter ? "Máximo" : "Mínimo", val: statsPerMetric[0]?.best,  color: "#10b981" },
                      { label: primaryMetricDef.higherIsBetter ? "Mínimo" : "Máximo", val: statsPerMetric[0]?.worst, color: "#ef4444" },
                    ].map((s) => (
                      <div key={s.label} className="rounded-md border p-3 space-y-0.5">
                        <p className="text-xs text-muted-foreground">{s.label}</p>
                        <p className="text-xl font-semibold tabular-nums" style={{ color: s.color }}>
                          {s.val ?? "—"}
                          {primaryMetricDef.unit && (
                            <span className="text-xs font-normal text-muted-foreground ml-1">{primaryMetricDef.unit}</span>
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* ── Chart ── */}
                {isMultiMode ? (
                  // ── Multi-KPI normalized chart ──────────────────────────────
                  <>
                    <ResponsiveContainer width="100%" height={210}>
                      <ComposedChart data={multiData} margin={{ top: 5, right: 8, bottom: 5, left: -16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis
                          tick={{ fontSize: 10 }}
                          unit="%"
                          domain={[0, 100]}
                          ticks={[0, 33, 66, 100]}
                          width={44}
                        />

                        {/* Zone background bands */}
                        <ReferenceArea y1={66} y2={100} fill="#10b981" fillOpacity={0.07} strokeOpacity={0} />
                        <ReferenceArea y1={33} y2={66}  fill="#f59e0b" fillOpacity={0.07} strokeOpacity={0} />
                        <ReferenceArea y1={0}  y2={33}  fill="#ef4444" fillOpacity={0.07} strokeOpacity={0} />

                        <ReferenceLine y={66} stroke="#10b981" strokeDasharray="4 2" strokeWidth={1} />
                        <ReferenceLine y={33} stroke="#f59e0b" strokeDasharray="4 2" strokeWidth={1} />

                        <Tooltip
                          content={(props) => (
                            <MultiMetricTooltip
                              active={props.active}
                              payload={props.payload as TooltipEntry[]}
                              label={props.label as string}
                            />
                          )}
                        />

                        {config.metrics.map((metricKey) => (
                          <Line
                            key={metricKey}
                            type="monotone"
                            dataKey={metricKey}
                            stroke={METRIC_COLORS[metricKey]}
                            strokeWidth={2}
                            dot={false}
                            isAnimationActive={false}
                            connectNulls
                          />
                        ))}
                      </ComposedChart>
                    </ResponsiveContainer>

                    {/* Multi-KPI legend */}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {config.metrics.map((key) => {
                        const mDef = CHART_METRICS.find((m) => m.key === key)!;
                        return (
                          <span key={key} className="flex items-center gap-1.5">
                            <span className="inline-block w-5 border-t-2 rounded" style={{ borderColor: METRIC_COLORS[key] }} />
                            {mDef.label}
                          </span>
                        );
                      })}
                      <span className="ml-auto flex items-center gap-2 text-[10px]">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/30" />≥66% Óptimo
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/30" />33–66% Normal
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-red-500/30" />≤33% Bajo
                        </span>
                      </span>
                    </div>
                  </>
                ) : (
                  // ── Single metric chart (existing behavior) ─────────────────
                  <>
                    <ResponsiveContainer width="100%" height={200}>
                      <ComposedChart data={singleData} margin={{ top: 5, right: 8, bottom: 5, left: -20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis
                          tick={{ fontSize: 10 }}
                          unit={primaryMetricDef.unit ? ` ${primaryMetricDef.unit}` : ""}
                          width={primaryMetricDef.unit ? 48 : 32}
                        />

                        <ReferenceArea y1={greenArea.y1} y2={greenArea.y2} fill="#10b981" fillOpacity={0.07} strokeOpacity={0} />
                        <ReferenceArea y1={amberArea.y1} y2={amberArea.y2} fill="#f59e0b" fillOpacity={0.07} strokeOpacity={0} />
                        <ReferenceArea y1={redArea.y1}   y2={redArea.y2}   fill="#ef4444" fillOpacity={0.07} strokeOpacity={0} />

                        <ReferenceLine y={primaryMetricDef.goodThreshold} stroke="#10b981" strokeDasharray="4 2" strokeWidth={1} />
                        <ReferenceLine y={primaryMetricDef.warnThreshold} stroke="#f59e0b" strokeDasharray="4 2" strokeWidth={1} />

                        <Tooltip
                          contentStyle={{ fontSize: 11 }}
                          formatter={(v: unknown, name: string) => {
                            if (name === "ma") return [`${v}${primaryMetricDef.unit ? " " + primaryMetricDef.unit : ""}`, `Media ${config.movingAvgDays}d`];
                            return [`${v}${primaryMetricDef.unit ? " " + primaryMetricDef.unit : ""}`, primaryMetricDef.label];
                          }}
                        />

                        {config.chartType === "bars" ? (
                          <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                            {singleData.map((entry, index) => (
                              <Cell
                                key={`cell-${index}`}
                                fill={entry.value != null ? getBarColor(entry.value, primaryMetricDef) : "#d1d5db"}
                              />
                            ))}
                          </Bar>
                        ) : (
                          <Line
                            type="monotone"
                            dataKey="value"
                            stroke="#9333ea"
                            strokeWidth={2}
                            dot={(props: { cx?: number; cy?: number; payload?: { value: number | null } }) => {
                              const { cx, cy, payload } = props;
                              if (payload?.value == null || cx == null || cy == null) return <circle r={0} fill="none" />;
                              return (
                                <circle cx={cx} cy={cy} r={4}
                                  fill={getBarColor(payload.value, primaryMetricDef)}
                                  stroke="white" strokeWidth={1.5}
                                />
                              );
                            }}
                            isAnimationActive={false}
                            connectNulls
                          />
                        )}

                        {config.movingAvgDays > 0 && (
                          <Line
                            type="monotone"
                            dataKey="ma"
                            stroke="#7c3aed"
                            strokeWidth={2}
                            strokeDasharray="5 2"
                            dot={false}
                            isAnimationActive={false}
                            connectNulls
                          />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>

                    {/* Single metric legend */}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <span className="inline-block w-3 h-3 rounded-sm bg-emerald-500 opacity-85" />
                        {primaryMetricDef.higherIsBetter
                          ? `≥ ${primaryMetricDef.goodThreshold}${primaryMetricDef.unit ? " " + primaryMetricDef.unit : ""}`
                          : `≤ ${primaryMetricDef.goodThreshold}${primaryMetricDef.unit ? " " + primaryMetricDef.unit : ""}`} — Óptimo
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="inline-block w-3 h-3 rounded-sm bg-amber-500 opacity-85" />Normal
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="inline-block w-3 h-3 rounded-sm bg-red-500 opacity-85" />
                        {primaryMetricDef.higherIsBetter
                          ? `< ${primaryMetricDef.warnThreshold}${primaryMetricDef.unit ? " " + primaryMetricDef.unit : ""}`
                          : `> ${primaryMetricDef.warnThreshold}${primaryMetricDef.unit ? " " + primaryMetricDef.unit : ""}`} — Bajo
                      </span>
                      {config.movingAvgDays > 0 && (
                        <span className="flex items-center gap-1 ml-auto">
                          <span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: "#7c3aed" }} />
                          Media {config.movingAvgDays}d
                        </span>
                      )}
                    </div>
                  </>
                )}

                {/* ── Recovery note (shown when HRV is selected) ── */}
                {recoveryNote && (
                  <div className="rounded-md bg-purple-500/5 border border-purple-500/10 p-3">
                    <p className="text-xs font-semibold text-purple-800 dark:text-purple-300 mb-1">
                      Análisis de recuperación
                    </p>
                    <p className="text-xs text-muted-foreground leading-relaxed">{recoveryNote}</p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
