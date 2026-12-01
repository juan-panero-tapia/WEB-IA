import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useParams, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/shared/auth.store";
import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FileDown, Loader2, Activity, Zap, Heart, Mountain, Wind, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import CoachReadingCard from "@/modules/dynamics/components/CoachReadingCard";
import CyclingDynamicsCard from "@/modules/training/components/CyclingDynamicsCard";
import {
  useActivityDetail,
  useActivityStream,
  useAdminActivityDetail,
  useAdminActivityStream,
  useDeleteActivity,
  useAdminDeleteActivity,
} from "@/modules/integrations/hooks/useIntegrations";
import { useAthleteWorkoutAnalysisReport, useWorkoutAnalysisReport } from "@/modules/reports/hooks/useReports";
import type { ActivityDetail, ActivityStream } from "@/modules/integrations/types";
import { activityTypeColor, activityTypeLabel } from "@/modules/training/utils/activityTypeUtils";
import { useScopedPowerCurve, useFormTimeline, useAthleteFormTimeline } from "@/modules/form/hooks/useForm";
import type { PowerCurvePoint } from "@/modules/form/types";

// ── Formatting helpers ──────────────────────────────────────────────────────────

function fmtDuration(secs: number | null): string {
  if (!secs) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`;
}

function fmtDistance(m: number | null): string {
  if (!m) return "—";
  return `${(m / 1000).toFixed(2)} km`;
}

function fmtDate(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function fmtDateTime(d: string): string {
  return new Date(d).toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtTime(secs: number): string {
  const total = Math.max(0, Math.round(secs));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtClock(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "—";
  const total = Math.round(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function elevationDelta(altitude: number[] | undefined): { gain: number; loss: number } {
  if (!altitude || altitude.length < 2) return { gain: 0, loss: 0 };
  let gain = 0;
  let loss = 0;
  let prev: number | null = null;
  for (const value of altitude) {
    if (value == null || !Number.isFinite(value)) continue;
    if (prev != null) {
      const diff = value - prev;
      if (diff > 0) gain += diff;
      else loss -= diff;
    }
    prev = value;
  }
  return { gain, loss };
}

function computeDecoupling(
  watts: number[] | undefined,
  heartrate: number[] | undefined,
  time: number[] | undefined,
  range: TimeRange | null,
): number | null {
  if (!watts || !heartrate || watts.length === 0) return null;
  const length = Math.min(watts.length, heartrate.length);
  const [start, end] = streamIndexRange(time, length, range);
  const mid = start + Math.floor((end - start) / 2);
  if (mid <= start || mid >= end) return null;

  function avg(from: number, to: number, values: number[]): number | null {
    let sum = 0;
    let count = 0;
    for (let i = from; i <= to; i++) {
      const v = values[i];
      if (v != null && Number.isFinite(v) && v > 0) {
        sum += v;
        count++;
      }
    }
    return count > 0 ? sum / count : null;
  }

  const p1 = avg(start, mid, watts);
  const h1 = avg(start, mid, heartrate);
  const p2 = avg(mid + 1, end, watts);
  const h2 = avg(mid + 1, end, heartrate);
  if (!p1 || !h1 || !p2 || !h2) return null;
  const ratio1 = p1 / h1;
  const ratio2 = p2 / h2;
  return ((ratio1 - ratio2) / ratio1) * 100;
}

// ── Lap selection helpers ───────────────────────────────────────────────────────

type LapStats = {
  start: number;
  end: number;
  duration: number;
  distance: number | null;
  avgPower: number | null;
  maxPower: number | null;
  np: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgCadence: number | null;
  avgSpeed: number | null;
  elevationGain: number;
  kilojoules: number | null;
  tss: number | null;
  wattsPerKg: number | null;
};

function meanOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Potencia normalizada (media de las medias móviles de 30 s elevadas a la 4ª). */
function normalizedPower(values: number[]): number | null {
  if (values.length < 30) return null;
  let windowSum = 0;
  let fourthSum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    windowSum += values[i];
    if (i >= 30) windowSum -= values[i - 30];
    if (i >= 29) {
      const avg = windowSum / 30;
      fourthSum += avg ** 4;
      count++;
    }
  }
  return count > 0 ? (fourthSum / count) ** 0.25 : null;
}

/** Estadísticas de un tramo (lap) del stream. */
function lapStats(
  stream: ActivityStream,
  range: TimeRange,
  ftp: number | null,
  weightKg: number | null,
): LapStats {
  const channels = stream.channels;
  const time = channels.time;
  const length = time?.length ?? 0;
  const [startIdx, endIdx] = streamIndexRange(time, length, range);

  const watts: number[] = [];
  const hrs: number[] = [];
  const cadences: number[] = [];
  const speeds: number[] = [];
  let elevationGain = 0;
  let previousAltitude: number | null = null;
  let joules = 0;
  let maxPower: number | null = null;
  let maxHr: number | null = null;

  for (let i = startIdx; i <= endIdx; i++) {
    const w = channels.watts?.[i];
    if (w != null && Number.isFinite(w)) {
      watts.push(w);
      joules += w;
      if (maxPower == null || w > maxPower) maxPower = w;
    }
    const h = channels.heartrate?.[i];
    if (h != null && Number.isFinite(h)) {
      hrs.push(h);
      if (maxHr == null || h > maxHr) maxHr = h;
    }
    const cad = channels.cadence?.[i];
    if (cad != null && Number.isFinite(cad)) cadences.push(cad);
    const v = channels.velocity_smooth?.[i];
    if (v != null && Number.isFinite(v)) speeds.push(v);
    const alt = channels.altitude?.[i];
    if (alt != null && Number.isFinite(alt)) {
      if (previousAltitude != null && alt > previousAltitude) elevationGain += alt - previousAltitude;
      previousAltitude = alt;
    }
  }

  const start = time?.[startIdx] ?? range[0];
  const end = time?.[endIdx] ?? range[1];
  const duration = Math.max(0, end - start);

  const distanceStart = channels.distance?.[startIdx];
  const distanceEnd = channels.distance?.[endIdx];
  const distance =
    distanceStart != null && distanceEnd != null && distanceEnd >= distanceStart
      ? distanceEnd - distanceStart
      : null;

  const avgSpeed =
    distance != null && duration > 0
      ? (distance / duration) * 3.6
      : speeds.length > 0
        ? meanOf(speeds)! * 3.6
        : null;

  const avgPower = meanOf(watts);
  const np = normalizedPower(watts) ?? avgPower;
  const tss =
    ftp != null && ftp > 0 && np != null
      ? (duration * (np / ftp) ** 2 * 100) / 3600
      : null;

  return {
    start,
    end,
    duration,
    distance,
    avgPower,
    maxPower,
    np,
    avgHr: meanOf(hrs),
    maxHr,
    avgCadence: meanOf(cadences),
    avgSpeed,
    elevationGain,
    kilojoules: watts.length > 0 ? joules / 1000 : null,
    tss,
    wattsPerKg: weightKg != null && weightKg > 0 && avgPower != null ? avgPower / weightKg : null,
  };
}

/** Valores instantáneos del stream en el instante `t`. */
function sampleAt(stream: ActivityStream, t: number) {
  const channels = stream.channels;
  const time = channels.time;
  const length = time?.length ?? 0;
  if (length === 0) return null;

  let low = 0;
  let high = length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((time?.[mid] ?? 0) < t) low = mid + 1;
    else high = mid;
  }

  const index = low;
  return {
    t: time?.[index] ?? t,
    watts: channels.watts?.[index] ?? null,
    hr: channels.heartrate?.[index] ?? null,
    cadence: channels.cadence?.[index] ?? null,
    speed: channels.velocity_smooth?.[index] != null ? channels.velocity_smooth[index]! * 3.6 : null,
    alt: channels.altitude?.[index] ?? null,
  };
}

/** Posición (CSS) del tramo seleccionado sobre la gráfica. */
function selectionOverlay(
  points: ReturnType<typeof buildStreamPoints>,
  range: TimeRange | null,
): { left: string; width: string } | null {
  if (!range || points.length < 2) return null;
  const tMin = points[0]?.t ?? 0;
  const tMax = points[points.length - 1]?.t ?? tMin + 1;
  const span = Math.max(1, tMax - tMin);
  const clamp = (t: number) => Math.min(100, Math.max(0, ((t - tMin) / span) * 100));
  const left = clamp(range[0]);
  const right = clamp(range[1]);
  return {
    left: `calc(22px + ${left / 100} * (100% - 26px))`,
    width: `calc(${Math.max(right - left, 0.3) / 100} * (100% - 26px))`,
  };
}

/** Tiempo (s) correspondiente a la posición horizontal del puntero sobre la gráfica. */
function pointerTime(
  event: { currentTarget: HTMLDivElement; clientX: number },
  points: ReturnType<typeof buildStreamPoints>,
): number {
  const rect = event.currentTarget.getBoundingClientRect();
  const plotLeft = 22;
  const plotRight = 4;
  const usable = Math.max(1, rect.width - plotLeft - plotRight);
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left - plotLeft) / usable));
  const tMin = points[0]?.t ?? 0;
  const tMax = points[points.length - 1]?.t ?? tMin + 1;
  return tMin + ratio * Math.max(1, tMax - tMin);
}

interface ActivityPowerCurveRow {
  label: string;
  seconds: number;
  activity: number | null;
  comparison90: number | null;
  comparison180: number | null;
  comparison365: number | null;
  comparisonAll: number | null;
  equal90: number | null;
  equal180: number | null;
  equal365: number | null;
  equalAll: number | null;
}

function buildActivityPowerCurveRows(
  activityCurve?: PowerCurvePoint[],
  curve90d?: PowerCurvePoint[],
  curve180d?: PowerCurvePoint[],
  curve365d?: PowerCurvePoint[],
  curveAll?: PowerCurvePoint[],
): ActivityPowerCurveRow[] {
  const activityMap = new Map((activityCurve ?? []).map((item) => [item.duration_seconds, item]));
  const curve90Map = new Map((curve90d ?? []).map((item) => [item.duration_seconds, item]));
  const curve180Map = new Map((curve180d ?? []).map((item) => [item.duration_seconds, item]));
  const curve365Map = new Map((curve365d ?? []).map((item) => [item.duration_seconds, item]));
  const curveAllMap = new Map((curveAll ?? []).map((item) => [item.duration_seconds, item]));
  const durations = Array.from(
    new Set([...activityMap.keys(), ...curve90Map.keys(), ...curve180Map.keys(), ...curve365Map.keys(), ...curveAllMap.keys()]),
  ).sort((a, b) => a - b);

  return durations.map((seconds) => {
    const activity = activityMap.get(seconds)?.watts ?? null;
    const comparison90 = curve90Map.get(seconds)?.watts ?? null;
    const comparison180 = curve180Map.get(seconds)?.watts ?? null;
    const comparison365 = curve365Map.get(seconds)?.watts ?? null;
    const comparisonAll = curveAllMap.get(seconds)?.watts ?? null;
    const roundedActivity = activity != null ? Math.round(activity) : null;
    const rounded90 = comparison90 != null ? Math.round(comparison90) : null;
    const rounded180 = comparison180 != null ? Math.round(comparison180) : null;
    const rounded365 = comparison365 != null ? Math.round(comparison365) : null;
    const roundedAll = comparisonAll != null ? Math.round(comparisonAll) : null;

    return {
      label:
        activityMap.get(seconds)?.label
        ?? curve90Map.get(seconds)?.label
        ?? curve180Map.get(seconds)?.label
        ?? curve365Map.get(seconds)?.label
        ?? curveAllMap.get(seconds)?.label
        ?? `${seconds}s`,
      seconds,
      activity,
      comparison90,
      comparison180,
      comparison365,
      comparisonAll,
      equal90: roundedActivity != null && rounded90 != null && roundedActivity === rounded90 ? roundedActivity : null,
      equal180: roundedActivity != null && rounded180 != null && roundedActivity === rounded180 ? roundedActivity : null,
      equal365: roundedActivity != null && rounded365 != null && roundedActivity === rounded365 ? roundedActivity : null,
      equalAll: roundedActivity != null && roundedAll != null && roundedActivity === roundedAll ? roundedActivity : null,
    };
  });
}

function resolveActivityFtp(activity: ActivityDetail | null | undefined): number {
  if (activity?.normalized_power_watts && activity.intensity_factor) {
    return Math.round(activity.normalized_power_watts / activity.intensity_factor);
  }
  if (activity?.avg_power_watts && activity.intensity_factor) {
    return Math.round(activity.avg_power_watts / activity.intensity_factor);
  }
  if (typeof activity?.raw_data?.icu_ftp === "number") return Number(activity.raw_data.icu_ftp);
  if (typeof activity?.raw_data?.ftp === "number") return Number(activity.raw_data.ftp);
  return 210;
}

function ActivityPowerCurveCard({
  title,
  comparisonLabel,
  rows,
  comparisonKey,
  equalKey,
}: {
  title: string;
  comparisonLabel: string;
  rows: ActivityPowerCurveRow[];
  comparisonKey: "comparison90" | "comparison180" | "comparison365" | "comparisonAll";
  equalKey: "equal90" | "equal180" | "equal365" | "equalAll";
}) {
  const chartRows = rows.filter((row) => row.activity != null || row[comparisonKey] != null);
  const hasData = chartRows.some((row) => row.activity != null);
  const hasEqual = chartRows.some((row) => row[equalKey] != null);
  const maxWatts = Math.max(1, ...chartRows.flatMap((row) => [row.activity ?? 0, row[comparisonKey] ?? 0]));

  if (!hasData) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
        <CardContent className="py-6 text-sm text-muted-foreground">
          Sin datos suficientes para mostrar la curva de potencia de esta actividad.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={chartRows} margin={{ top: 28, right: 16, bottom: 24, left: -8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis
              tick={{ fontSize: 11 }}
              width={48}
              domain={[0, Math.ceil(maxWatts * 1.12)]}
              tickFormatter={(value: number) => `${value}W`}
            />
            <Tooltip
              contentStyle={{ fontSize: 12 }}
              formatter={(value, name) => [
                typeof value === "number" ? `${Math.round(value)} W` : "-",
                name === "activity" ? "Actividad" : name === comparisonKey ? comparisonLabel : "",
              ]}
              labelFormatter={(label) => `Duracion: ${label}`}
            />
            <Legend formatter={(value) => (value === "activity" ? "Actividad" : comparisonLabel)} />
            {hasEqual && (
              <Bar dataKey={equalKey} barSize={16} isAnimationActive={false} legendType="none">
                {chartRows.map((row) => (
                  <Cell key={row.seconds} fill={row[equalKey] != null ? "rgba(220, 38, 38, 0.3)" : "transparent"} />
                ))}
              </Bar>
            )}
            <Line
              type="monotone"
              dataKey="activity"
              name="activity"
              stroke="#2563eb"
              strokeWidth={2.5}
              dot={{ r: 2.5, strokeWidth: 0 }}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey={comparisonKey}
              name={comparisonKey}
              stroke="#f97316"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={{ r: 2, strokeWidth: 0 }}
              connectNulls
              isAnimationActive={false}
            />
            {chartRows.map((row) => {
              if (row.activity == null || row[comparisonKey] == null) return null;
              const delta = row.activity - row[comparisonKey];
              const label = Math.abs(delta) < 0.05 ? "0W" : `${delta > 0 ? "+" : ""}${Math.round(delta)}W`;
              return (
                <ReferenceDot
                  key={`${comparisonKey}-${row.seconds}`}
                  x={row.label}
                  y={row.activity}
                  r={0}
                  ifOverflow="extendDomain"
                  label={{
                    value: label,
                    position: "bottom",
                    offset: 14,
                    fill: label.startsWith("+") ? "#16a34a" : label.startsWith("-") ? "#dc2626" : "hsl(var(--muted-foreground))",
                    fontSize: 10,
                  }}
                />
              );
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

type ActivityPowerCurvePeriod = 90 | 180 | 365 | 0;

interface ActivityPowerCurveConfig {
  title: string;
  label: string;
  comparisonKey: "comparison90" | "comparison180" | "comparison365" | "comparisonAll";
  equalKey: "equal90" | "equal180" | "equal365" | "equalAll";
}

const POWER_CURVE_PERIOD_OPTIONS: { label: string; value: ActivityPowerCurvePeriod }[] = [
  { label: "90d", value: 90 },
  { label: "180d", value: 180 },
  { label: "365d", value: 365 },
  { label: "Histórico", value: 0 },
];

function ActivityPowerCurveComparison({
  loading,
  period,
  onPeriodChange,
  config,
  rows,
}: {
  loading: boolean;
  period: ActivityPowerCurvePeriod;
  onPeriodChange: (period: ActivityPowerCurvePeriod) => void;
  config: ActivityPowerCurveConfig;
  rows: ActivityPowerCurveRow[];
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {POWER_CURVE_PERIOD_OPTIONS.map((option) => (
          <button
            key={option.value}
            onClick={() => onPeriodChange(option.value)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              period === option.value
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-muted-foreground hover:bg-accent"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin inline mr-2" />Cargando curvas de potencia...
          </CardContent>
        </Card>
      ) : (
        <ActivityPowerCurveCard
          title={config.title}
          comparisonLabel={config.label}
          rows={rows}
          comparisonKey={config.comparisonKey}
          equalKey={config.equalKey}
        />
      )}
    </div>
  );
}

// ── Subcomponents ───────────────────────────────────────────────────────────────

function SourceBadge({ source }: { source: string }) {
  const isIcu = source === "intervals_icu";
  const isGarminFile = source === "garmin_file";
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${isIcu ? "bg-blue-100 text-blue-700" : isGarminFile ? "bg-amber-100 text-amber-800" : "bg-orange-100 text-orange-700"
      }`}>
      {isIcu ? "Intervals.icu" : isGarminFile ? "Garmin file" : "Garmin"}
    </span>
  );
}

function StatCard({
  label,
  value,
  unit,
  color,
  sub,
  subClass,
  title,
}: {
  label: string;
  value: string;
  unit?: string;
  color?: string;
  sub?: string;
  subClass?: string;
  title?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={`truncate text-sm font-semibold tabular-nums ${color ?? ""}`}
        title={title ?? `${value}${unit ? ` ${unit}` : ""}`}
      >
        {value}
        {unit && <span className="ml-1 text-[10px] font-normal text-muted-foreground">{unit}</span>}
      </p>
      {sub && (
        <p className={`truncate text-[10px] ${subClass ?? "text-muted-foreground"}`} title={sub}>
          {sub}
        </p>
      )}
    </div>
  );
}

function SummarySection({
  title,
  children,
  hint,
}: {
  title: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <Card>
      <CardHeader className="px-4 pb-2 pt-3">
        <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {title}
        </CardTitle>
        {hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">{children}</CardContent>
    </Card>
  );
}

function PerformanceRow({
  label,
  before,
  after,
  digits = 0,
}: {
  label: string;
  before: number | null;
  after: number | null;
  digits?: number;
}) {
  const delta = before != null && after != null ? after - before : null;
  const fmtValue = (value: number | null) => (value == null ? "—" : value.toFixed(digits));
  const deltaClass =
    delta == null || Math.abs(delta) < 0.5
      ? "text-muted-foreground"
      : delta > 0
        ? "text-rose-500"
        : "text-emerald-600 dark:text-emerald-400";

  return (
    <>
      <span className="truncate text-foreground">{label}:</span>
      <span className="text-right tabular-nums">{fmtValue(before)}</span>
      <span className={`text-right tabular-nums ${deltaClass}`}>
        {delta == null ? "—" : `${delta > 0 ? "+" : ""}${delta.toFixed(digits)}`}
      </span>
      <span className="text-right font-semibold tabular-nums text-foreground">{fmtValue(after)}</span>
    </>
  );
}

function ActivityZoneDistribution({
  powerSecs,
  hrSecs,
  ftp,
  lthr,
  rangeLabel,
}: {
  powerSecs: number[];
  hrSecs: number[];
  ftp: number;
  lthr: number;
  rangeLabel?: string | null;
}) {
  const [metric, setMetric] = useState<"power" | "hr">("power");
  const hasPower = powerSecs.some((s) => s > 0);
  const hasHr = hrSecs.some((s) => s > 0);

  const activeMetric = metric === "power" && hasPower ? "power" : hasHr ? "hr" : hasPower ? "power" : null;

  if (!activeMetric) return null;

  const activeSecs = activeMetric === "power" ? powerSecs : hrSecs;
  const totalSecs = activeSecs.reduce((sum, s) => sum + s, 0);

  const ZONES = activeMetric === "power" ? [
    { label: "Z1 Recuperación", desc: `< ${Math.round(ftp * 0.55)} W`, color: "bg-slate-400" },
    { label: "Z2 Base aeróbica", desc: `${Math.round(ftp * 0.55)} - ${Math.round(ftp * 0.75)} W`, color: "bg-green-500" },
    { label: "Z3 Tempo", desc: `${Math.round(ftp * 0.75)} - ${Math.round(ftp * 0.90)} W`, color: "bg-yellow-500" },
    { label: "Z4 Umbral", desc: `${Math.round(ftp * 0.90)} - ${Math.round(ftp * 1.05)} W`, color: "bg-orange-500" },
    { label: "Z5 VO₂max+", desc: `≥ ${Math.round(ftp * 1.05)} W`, color: "bg-red-500" },
  ] : [
    { label: "Z1 Recup. Activa", desc: `< ${Math.round(lthr * 0.68)} bpm`, color: "bg-slate-400" },
    { label: "Z2 Base Aeróbica", desc: `${Math.round(lthr * 0.68)} - ${Math.round(lthr * 0.83)} bpm`, color: "bg-green-500" },
    { label: "Z3 Tempo", desc: `${Math.round(lthr * 0.83)} - ${Math.round(lthr * 0.94)} bpm`, color: "bg-yellow-500" },
    { label: "Z4 Umbral Láctico", desc: `${Math.round(lthr * 0.94)} - ${Math.round(lthr * 1.05)} bpm`, color: "bg-orange-500" },
    { label: "Z5 VO₂max / Anaeróbico", desc: `≥ ${Math.round(lthr * 1.05)} bpm`, color: "bg-red-500" },
  ];

  function formatSecs(secs: number): string {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    const h = Math.floor(m / 60);
    const min = m % 60;
    if (h > 0) return `${h}h ${min}m`;
    return `${min}:${String(s).padStart(2, "0")}`;
  }

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-base font-semibold">Distribución por Zonas de la Actividad</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            {activeMetric === "power"
              ? `Basado en potencia con un FTP de ${ftp} W`
              : `Basado en frecuencia cardíaca con un LTHR de ${lthr} bpm`
            }
            {rangeLabel ? ` · ${rangeLabel}` : ""}
          </p>
        </div>
        <div className="flex gap-1 border rounded p-0.5 bg-muted/30">
          {hasPower && (
            <button
              onClick={() => setMetric("power")}
              className={`rounded px-2 py-1 text-xs font-semibold transition-all ${activeMetric === "power"
                  ? "bg-background text-foreground shadow-sm border border-border/50"
                  : "text-muted-foreground hover:text-foreground"
                }`}
            >
              Potencia
            </button>
          )}
          {hasHr && (
            <button
              onClick={() => setMetric("hr")}
              className={`rounded px-2 py-1 text-xs font-semibold transition-all ${activeMetric === "hr"
                  ? "bg-background text-foreground shadow-sm border border-border/50"
                  : "text-muted-foreground hover:text-foreground"
                }`}
            >
              FC
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Stacked bar */}
        <div className="h-4 w-full rounded overflow-hidden flex bg-muted/40">
          {activeSecs.map((secs, idx) => {
            const pct = totalSecs > 0 ? (secs / totalSecs) * 100 : 0;
            if (pct === 0) return null;
            return (
              <div
                key={idx}
                className={`${ZONES[idx].color} h-full transition-all`}
                style={{ width: `${pct}%` }}
                title={`${ZONES[idx].label}: ${pct.toFixed(1)}%`}
              />
            );
          })}
        </div>

        {/* Breakdown rows */}
        <div className="space-y-2.5">
          {ZONES.map((z, idx) => {
            const secs = activeSecs[idx] ?? 0;
            const pct = totalSecs > 0 ? (secs / totalSecs) * 100 : 0;
            return (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${z.color}`} />
                    <span className="text-foreground">{z.label}</span>
                    <span className="text-muted-foreground font-normal">({z.desc})</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <span>{formatSecs(secs)}</span>
                    <span className="text-muted-foreground w-10 text-right">{pct.toFixed(1)}%</span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded bg-muted/40 overflow-hidden">
                  <div className={`h-full ${z.color}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Stream chart data preparation ───────────────────────────────────────────────

const TARGET_POINTS = 600;

type TimeRange = [number, number];

/** Índices [inicio, fin] del stream que caen dentro del rango de tiempo. */
function streamIndexRange(
  time: number[] | undefined,
  length: number,
  range: TimeRange | null,
): [number, number] {
  if (length === 0) return [0, -1];
  if (!range) return [0, length - 1];

  let start = 0;
  while (start < length && (time?.[start] == null || time[start]! < range[0])) start++;
  let end = length - 1;
  while (end > start && (time?.[end] == null || time[end]! > range[1])) end--;

  return [Math.min(start, length - 1), Math.max(end, start)];
}

function buildStreamPoints(stream: ActivityStream, range: TimeRange | null = null) {
  const { time, watts, heartrate, cadence, altitude, velocity_smooth } = stream.channels;
  const len = time?.length ?? watts?.length ?? heartrate?.length ?? 0;
  if (len === 0) return [];

  const [startIdx, endIdx] = streamIndexRange(time, len, range);
  const sliceLen = endIdx - startIdx + 1;
  if (sliceLen <= 0) return [];

  const step = Math.max(1, Math.ceil(sliceLen / TARGET_POINTS));
  const points: {
    t: number;
    watts: number | null;
    hr: number | null;
    cadence: number | null;
    alt: number | null;
    speed: number | null;
  }[] = [];

  for (let i = startIdx; i <= endIdx; i += step) {
    points.push({
      t: time?.[i] ?? i,
      watts: watts?.[i] ?? null,
      hr: heartrate?.[i] ?? null,
      cadence: cadence?.[i] ?? null,
      alt: altitude?.[i] ?? null,
      speed: velocity_smooth?.[i] != null ? +(velocity_smooth[i]! * 3.6).toFixed(1) : null,
    });
  }
  return points;
}

// ── Time range filter ───────────────────────────────────────────────────────────

function TimeRangeFilter({
  duration,
  value,
  onChange,
}: {
  duration: number;
  value: TimeRange | null;
  onChange: (next: TimeRange | null) => void;
}) {
  if (duration <= 0) return null;

  const start = value ? value[0] : 0;
  const end = value ? value[1] : duration;
  const step = Math.max(1, Math.round(duration / 600));
  const minGap = Math.max(step, Math.round(duration / 100));

  const presets: { label: string; range: TimeRange | null }[] = [
    { label: "Todo", range: null },
    { label: "1er cuarto", range: [0, Math.round(duration * 0.25)] },
    { label: "2º cuarto", range: [Math.round(duration * 0.25), Math.round(duration * 0.5)] },
    { label: "3er cuarto", range: [Math.round(duration * 0.5), Math.round(duration * 0.75)] },
    { label: "4º cuarto", range: [Math.round(duration * 0.75), duration] },
  ];

  const isActive = (range: TimeRange | null) =>
    range === null
      ? value === null
      : value != null &&
        Math.abs(value[0] - range[0]) <= 1 &&
        Math.abs(value[1] - range[1]) <= 1;

  function setStart(next: number) {
    onChange([Math.max(0, Math.min(next, end - minGap)), end]);
  }

  function setEnd(next: number) {
    onChange([start, Math.min(duration, Math.max(next, start + minGap))]);
  }

  return (
    <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Rango de tiempo
          <span className="font-normal normal-case tracking-normal">
            {value ? `${fmtTime(start)} – ${fmtTime(end)}` : "sesión completa"}
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {presets.map((preset) => (
            <button
              key={preset.label}
              onClick={() => onChange(preset.range)}
              className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                isActive(preset.range)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-accent"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] font-medium text-muted-foreground">
          <span className="flex items-center justify-between">
            <span>Inicio</span>
            <span className="tabular-nums text-foreground">{fmtTime(start)}</span>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, duration - minGap)}
            step={step}
            value={start}
            onChange={(event) => setStart(Number(event.target.value))}
            className="mt-1 w-full accent-primary"
          />
        </label>
        <label className="block text-[11px] font-medium text-muted-foreground">
          <span className="flex items-center justify-between">
            <span>Fin</span>
            <span className="tabular-nums text-foreground">{fmtTime(end)}</span>
          </span>
          <input
            type="range"
            min={minGap}
            max={duration}
            step={step}
            value={end}
            onChange={(event) => setEnd(Number(event.target.value))}
            className="mt-1 w-full accent-primary"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          Mostrando <strong className="text-foreground">{fmtDuration(Math.max(0, end - start))}</strong> de{" "}
          {fmtDuration(duration)}
        </span>
        {value ? (
          <button
            onClick={() => onChange(null)}
            className="rounded border border-border bg-background px-2 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent"
          >
            Quitar filtro
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ── Stream chart component ──────────────────────────────────────────────────────

type StreamChannel = "watts" | "hr" | "cadence" | "alt" | "speed";

const CHANNELS: { key: StreamChannel; label: string; unit: string; color: string; icon: ReactNode }[] = [
  { key: "watts", label: "Potencia", unit: "W", color: "#f97316", icon: <Zap className="h-3.5 w-3.5" /> },
  { key: "hr", label: "Frecuencia cardíaca", unit: "bpm", color: "#ef4444", icon: <Heart className="h-3.5 w-3.5" /> },
  { key: "cadence", label: "Cadencia", unit: "rpm", color: "#8b5cf6", icon: <Activity className="h-3.5 w-3.5" /> },
  { key: "alt", label: "Altitud", unit: "m", color: "#16a34a", icon: <Mountain className="h-3.5 w-3.5" /> },
  { key: "speed", label: "Velocidad", unit: "km/h", color: "#2563eb", icon: <Wind className="h-3.5 w-3.5" /> },
];

const SPLIT_TYPE_LABELS: Record<string, string> = {
  SURFACE_TYPE_PAVED: "Asfalto",
  SURFACE_TYPE_UNPAVED: "Tierra",
  SURFACE_TYPE_UNKNOWN: "Superficie desconocida",
  INTERVAL_ACTIVE: "Intervalos activos",
  INTERVAL_REST: "Recuperaciones",
};

function StreamChart({
  points,
  channel,
  selection,
  hoverRange,
  onHoverRange,
  onSelectRange,
}: {
  points: ReturnType<typeof buildStreamPoints>;
  channel: (typeof CHANNELS)[number];
  selection: TimeRange | null;
  hoverRange: TimeRange | null;
  onHoverRange: (range: TimeRange | null) => void;
  onSelectRange: (range: TimeRange) => void;
}) {
  const dragStart = useRef<number | null>(null);
  const liveRange = useRef<TimeRange | null>(null);
  const hasData = points.some((p) => p[channel.key] != null);
  if (!hasData) return null;

  const commit = () => {
    const range = liveRange.current;
    if (range) onSelectRange(range);
    else if (dragStart.current != null) onSelectRange([dragStart.current, dragStart.current]);
    dragStart.current = null;
    liveRange.current = null;
    onHoverRange(null);
  };

  const active = hoverRange ?? selection;
  const overlay = selectionOverlay(points, active);

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm flex items-center gap-1.5" style={{ color: channel.color }}>
          {channel.icon}
          {channel.label}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div
          className="relative select-none"
          onMouseDown={(event) => {
            const t = pointerTime(event, points);
            dragStart.current = t;
            liveRange.current = [t, t];
            onHoverRange([t, t]);
          }}
          onMouseMove={(event) => {
            const start = dragStart.current;
            if (start == null) return;
            const t = pointerTime(event, points);
            liveRange.current = [Math.min(start, t), Math.max(start, t)];
            onHoverRange(liveRange.current);
          }}
          onMouseUp={commit}
          onMouseLeave={() => {
            if (dragStart.current != null) commit();
          }}
        >
          <ResponsiveContainer width="100%" height={140}>
            <BarChart
              data={points}
              margin={{ top: 4, right: 4, bottom: 0, left: -12 }}
              barCategoryGap={0}
              style={{ cursor: "crosshair" }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="t"
                tick={{ fontSize: 10 }}
                tickFormatter={fmtTime}
                interval="preserveStartEnd"
                minTickGap={60}
              />
              <YAxis tick={{ fontSize: 10 }} width={34} />
              <Tooltip
                contentStyle={{ fontSize: 11 }}
                labelFormatter={(v) => `Tiempo: ${fmtTime(Number(v))}`}
                formatter={(v: number) => [`${v} ${channel.unit}`, channel.label]}
              />
              <Bar
                dataKey={channel.key}
                fill={channel.color}
                fillOpacity={0.85}
                maxBarSize={6}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
          {overlay ? (
            <div
              className="pointer-events-none absolute bottom-6 top-0 border-x border-primary/50 bg-primary/15"
              style={overlay}
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Multi-channel chart ─────────────────────────────────────────────────────────

function MultiChannelChart({
  points,
  activeChannels,
  selection,
  hoverRange,
  onHoverRange,
  onSelectRange,
}: {
  points: ReturnType<typeof buildStreamPoints>;
  activeChannels: Set<StreamChannel>;
  selection: TimeRange | null;
  hoverRange: TimeRange | null;
  onHoverRange: (range: TimeRange | null) => void;
  onSelectRange: (range: TimeRange) => void;
}) {
  const dragStart = useRef<number | null>(null);
  const liveRange = useRef<TimeRange | null>(null);
  if (points.length === 0) return null;

  const commit = () => {
    const range = liveRange.current;
    if (range) onSelectRange(range);
    else if (dragStart.current != null) onSelectRange([dragStart.current, dragStart.current]);
    dragStart.current = null;
    liveRange.current = null;
    onHoverRange(null);
  };

  const active = hoverRange ?? selection;
  const overlay = selectionOverlay(points, active);
  const units: Record<string, string> = {
    Potencia: "W",
    "Frecuencia cardíaca": "bpm",
    Cadencia: "rpm",
    Altitud: "m",
    Velocidad: "km/h",
  };

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm">Multi-canal</CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Arrastra sobre la gráfica para marcar un tramo (vuelta) y analizarlo.
        </p>
      </CardHeader>
      <CardContent className="pt-0">
        <div
          className="relative select-none"
          onMouseDown={(event) => {
            const t = pointerTime(event, points);
            dragStart.current = t;
            liveRange.current = [t, t];
            onHoverRange([t, t]);
          }}
          onMouseMove={(event) => {
            const start = dragStart.current;
            if (start == null) return;
            const t = pointerTime(event, points);
            liveRange.current = [Math.min(start, t), Math.max(start, t)];
            onHoverRange(liveRange.current);
          }}
          onMouseUp={commit}
          onMouseLeave={() => {
            if (dragStart.current != null) commit();
          }}
        >
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart
              data={points}
              margin={{ top: 6, right: 4, bottom: 0, left: -14 }}
              style={{ cursor: "crosshair" }}
            >
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis
              dataKey="t"
              tick={{ fontSize: 10 }}
              tickFormatter={fmtTime}
              interval="preserveStartEnd"
              minTickGap={60}
            />
            <YAxis yAxisId="power" tick={{ fontSize: 10 }} width={36} />
            <YAxis yAxisId="hr" orientation="right" tick={{ fontSize: 10 }} width={34} />
            <YAxis yAxisId="cadence" hide domain={[0, "dataMax"]} />
            <YAxis yAxisId="speed" hide domain={[0, "dataMax"]} />
            <YAxis yAxisId="alt" hide domain={["dataMin - 10", "dataMax + 10"]} />
            <Tooltip
              contentStyle={{ fontSize: 11 }}
              labelFormatter={(v) => `Tiempo: ${fmtTime(Number(v))}`}
              formatter={(v: number, name: string) => [`${Math.round(v * 10) / 10} ${units[name] ?? ""}`, name]}
            />
            {activeChannels.has("watts") ? (
              <Bar
                yAxisId="power"
                dataKey="watts"
                name="Potencia"
                fill="#f97316"
                fillOpacity={0.7}
                maxBarSize={5}
                isAnimationActive={false}
              />
            ) : null}
            {activeChannels.has("hr") ? (
              <Line
                yAxisId="hr"
                type="monotone"
                dataKey="hr"
                name="Frecuencia cardíaca"
                stroke="#ef4444"
                dot={false}
                strokeWidth={1.4}
                isAnimationActive={false}
              />
            ) : null}
            {activeChannels.has("cadence") ? (
              <Line
                yAxisId="cadence"
                type="monotone"
                dataKey="cadence"
                name="Cadencia"
                stroke="#8b5cf6"
                dot={false}
                strokeWidth={1.2}
                isAnimationActive={false}
              />
            ) : null}
            {activeChannels.has("speed") ? (
              <Line
                yAxisId="speed"
                type="monotone"
                dataKey="speed"
                name="Velocidad"
                stroke="#2563eb"
                dot={false}
                strokeWidth={1.2}
                isAnimationActive={false}
              />
            ) : null}
            {activeChannels.has("alt") ? (
              <Line
                yAxisId="alt"
                type="monotone"
                dataKey="alt"
                name="Altitud"
                stroke="#16a34a"
                dot={false}
                strokeWidth={1.2}
                isAnimationActive={false}
              />
            ) : null}
          </ComposedChart>
          </ResponsiveContainer>
          {overlay ? (
            <div
              className="pointer-events-none absolute bottom-6 top-0 border-x border-primary/50 bg-primary/15"
              style={overlay}
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Selection analysis panel ────────────────────────────────────────────────────

function SelectionPanel({
  stream,
  selection,
  ftp,
  weightKg,
  onClear,
  onSave,
  onZoom,
}: {
  stream: ActivityStream;
  selection: TimeRange;
  ftp: number | null;
  weightKg: number | null;
  onClear: () => void;
  onSave: () => void;
  onZoom: () => void;
}) {
  if (selection[1] - selection[0] < 1) {
    const sample = sampleAt(stream, selection[0]);
    if (!sample) return null;
    const items: { label: string; value: string }[] = [
      { label: "Potencia", value: sample.watts != null ? `${Math.round(sample.watts)} W` : "—" },
      { label: "FC", value: sample.hr != null ? `${Math.round(sample.hr)} bpm` : "—" },
      { label: "Cadencia", value: sample.cadence != null ? `${Math.round(sample.cadence)} rpm` : "—" },
      { label: "Velocidad", value: sample.speed != null ? `${sample.speed.toFixed(1)} km/h` : "—" },
      { label: "Altitud", value: sample.alt != null ? `${Math.round(sample.alt)} m` : "—" },
    ];
    return (
      <Card className="border-primary/40 bg-primary/5">
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">
            Punto {fmtTime(sample.t)}
          </span>
          {items.map((item) => (
            <span key={item.label} className="text-xs text-muted-foreground">
              {item.label}: <strong className="tabular-nums text-foreground">{item.value}</strong>
            </span>
          ))}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={onClear}>
            Quitar marca
          </Button>
        </CardContent>
      </Card>
    );
  }

  const stats = lapStats(stream, selection, ftp, weightKg);

  return (
    <Card className="border-primary/40">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 px-4 pb-2 pt-3">
        <div>
          <CardTitle className="text-sm">Tramo seleccionado</CardTitle>
          <p className="text-[11px] text-muted-foreground">
            {fmtTime(stats.start)} – {fmtTime(stats.end)} · {fmtDuration(stats.duration)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={onZoom}>
            Ampliar
          </Button>
          <Button size="sm" onClick={onSave}>
            Guardar vuelta
          </Button>
          <Button size="sm" variant="ghost" onClick={onClear}>
            Quitar
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-3 gap-3 px-4 pb-4 pt-0 sm:grid-cols-4 lg:grid-cols-6">
        <StatCard label="Duración" value={fmtClock(stats.duration)} />
        <StatCard
          label="Distancia"
          value={stats.distance != null ? `${(stats.distance / 1000).toFixed(2)} km` : "—"}
        />
        <StatCard
          label="Pot. media"
          value={stats.avgPower != null ? String(Math.round(stats.avgPower)) : "—"}
          unit="W"
          color="text-orange-600"
        />
        <StatCard
          label="NP"
          value={stats.np != null ? String(Math.round(stats.np)) : "—"}
          unit="W"
          color="text-orange-600"
        />
        <StatCard label="Pmax" value={stats.maxPower != null ? String(Math.round(stats.maxPower)) : "—"} unit="W" />
        <StatCard
          label="FC media"
          value={stats.avgHr != null ? String(Math.round(stats.avgHr)) : "—"}
          unit="bpm"
          color="text-red-500"
          sub={stats.maxHr != null ? `máx ${Math.round(stats.maxHr)}` : undefined}
        />
        <StatCard
          label="Cadencia"
          value={stats.avgCadence != null ? String(Math.round(stats.avgCadence)) : "—"}
          unit="rpm"
        />
        <StatCard
          label="Vel. media"
          value={stats.avgSpeed != null ? stats.avgSpeed.toFixed(1) : "—"}
          unit="km/h"
        />
        <StatCard label="Desnivel +" value={String(Math.round(stats.elevationGain))} unit="m" />
        <StatCard
          label="Trabajo"
          value={stats.kilojoules != null ? String(Math.round(stats.kilojoules)) : "—"}
          unit="kJ"
        />
        <StatCard
          label="TSS est."
          value={stats.tss != null ? String(Math.round(stats.tss)) : "—"}
          color="text-amber-600"
        />
        <StatCard
          label="W/kg"
          value={stats.wattsPerKg != null ? stats.wattsPerKg.toFixed(2) : "—"}
        />
      </CardContent>
    </Card>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────────

export default function ActivityDetailPage({ readOnly = false }: { readOnly?: boolean } = {}) {
  const { activityId, userId: athleteIdParam } = useParams<{ activityId: string; userId?: string }>();
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  const numId = activityId ? parseInt(activityId, 10) : 0;
  const athleteId = athleteIdParam ? parseInt(athleteIdParam, 10) : null;
  const isAdminView = athleteId != null;
  const [comparisonPeriod, setComparisonPeriod] = useState<ActivityPowerCurvePeriod>(90);

  // All hooks at top level — no conditional calls; only one set is enabled at a time
  const ownDetail = useActivityDetail(isAdminView ? null : (numId || null));
  const adminDetail = useAdminActivityDetail(athleteId ?? 0, numId, isAdminView && !!numId);
  const ownStream = useActivityStream(isAdminView ? null : (numId || null));
  const adminStream = useAdminActivityStream(athleteId ?? 0, numId, isAdminView && !!numId);
  const { data: activity, isLoading, isError } = isAdminView ? adminDetail : ownDetail;
  const ownDelete = useDeleteActivity();
  const adminDelete = useAdminDeleteActivity(athleteId ?? 0);
  const [deleting, setDeleting] = useState(false);
  const scopedUserId = isAdminView ? athleteId : null;
  const ownActivityCurve = useScopedPowerCurve(scopedUserId, { activityId: numId }, { enabled: !!numId });
  const ownCurve90d = useScopedPowerCurve(
    scopedUserId,
    { days: 90 },
    { enabled: !!numId },
  );
  const ownCurve180d = useScopedPowerCurve(
    scopedUserId,
    { days: 180 },
    { enabled: !!numId },
  );
  const ownCurve365d = useScopedPowerCurve(
    scopedUserId,
    { days: 365 },
    { enabled: !!numId },
  );
  const ownCurveAll = useScopedPowerCurve(
    scopedUserId,
    undefined,
    { enabled: !!numId },
  );

  const ownAnalysis = useWorkoutAnalysisReport(activity?.date ?? "", resolveActivityFtp(activity));
  const adminAnalysis = useAthleteWorkoutAnalysisReport(athleteId ?? 0, activity?.date ?? "", resolveActivityFtp(activity));
  const { download: downloadPdf, isLoading: pdfLoading } = isAdminView ? adminAnalysis : ownAnalysis;
  const { data: stream, isLoading: streamLoading } = isAdminView ? adminStream : ownStream;
  const [activeChannels, setActiveChannels] = useState<Set<StreamChannel>>(
    new Set(["watts", "hr", "cadence", "alt", "speed"])
  );
  const [timeRange, setTimeRange] = useState<TimeRange | null>(null);
  const [activeTab, setActiveTab] = useState<"analizar" | "potencia" | "vueltas">("analizar");
  /** Tramo (lap) marcado sobre las gráficas. */
  const [selection, setSelection] = useState<TimeRange | null>(null);
  /** Rango que se está arrastrando ahora mismo (se comparte entre gráficas). */
  const [hoverRange, setHoverRange] = useState<TimeRange | null>(null);
  const [savedLaps, setSavedLaps] = useState<{ id: number; range: TimeRange }[]>([]);
  const lapSequence = useRef(0);

  // Al cambiar de actividad, el rango temporal vuelve a "sesión completa".
  useEffect(() => {
    setTimeRange(null);
    setSelection(null);
    setHoverRange(null);
    setSavedLaps([]);
    lapSequence.current = 0;
  }, [numId]);

  const ownFormTimeline = useFormTimeline(400, !isAdminView);
  const adminFormTimeline = useAthleteFormTimeline(athleteId ?? 0, 400, isAdminView);
  const formTimeline = isAdminView ? adminFormTimeline.data : ownFormTimeline.data;
  // IMPORTANT: useMemo must be called before any early returns to comply with React's rules of hooks.
  const powerCurveRows = useMemo(
    () => buildActivityPowerCurveRows(ownActivityCurve.data, ownCurve90d.data, ownCurve180d.data, ownCurve365d.data, ownCurveAll.data),
    [ownActivityCurve.data, ownCurve90d.data, ownCurve180d.data, ownCurve365d.data, ownCurveAll.data],
  );

  function toggleChannel(key: StreamChannel) {
    setActiveChannels((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function handleSelectRange(range: TimeRange) {
    const start = Math.round(range[0]);
    const end = Math.round(range[1]);
    setSelection(end - start < 1 ? [start, start] : [start, end]);
  }

  function saveSelectionAsLap() {
    if (!selection || selection[1] - selection[0] < 1) return;
    lapSequence.current += 1;
    setSavedLaps((prev) => [...prev, { id: lapSequence.current, range: selection }]);
  }

  function analyzeLap(range: TimeRange) {
    setSelection(range);
    setTimeRange(range);
    setHoverRange(null);
    setActiveTab("analizar");
  }

  async function handleDeleteActivity() {
    if (!numId) return;
    const label = `${activity?.name ?? "Actividad"}${activity ? ` · ${fmtDate(activity.date)}` : ""}`;
    const confirmed = window.confirm(
      `¿Borrar la actividad "${label}"?\n\n` +
        "Se eliminará de la plataforma y no volverá a importarse en las próximas sincronizaciones. " +
        "Esta acción no se puede deshacer."
    );
    if (!confirmed) return;
    setDeleting(true);
    try {
      if (isAdminView && athleteId) {
        await adminDelete.mutateAsync(numId);
        navigate(`/athletes/${athleteId}/training`, { replace: true });
      } else {
        await ownDelete.mutateAsync(numId);
        navigate("/training", { replace: true });
      }
    } catch {
      setDeleting(false);
      window.alert("No se pudo borrar la actividad. Inténtalo de nuevo.");
    }
  }

  if (isAdminView && role === "coach" && !readOnly) {
    return <Navigate to={`/coach/${athleteId}`} replace />;
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SectionHero badge="Actividad" title="Detalle de actividad" description="Cargando analisis completo de la sesion." chips={["Carga", "Potencia", "FC", "Stream"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate(-1)}>← Volver</Button>} />
        <p className="text-sm text-muted-foreground">Cargando actividad…</p>
      </div>
    );
  }

  if (isError || !activity) {
    return (
      <div className="space-y-4">
        <SectionHero badge="Actividad" title="Detalle de actividad" description="No se pudo cargar la actividad seleccionada." chips={["Carga", "Potencia", "FC", "Stream"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate(-1)}>← Volver</Button>} />
        <p className="text-sm text-destructive">Actividad no encontrada.</p>
      </div>
    );
  }

  const sources: string[] = activity.sources ?? [activity.source];
  const streamTimes = stream?.channels?.time;
  const streamDuration =
    streamTimes && streamTimes.length > 0 && streamTimes[streamTimes.length - 1] != null
      ? Number(streamTimes[streamTimes.length - 1])
      : activity.moving_time_seconds ?? 0;

  const clampedRange: TimeRange | null =
    timeRange != null && streamDuration > 0
      ? [
          Math.max(0, Math.min(timeRange[0], streamDuration)),
          Math.max(0, Math.min(timeRange[1], streamDuration)),
        ]
      : null;
  const activeRange: TimeRange | null =
    clampedRange && clampedRange[1] - clampedRange[0] >= 1 ? clampedRange : null;
  const rangeLabel = activeRange ? `${fmtTime(activeRange[0])} – ${fmtTime(activeRange[1])}` : null;

  const streamPoints = stream ? buildStreamPoints(stream, activeRange) : [];
  const hasStream = streamPoints.length > 0;
  const powerCurveLoading = ownActivityCurve.isLoading || ownCurve90d.isLoading || ownCurve180d.isLoading || ownCurve365d.isLoading || ownCurveAll.isLoading;
  const comparisonConfig: ActivityPowerCurveConfig = comparisonPeriod === 90
    ? { title: "Actividad vs ultimos 90 dias", label: "Ultimos 90 dias", comparisonKey: "comparison90" as const, equalKey: "equal90" as const }
    : comparisonPeriod === 180
      ? { title: "Actividad vs ultimos 180 dias", label: "Ultimos 180 dias", comparisonKey: "comparison180" as const, equalKey: "equal180" as const }
      : comparisonPeriod === 365
        ? { title: "Actividad vs ultimos 365 dias", label: "Ultimos 365 dias", comparisonKey: "comparison365" as const, equalKey: "equal365" as const }
        : { title: "Actividad vs historico completo", label: "Historico completo", comparisonKey: "comparisonAll" as const, equalKey: "equalAll" as const };

  // Effective IF: prefer DB value, fall back to icu_intensity (percentage → ratio)
  const effectiveIF: number | null =
    activity.intensity_factor ??
    (activity.raw_data?.icu_intensity != null ? Number(activity.raw_data.icu_intensity) / 100 : null);

  // TSS por hora: sale del TSS disponible (potencia o pulso) y la duración en movimiento
  const tssPerHour: number | null =
    activity.training_load != null && activity.moving_time_seconds
      ? activity.training_load / (activity.moving_time_seconds / 3600)
      : null;
  const tssSource: string | null = (activity.raw_data?.tss_source as string | undefined) ?? null;

  // 1. Resolve FTP
  let ftp = 250; // default
  if (activity.normalized_power_watts && effectiveIF) {
    ftp = Math.round(activity.normalized_power_watts / effectiveIF);
  } else if (activity.avg_power_watts && effectiveIF) {
    ftp = Math.round(activity.avg_power_watts / effectiveIF);
  } else if (activity.raw_data?.icu_ftp) {
    ftp = Number(activity.raw_data.icu_ftp);
  } else if (activity.raw_data?.ftp) {
    ftp = Number(activity.raw_data.ftp);
  }

  // 2. Resolve LTHR (Lactate Threshold HR) or Max HR
  let lthr = 165; // default LTHR
  if (activity.raw_data?.icu_lthr) {
    lthr = Number(activity.raw_data.icu_lthr);
  } else if (activity.raw_data?.lthr) {
    lthr = Number(activity.raw_data.lthr);
  } else if (activity.avg_heart_rate) {
    lthr = Math.round(activity.avg_heart_rate / 0.85); // typical LTHR ratio
  }

  // Calculate Power Zones from stream or raw data
  let powerZonesSecs = [0, 0, 0, 0, 0];
  const wattsStream = stream?.channels?.watts;
  if (wattsStream && wattsStream.length > 0) {
    const pZONES = [
      { max: ftp * 0.55 },
      { max: ftp * 0.75 },
      { max: ftp * 0.90 },
      { max: ftp * 1.05 },
      { max: Infinity },
    ];
    const [zoneStart, zoneEnd] = streamIndexRange(streamTimes, wattsStream.length, activeRange);
    for (let i = zoneStart; i <= zoneEnd; i++) {
      const w = wattsStream[i];
      if (w != null) {
        const zoneIdx = pZONES.findIndex((z) => w < z.max);
        if (zoneIdx !== -1) {
          powerZonesSecs[zoneIdx]++;
        }
      }
    }
  } else if (activity.raw_data?.time_in_zones && Array.isArray(activity.raw_data.time_in_zones)) {
    const tiz = activity.raw_data.time_in_zones;
    if (tiz.length >= 5) {
      powerZonesSecs = [
        tiz[0] ?? 0,
        tiz[1] ?? 0,
        tiz[2] ?? 0,
        tiz[3] ?? 0,
        tiz.slice(4).reduce((sum: number, v: number) => sum + (v ?? 0), 0)
      ];
    }
  }

  // Calculate HR Zones from stream or raw data
  let hrZonesSecs = [0, 0, 0, 0, 0];
  const hrStream = stream?.channels?.heartrate;
  if (hrStream && hrStream.length > 0) {
    const hrZONES = [
      { max: lthr * 0.68 },
      { max: lthr * 0.83 },
      { max: lthr * 0.94 },
      { max: lthr * 1.05 },
      { max: Infinity },
    ];
    const [zoneStart, zoneEnd] = streamIndexRange(streamTimes, hrStream.length, activeRange);
    for (let i = zoneStart; i <= zoneEnd; i++) {
      const hr = hrStream[i];
      if (hr != null) {
        const zoneIdx = hrZONES.findIndex((z) => hr < z.max);
        if (zoneIdx !== -1) {
          hrZonesSecs[zoneIdx]++;
        }
      }
    }
  } else if (activity.raw_data?.hr_time_in_zones && Array.isArray(activity.raw_data.hr_time_in_zones)) {
    const htiz = activity.raw_data.hr_time_in_zones;
    if (htiz.length >= 5) {
      hrZonesSecs = [
        htiz[0] ?? 0,
        htiz[1] ?? 0,
        htiz[2] ?? 0,
        htiz[3] ?? 0,
        htiz.slice(4).reduce((sum: number, v: number) => sum + (v ?? 0), 0)
      ];
    }
  }

  const avgSpeedKmh =
    activity.distance_meters && activity.moving_time_seconds
      ? (activity.distance_meters / 1000) / (activity.moving_time_seconds / 3600)
      : null;
  // AP real = trabajo mecánico / tiempo en movimiento (coincide con kJ y con el VI clásico).
  const derivedAvgPower =
    activity.kilojoules != null && activity.moving_time_seconds
      ? (activity.kilojoules * 1000) / activity.moving_time_seconds
      : activity.avg_power_watts;
  const variabilityIndex =
    activity.normalized_power_watts && derivedAvgPower
      ? activity.normalized_power_watts / derivedAvgPower
      : null;

  // ── Resumen: tiempos, desnivel y métricas de rendimiento ──────────────────
  const raw = activity.raw_data as Record<string, unknown> | null | undefined;
  const numFromRaw = (key: string): number | null => {
    const value = raw?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };

  const movingSeconds = activity.moving_time_seconds ?? streamDuration;
  const elapsedSeconds = numFromRaw("elapsedDuration") ?? numFromRaw("elapsed_time") ?? streamDuration;
  const inactiveSeconds = Math.max(0, elapsedSeconds - movingSeconds);

  const streamElevation = elevationDelta(stream?.channels?.altitude);
  const elevationGain =
    numFromRaw("elevationGain") ?? numFromRaw("total_elevation_gain") ?? (streamElevation.gain || null);
  const elevationLoss =
    numFromRaw("elevationLoss") ?? numFromRaw("total_elevation_loss") ?? (streamElevation.loss || null);

  const weightKg = numFromRaw("icu_weight");
  const wattsPerKg = weightKg && derivedAvgPower ? derivedAvgPower / weightKg : null;
  const vam = elevationGain != null && movingSeconds > 0 ? elevationGain / (movingSeconds / 3600) : null;
  const gradient =
    elevationGain != null && activity.distance_meters ? (elevationGain / activity.distance_meters) * 100 : null;
  const decoupling =
    numFromRaw("decoupling") ??
    computeDecoupling(
      stream?.channels?.watts,
      stream?.channels?.heartrate,
      stream?.channels?.time,
      activeRange,
    );

  // Rendimiento: CTL/ATL del día de la actividad (timeline) con respaldo en raw_data.
  const formByDate = new Map(
    (formTimeline ?? []).map((row) => [row.date.slice(0, 10), row] as const),
  );
  const activityDay = activity.date.slice(0, 10);
  const previousDay = shiftIsoDate(activityDay, -1);
  const dayRow = formByDate.get(activityDay);
  const prevDayRow = formByDate.get(previousDay);
  const ctlAfter = dayRow?.ctl ?? numFromRaw("icu_ctl");
  const atlAfter = dayRow?.atl ?? numFromRaw("icu_atl");
  const ctlBefore = prevDayRow?.ctl ?? ctlAfter;
  const atlBefore = prevDayRow?.atl ?? atlAfter;
  const tsbAfter = ctlAfter != null && atlAfter != null ? ctlAfter - atlAfter : null;
  const tsbRounded = tsbAfter != null ? Math.round(tsbAfter) : null;
  const formLabel =
    tsbRounded == null
      ? "Sin datos"
      : tsbRounded >= 10
        ? "Fresco"
        : tsbRounded >= -10
          ? "Neutro"
          : tsbRounded >= -30
            ? "Cargado"
            : "Sobrecarga";
  const formPosition =
    tsbRounded == null ? 50 : Math.max(0, Math.min(100, ((tsbRounded + 30) / 60) * 100));
  const formTone =
    tsbRounded == null
      ? "text-muted-foreground"
      : tsbRounded >= 10
        ? "text-emerald-600 dark:text-emerald-400"
        : tsbRounded >= -10
          ? "text-amber-600 dark:text-amber-400"
          : "text-rose-600 dark:text-rose-400";

  // Intervalos / superficies que entrega Intervals.icu.
  const splitSummaries = Array.isArray(raw?.splitSummaries)
    ? (raw.splitSummaries as Record<string, unknown>[])
    : [];


  return (
    <div className="space-y-5">

      <SectionHero
        badge="Session Detail"
        title={activity.name ?? "Actividad"}
        description={
          <span className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${activityTypeColor(activity.activity_type).bg} ${activityTypeColor(activity.activity_type).text}`}>
              {activityTypeLabel(activity.activity_type)}
            </span>
            <span>{fmtDate(activity.date)}</span>
          </span>
        }
        chips={sources.map((s) => (s === "intervals_icu" ? "Intervals.icu" : "Garmin"))}
        actions={<><Button variant="ghost" size="sm" onClick={() => navigate(-1)}>← Volver</Button><Button variant="outline" size="sm" onClick={downloadPdf} disabled={pdfLoading || !numId || (isAdminView && !readOnly)}>{pdfLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <FileDown className="h-4 w-4 mr-1.5" />}PDF</Button>{!readOnly && <Button variant="outline" size="sm" onClick={handleDeleteActivity} disabled={deleting} className="">{deleting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Trash2 className="h-4 w-4 mr-1.5" />}Borrar</Button>}</>}
      />

      <CoachReadingCard activityId={numId} userId={scopedUserId} />

      <div className="grid items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        {/* ── Resumen ─────────────────────────────────────────────────────── */}
        <aside className="space-y-3 xl:sticky xl:top-4">
          <h3 className="text-base font-semibold">Resumen</h3>

          <SummarySection title="Estadísticas del entrenamiento">
            <div className="grid grid-cols-3 gap-3">
              <StatCard label="Duración" value={fmtClock(movingSeconds)} />
              <StatCard
                label="Distancia"
                value={fmtDistance(activity.distance_meters)}
                color="text-blue-600"
                sub={avgSpeedKmh != null ? `${avgSpeedKmh.toFixed(1)} km/h` : undefined}
              />
              <StatCard
                label="TSS"
                value={activity.training_load != null ? String(Math.round(activity.training_load)) : "—"}
                color="text-amber-600"
                sub={
                  tssPerHour != null
                    ? `${(Math.round(tssPerHour * 10) / 10).toString()}/h${tssSource === "hr" ? " · pulso" : ""}`
                    : tssNote(activity.training_load).note
                }
              />
            </div>
          </SummarySection>

          <SummarySection title="Tiempo">
            <div className="grid grid-cols-3 gap-3">
              <StatCard label="Transcurrido" value={fmtClock(elapsedSeconds)} />
              <StatCard label="En movimiento" value={fmtClock(movingSeconds)} />
              <StatCard label="Inactivo" value={fmtClock(inactiveSeconds)} />
            </div>
          </SummarySection>

          <SummarySection title="Métricas adicionales">
            <div className="grid grid-cols-3 gap-x-3 gap-y-4">
              <StatCard
                label="Trabajo"
                value={activity.kilojoules != null ? String(Math.round(activity.kilojoules)) : "—"}
                unit="kJ"
              />
              <StatCard
                label="NP"
                value={
                  activity.normalized_power_watts != null
                    ? String(Math.round(activity.normalized_power_watts))
                    : "—"
                }
                unit="W"
                color="text-orange-600"
                sub={npNote(effectiveIF).note}
                subClass={noteToneClass(npNote(effectiveIF).tone)}
              />
              <StatCard
                label="VI"
                value={variabilityIndex != null ? variabilityIndex.toFixed(2) : "—"}
                sub={viNote(variabilityIndex).note}
                subClass={noteToneClass(viNote(variabilityIndex).tone)}
              />
              <StatCard
                label="W/kg"
                value={wattsPerKg != null ? wattsPerKg.toFixed(2) : "—"}
                sub="AP / peso"
              />
              <StatCard
                label="FC media"
                value={activity.avg_heart_rate != null ? String(Math.round(activity.avg_heart_rate)) : "—"}
                unit="bpm"
                color="text-red-500"
              />
              <StatCard
                label="Pw:Hr"
                value={decoupling != null ? `${decoupling.toFixed(1)}%` : "—"}
                sub="desacople potencia/FC"
              />
              <StatCard
                label="EF"
                value={activity.efficiency_factor != null ? activity.efficiency_factor.toFixed(2) : "—"}
                sub={efNote(activity.efficiency_factor).note}
                subClass={noteToneClass(efNote(activity.efficiency_factor).tone)}
              />
              <StatCard
                label="Desnivel +"
                value={elevationGain != null ? String(Math.round(elevationGain)) : "—"}
                unit="m"
              />
              <StatCard
                label="Desnivel −"
                value={elevationLoss != null ? String(Math.round(elevationLoss)) : "—"}
                unit="m"
              />
              <StatCard label="VAM" value={vam != null ? String(Math.round(vam)) : "—"} unit="m/h" />
              <StatCard label="Pendiente" value={gradient != null ? `${gradient.toFixed(1)}%` : "—"} />
              <StatCard
                label="IF"
                value={effectiveIF != null ? effectiveIF.toFixed(2) : "—"}
                color={ifColor(effectiveIF)}
                sub={ifZoneLabel(effectiveIF)}
                title={ifSessionNote(effectiveIF).note}
              />
            </div>
          </SummarySection>

          <SummarySection
            title="Métricas de rendimiento"
            hint="Cómo afectó el entrenamiento a tu estado físico y fatiga."
          >
            <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 gap-y-2 text-[11px]">
              <span />
              <span className="text-right text-muted-foreground">Antes</span>
              <span className="text-right text-muted-foreground">Var.</span>
              <span className="text-right text-muted-foreground">Después</span>
              <PerformanceRow label="Estado físico" before={ctlBefore} after={ctlAfter} />
              <PerformanceRow label="Fatiga" before={atlBefore} after={atlAfter} />
            </div>

            <div className="mt-4 border-t pt-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-foreground">Forma de hoy</span>
                <span className={`text-lg font-bold tabular-nums ${formTone}`}>{tsbRounded ?? "—"}</span>
              </div>
              <p className={`text-xs font-semibold ${formTone}`}>{formLabel}</p>
              <div className="relative mt-1.5 h-1.5 rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400">
                <span
                  className="absolute -top-1 h-3.5 w-1.5 -translate-x-1/2 rounded-sm bg-foreground"
                  style={{ left: `${formPosition}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                <span>Sobrecarga</span>
                <span>Recarga</span>
              </div>
            </div>
          </SummarySection>
        </aside>

        {/* ── Análisis ────────────────────────────────────────────────────── */}
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-1 border-b">
            {[
              { id: "analizar" as const, label: "Analizar" },
              { id: "potencia" as const, label: "Potencia" },
              { id: "vueltas" as const, label: "Comparación de vueltas" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                  activeTab === tab.id
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "analizar" ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold">Series de la sesión</h3>
                {stream && (
                  <span className="text-xs text-muted-foreground">
                    {stream.sample_count.toLocaleString()} muestras
                  </span>
                )}
              </div>

              {streamLoading ? (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin inline mr-2" />Cargando datos de stream…
                  </CardContent>
                </Card>
              ) : !hasStream ? (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    Sin datos de stream para esta actividad. Los datos segundo a segundo se recopilan automáticamente durante la sincronización con Intervals.icu para actividades de los últimos 60 días.
                  </CardContent>
                </Card>
              ) : (
                <>
                  <TimeRangeFilter
                    duration={streamDuration}
                    value={activeRange}
                    onChange={(next) => {
                      setTimeRange(next);
                      setSelection(null);
                      setHoverRange(null);
                    }}
                  />

                  {selection && stream ? (
                    <SelectionPanel
                      stream={stream}
                      selection={selection}
                      ftp={ftp}
                      weightKg={weightKg}
                      onClear={() => setSelection(null)}
                      onSave={saveSelectionAsLap}
                      onZoom={() => setTimeRange(selection)}
                    />
                  ) : null}

                  <div className="flex flex-wrap gap-1.5">
                    {CHANNELS.map((ch) => {
                      const available = streamPoints.some((p) => p[ch.key] != null);
                      if (!available) return null;
                      const on = activeChannels.has(ch.key);
                      return (
                        <button
                          key={ch.key}
                          onClick={() => toggleChannel(ch.key)}
                          className={`flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                            on
                              ? "border-transparent text-white"
                              : "border-border text-muted-foreground hover:bg-accent"
                          }`}
                          style={on ? { backgroundColor: ch.color } : undefined}
                        >
                          {ch.icon}
                          {ch.label}
                        </button>
                      );
                    })}
                  </div>

                  <MultiChannelChart
                    points={streamPoints}
                    activeChannels={activeChannels}
                    selection={selection}
                    hoverRange={hoverRange}
                    onHoverRange={setHoverRange}
                    onSelectRange={handleSelectRange}
                  />

                  <div className="space-y-3">
                    {CHANNELS.filter((ch) => activeChannels.has(ch.key)).map((ch) => (
                      <StreamChart
                        key={ch.key}
                        points={streamPoints}
                        channel={ch}
                        selection={selection}
                        hoverRange={hoverRange}
                        onHoverRange={setHoverRange}
                        onSelectRange={handleSelectRange}
                      />
                    ))}
                  </div>
                </>
              )}

              <div className="space-y-3">
                <div>
                  <h3 className="text-base font-semibold">Curva de potencia de la actividad</h3>
                  <p className="text-sm text-muted-foreground">
                    Comparación de la actividad contra el mejor registro del periodo que elijas.
                  </p>
                </div>
                <ActivityPowerCurveComparison
                  loading={powerCurveLoading}
                  period={comparisonPeriod}
                  onPeriodChange={setComparisonPeriod}
                  config={comparisonConfig}
                  rows={powerCurveRows}
                />
              </div>

              <CyclingDynamicsCard
                stream={stream}
                garminActivityId={activity.source_external_ids?.garmin ?? null}
              />
            </div>
          ) : null}

          {activeTab === "potencia" ? (
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-semibold">Curva de potencia de la actividad</h3>
                <p className="text-sm text-muted-foreground">
                  Comparación de la actividad contra el mejor registro del periodo que elijas.
                </p>
              </div>

              <ActivityPowerCurveComparison
                loading={powerCurveLoading}
                period={comparisonPeriod}
                onPeriodChange={setComparisonPeriod}
                config={comparisonConfig}
                rows={powerCurveRows}
              />

              <ActivityZoneDistribution
                powerSecs={powerZonesSecs}
                hrSecs={hrZonesSecs}
                ftp={ftp}
                lthr={lthr}
                rangeLabel={rangeLabel}
              />
            </div>
          ) : null}

          {activeTab === "vueltas" ? (
            <div className="space-y-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Vueltas guardadas</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Arrastra sobre la gráfica en «Analizar» para marcar un tramo y pulsa «Guardar vuelta».
                  </p>
                </CardHeader>
                <CardContent>
                  {savedLaps.length === 0 || !stream ? (
                    <p className="text-sm text-muted-foreground">
                      Aún no hay vueltas guardadas. Marca un tramo en la gráfica y guárdalo para compararlo aquí.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                            <th className="py-1.5 pr-3 font-medium">Vuelta</th>
                            <th className="py-1.5 pr-3 font-medium">Duración</th>
                            <th className="py-1.5 pr-3 font-medium">Distancia</th>
                            <th className="py-1.5 pr-3 font-medium">Pot. media</th>
                            <th className="py-1.5 pr-3 font-medium">NP</th>
                            <th className="py-1.5 pr-3 font-medium">FC media</th>
                            <th className="py-1.5 pr-3 font-medium">Cadencia</th>
                            <th className="py-1.5 pr-3 font-medium">Desnivel +</th>
                            <th className="py-1.5 font-medium" />
                          </tr>
                        </thead>
                        <tbody>
                          {savedLaps.map((lap, index) => {
                            const stats = lapStats(stream, lap.range, ftp, weightKg);
                            return (
                              <tr key={lap.id} className="border-b last:border-0">
                                <td className="py-1.5 pr-3">
                                  <span className="font-medium">Vuelta {index + 1}</span>
                                  <span className="ml-1 text-[11px] text-muted-foreground">
                                    {fmtTime(lap.range[0])} – {fmtTime(lap.range[1])}
                                  </span>
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">{fmtClock(stats.duration)}</td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {stats.distance != null ? `${(stats.distance / 1000).toFixed(2)} km` : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {stats.avgPower != null ? `${Math.round(stats.avgPower)} W` : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {stats.np != null ? `${Math.round(stats.np)} W` : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {stats.avgHr != null ? `${Math.round(stats.avgHr)} bpm` : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {stats.avgCadence != null ? `${Math.round(stats.avgCadence)} rpm` : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {stats.elevationGain > 0 ? `${Math.round(stats.elevationGain)} m` : "—"}
                                </td>
                                <td className="py-1.5 text-right">
                                  <div className="flex justify-end gap-1">
                                    <Button size="sm" variant="outline" onClick={() => analyzeLap(lap.range)}>
                                      Analizar
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setSavedLaps((prev) => prev.filter((item) => item.id !== lap.id))}
                                    >
                                      ×
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Superficies y bloques</CardTitle>
                </CardHeader>
                <CardContent>
                  {splitSummaries.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Esta actividad no trae desglose de intervalos o vueltas.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                            <th className="py-1.5 pr-3 font-medium">Bloque</th>
                            <th className="py-1.5 pr-3 font-medium">Distancia</th>
                            <th className="py-1.5 pr-3 font-medium">Tiempo</th>
                            <th className="py-1.5 pr-3 font-medium">Desnivel +</th>
                            <th className="py-1.5 font-medium">Vel. media</th>
                          </tr>
                        </thead>
                        <tbody>
                          {splitSummaries.map((row, index) => {
                            const type = typeof row.splitType === "string" ? row.splitType : "";
                            const label = SPLIT_TYPE_LABELS[type] ?? (type || `Bloque ${index + 1}`);
                            const distance = typeof row.distance === "number" ? row.distance : null;
                            const duration = typeof row.duration === "number" ? row.duration : null;
                            const ascent = typeof row.totalAscent === "number" ? row.totalAscent : null;
                            const avgSpeed = typeof row.averageSpeed === "number" ? row.averageSpeed * 3.6 : null;
                            const splits = typeof row.noOfSplits === "number" ? row.noOfSplits : null;
                            return (
                              <tr key={`${type}-${index}`} className="border-b last:border-0">
                                <td className="py-1.5 pr-3">
                                  {label}
                                  {splits != null ? (
                                    <span className="ml-1 text-xs text-muted-foreground">({splits})</span>
                                  ) : null}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {distance != null ? `${(distance / 1000).toFixed(2)} km` : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {duration != null ? fmtClock(duration) : "—"}
                                </td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {ascent != null ? `${Math.round(ascent)} m` : "—"}
                                </td>
                                <td className="py-1.5 tabular-nums">
                                  {avgSpeed != null ? `${avgSpeed.toFixed(1)} km/h` : "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </section>
      </div>

      {/* ── Sources & sync info ───────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Fuente y sincronización</CardTitle>
        </CardHeader>
        <CardContent className="text-sm space-y-0">
          <div className="flex justify-between py-2">
            <span className="text-muted-foreground">Fuentes</span>
            <div className="flex gap-1">{sources.map((s) => <SourceBadge key={s} source={s} />)}</div>
          </div>
          {activity.source_external_ids &&
            Object.entries(activity.source_external_ids).map(([svc, eid]) => (
              <div key={svc} className="flex justify-between py-2 border-t">
                <span className="text-muted-foreground capitalize">{svc.replace(/_/g, " ")} ID</span>
                <span className="font-mono text-xs">{eid}</span>
              </div>
            ))}
          <div className="flex justify-between py-2 border-t">
            <span className="text-muted-foreground">Último sync</span>
            <span>{fmtDateTime(activity.synced_at)}</span>
          </div>
          <div className="flex justify-between py-2 border-t">
            <span className="text-muted-foreground">Creado</span>
            <span>{fmtDateTime(activity.created_at)}</span>
          </div>
        </CardContent>
      </Card>

      {/* ── Raw data (collapsed) ──────────────────────────────────────────────── */}
      {activity.raw_data && (
        <details className="group">
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground select-none list-none flex items-center gap-1">
            <span className="text-xs">▶</span>
            <span className="group-open:hidden">Mostrar datos raw</span>
            <span className="hidden group-open:inline">Ocultar datos raw</span>
          </summary>
          <Card className="mt-2">
            <CardContent className="pt-4">
              <pre className="text-xs overflow-x-auto whitespace-pre-wrap break-all text-muted-foreground max-h-96 overflow-y-auto">
                {JSON.stringify(activity.raw_data, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </details>
      )}
    </div>
  );
}

type NoteTone = "good" | "warn" | "bad" | "neutral";

function noteToneClass(tone: NoteTone): string {
  if (tone === "good") return "text-emerald-600 dark:text-emerald-400";
  if (tone === "warn") return "text-amber-600 dark:text-amber-400";
  if (tone === "bad") return "text-rose-600 dark:text-rose-400";
  return "text-muted-foreground";
}

function npNote(IF: number | null | undefined): { note: string; tone: NoteTone } {
  if (IF == null) return { note: "—", tone: "neutral" };
  if (IF < 0.75) return { note: "Carga fisiológica baja-media", tone: "good" };
  if (IF < 0.9) return { note: "Carga fisiológica media", tone: "warn" };
  return { note: "Carga fisiológica alta", tone: "bad" };
}

function ifSessionNote(IF: number | null | undefined): { note: string; tone: NoteTone } {
  if (IF == null) return { note: "—", tone: "neutral" };
  if (IF < 0.75) return { note: "ENDURANCE / AERÓBICO MEDIO", tone: "good" };
  if (IF < 0.9) return { note: "TEMPO", tone: "warn" };
  if (IF < 1.05) return { note: "UMBRAL", tone: "bad" };
  return { note: "VO₂MAX / ANAERÓBICO", tone: "bad" };
}

function tssNote(tss: number | null | undefined): { note: string; tone: NoteTone } {
  if (tss == null) return { note: "—", tone: "neutral" };
  if (tss < 100) return { note: "Baja carga", tone: "good" };
  if (tss < 200) return { note: "Carga moderada", tone: "warn" };
  if (tss < 300) return { note: "Carga alta", tone: "bad" };
  return { note: "Carga muy alta", tone: "bad" };
}

function efNote(ef: number | null | undefined): { note: string; tone: NoteTone } {
  if (ef == null) return { note: "—", tone: "neutral" };
  if (ef >= 1.1) return { note: "Alta eficiencia", tone: "good" };
  if (ef >= 0.9) return { note: "Normal eficiencia", tone: "good" };
  return { note: "Baja eficiencia", tone: "warn" };
}

function viNote(vi: number | null | undefined): { note: string; tone: NoteTone } {
  if (vi == null) return { note: "—", tone: "neutral" };
  if (vi < 1.05) return { note: "Estable", tone: "good" };
  if (vi < 1.15) return { note: "Moderada", tone: "warn" };
  return { note: "Variable", tone: "warn" };
}

function ifZoneLabel(IF: number | null | undefined): string {
  if (IF == null) return "";
  if (IF < 0.55) return "Z1 Recuperación";
  if (IF < 0.75) return "Z2 Base aeróbica";
  if (IF < 0.90) return "Z3 Tempo";
  if (IF < 1.05) return "Z4 Umbral";
  return "Z5 VO₂max+";
}

// Colors match the IFBadge zone palette: slate · sky · emerald · amber · rose
function ifColor(IF: number | null | undefined): string {
  if (IF == null) return "";
  if (IF < 0.55) return "text-slate-500";
  if (IF < 0.75) return "text-sky-600";
  if (IF < 0.90) return "text-emerald-600";
  if (IF < 1.05) return "text-amber-600";
  return "text-rose-600";
}
