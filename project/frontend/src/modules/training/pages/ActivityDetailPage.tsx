import { useMemo, useState, type ReactNode } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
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
import { FileDown, Loader2, Activity, Zap, Heart, Mountain, Wind } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import {
  useActivityDetail,
  useActivityStream,
  useAdminActivityDetail,
  useAdminActivityStream,
} from "@/modules/integrations/hooks/useIntegrations";
import { useAthleteWorkoutAnalysisReport, useWorkoutAnalysisReport } from "@/modules/reports/hooks/useReports";
import type { ActivityDetail, ActivityStream } from "@/modules/integrations/types";
import { useScopedPowerCurve } from "@/modules/form/hooks/useForm";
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
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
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
              formatter={(value: number | null, name: string) => [
                value != null ? `${Math.round(value)} W` : "-",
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
}: {
  label: string;
  value: string;
  unit?: string;
  color?: string;
  sub?: string;
}) {
  return (
    <div className="rounded-md border p-3 space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${color ?? ""}`}>
        {value}
        {unit && <span className="text-xs font-normal text-muted-foreground ml-1">{unit}</span>}
      </p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function StatRow({ label, value, unit }: { label: string; value: string | number | null | undefined; unit?: string }) {
  if (value == null) return null;
  return (
    <div className="flex justify-between border-b last:border-0 py-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium tabular-nums">
        {typeof value === "number" ? value.toFixed(2) : value}
        {unit && <span className="text-muted-foreground ml-1 font-normal">{unit}</span>}
      </span>
    </div>
  );
}

function ActivityZoneDistribution({
  powerSecs,
  hrSecs,
  ftp,
  lthr,
}: {
  powerSecs: number[];
  hrSecs: number[];
  ftp: number;
  lthr: number;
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

function buildStreamPoints(stream: ActivityStream) {
  const { time, watts, heartrate, cadence, altitude, velocity_smooth } = stream.channels;
  const len = time?.length ?? watts?.length ?? heartrate?.length ?? 0;
  if (len === 0) return [];

  const step = Math.max(1, Math.ceil(len / TARGET_POINTS));
  const points: {
    t: number;
    watts: number | null;
    hr: number | null;
    cadence: number | null;
    alt: number | null;
    speed: number | null;
  }[] = [];

  for (let i = 0; i < len; i += step) {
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

// ── Stream chart component ──────────────────────────────────────────────────────

type StreamChannel = "watts" | "hr" | "cadence" | "alt" | "speed";

const CHANNELS: { key: StreamChannel; label: string; unit: string; color: string; icon: ReactNode }[] = [
  { key: "watts", label: "Potencia", unit: "W", color: "#f97316", icon: <Zap className="h-3.5 w-3.5" /> },
  { key: "hr", label: "Frecuencia cardíaca", unit: "bpm", color: "#ef4444", icon: <Heart className="h-3.5 w-3.5" /> },
  { key: "cadence", label: "Cadencia", unit: "rpm", color: "#8b5cf6", icon: <Activity className="h-3.5 w-3.5" /> },
  { key: "alt", label: "Altitud", unit: "m", color: "#16a34a", icon: <Mountain className="h-3.5 w-3.5" /> },
  { key: "speed", label: "Velocidad", unit: "km/h", color: "#2563eb", icon: <Wind className="h-3.5 w-3.5" /> },
];

function StreamChart({
  points,
  channel,
}: {
  points: ReturnType<typeof buildStreamPoints>;
  channel: (typeof CHANNELS)[number];
}) {
  const hasData = points.some((p) => p[channel.key] != null);
  if (!hasData) return null;

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm flex items-center gap-1.5" style={{ color: channel.color }}>
          {channel.icon}
          {channel.label}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <ResponsiveContainer width="100%" height={140}>
          <AreaChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
            <defs>
              <linearGradient id={`grad-${channel.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={channel.color} stopOpacity={0.25} />
                <stop offset="95%" stopColor={channel.color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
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
            <Area
              type="monotone"
              dataKey={channel.key}
              stroke={channel.color}
              strokeWidth={1.2}
              fill={`url(#grad-${channel.key})`}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          </AreaChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────────

export default function ActivityDetailPage() {
  const { activityId, userId: athleteIdParam } = useParams<{ activityId: string; userId?: string }>();
  const navigate = useNavigate();
  const numId = activityId ? parseInt(activityId, 10) : 0;
  const athleteId = athleteIdParam ? parseInt(athleteIdParam, 10) : null;
  const isAdminView = athleteId != null;
  const [comparisonPeriod, setComparisonPeriod] = useState<90 | 180 | 365 | 0>(90);

  // All hooks at top level — no conditional calls; only one set is enabled at a time
  const ownDetail = useActivityDetail(isAdminView ? null : (numId || null));
  const adminDetail = useAdminActivityDetail(athleteId ?? 0, numId, isAdminView && !!numId);
  const ownStream = useActivityStream(isAdminView ? null : (numId || null));
  const adminStream = useAdminActivityStream(athleteId ?? 0, numId, isAdminView && !!numId);
  const { data: activity, isLoading, isError } = isAdminView ? adminDetail : ownDetail;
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

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SectionHero badge="Actividad" title="Detalle de actividad" description="Cargando analisis completo de la sesion." chips={["Carga", "Potencia", "FC", "Stream"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate("/calendario")}>← Volver</Button>} />
        <p className="text-sm text-muted-foreground">Cargando actividad…</p>
      </div>
    );
  }

  if (isError || !activity) {
    return (
      <div className="space-y-4">
        <SectionHero badge="Actividad" title="Detalle de actividad" description="No se pudo cargar la actividad seleccionada." chips={["Carga", "Potencia", "FC", "Stream"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate("/calendario")}>← Volver</Button>} />
        <p className="text-sm text-destructive">Actividad no encontrada.</p>
      </div>
    );
  }

  const sources: string[] = activity.sources ?? [activity.source];
  const streamPoints = stream ? buildStreamPoints(stream) : [];
  const hasStream = streamPoints.length > 0;
  const powerCurveLoading = ownActivityCurve.isLoading || ownCurve90d.isLoading || ownCurve180d.isLoading || ownCurve365d.isLoading || ownCurveAll.isLoading;
  const comparisonConfig = comparisonPeriod === 90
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
    for (const w of wattsStream) {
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
    for (const hr of hrStream) {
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

  return (
    <div className="space-y-5">

      <SectionHero
        badge="Session Detail"
        title={activity.name ?? "Actividad"}
        description={`${activity.activity_type ?? "Cycling"} · ${fmtDate(activity.date)}`}
        chips={sources.map((s) => (s === "intervals_icu" ? "Intervals.icu" : "Garmin"))}
        actions={<><Button variant="ghost" size="sm" onClick={() => navigate(`/calendario?date=${activity.date}`)}>← Volver</Button><Button variant="outline" size="sm" onClick={downloadPdf} disabled={pdfLoading || !numId || isAdminView}>{pdfLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <FileDown className="h-4 w-4 mr-1.5" />}PDF</Button></>}
      />

      {/* ── Summary stat cards ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Distancia" value={fmtDistance(activity.distance_meters)} color="text-blue-600" />
        <StatCard label="Duración" value={fmtDuration(activity.moving_time_seconds)} />
        <StatCard
          label="TSS"
          value={activity.training_load != null ? Math.round(activity.training_load).toString() : "—"}
          color="text-amber-600"
        />
        <StatCard
          label="Potencia norm."
          value={activity.normalized_power_watts != null ? `${Math.round(activity.normalized_power_watts)}` : "—"}
          unit="W"
          color="text-orange-600"
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          label="IF"
          value={effectiveIF != null ? effectiveIF.toFixed(2) : "—"}
          color={ifColor(effectiveIF)}
          sub={ifZoneLabel(effectiveIF)}
        />
        <StatCard
          label="EF"
          value={activity.efficiency_factor != null ? activity.efficiency_factor.toFixed(2) : "—"}
        />
        <StatCard
          label="FC media"
          value={activity.avg_heart_rate != null ? Math.round(activity.avg_heart_rate).toString() : "—"}
          unit="bpm"
          color="text-red-500"
        />
        <StatCard
          label="Trabajo"
          value={activity.kilojoules != null ? Math.round(activity.kilojoules).toString() : "—"}
          unit="kJ"
        />
      </div>

      {/* ── Stream section ───────────────────────────────────────────────────── */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <h3 className="text-base font-semibold">Evolución segundo a segundo</h3>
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
            {/* Channel toggles */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {CHANNELS.map((ch) => {
                const available = streamPoints.some((p) => p[ch.key] != null);
                if (!available) return null;
                const on = activeChannels.has(ch.key);
                return (
                  <button
                    key={ch.key}
                    onClick={() => toggleChannel(ch.key)}
                    className={`flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors border ${on ? "border-transparent text-white" : "border-border text-muted-foreground hover:bg-accent"
                      }`}
                    style={on ? { backgroundColor: ch.color } : undefined}
                  >
                    {ch.icon}
                    {ch.label}
                  </button>
                );
              })}
            </div>

            {/* Charts */}
            <div className="space-y-3">
              {CHANNELS.filter((ch) => activeChannels.has(ch.key)).map((ch) => (
                <StreamChart key={ch.key} points={streamPoints} channel={ch} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold">Curva de potencia de la actividad</h3>
          <p className="text-sm text-muted-foreground">
            Comparacion de la actividad contra el mejor historico segun el periodo que elijas.
          </p>
        </div>

        {powerCurveLoading ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin inline mr-2" />Cargando curvas de potencia...
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {[
                { label: "90d", value: 90 as const },
                { label: "180d", value: 180 as const },
                { label: "365d", value: 365 as const },
                { label: "Historico", value: 0 as const },
              ].map((option) => (
                <button
                  key={option.value}
                  onClick={() => setComparisonPeriod(option.value)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    comparisonPeriod === option.value
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <ActivityPowerCurveCard
              title={comparisonConfig.title}
              comparisonLabel={comparisonConfig.label}
              rows={powerCurveRows}
              comparisonKey={comparisonConfig.comparisonKey}
              equalKey={comparisonConfig.equalKey}
            />
          </>
        )}
      </div>

      <ActivityZoneDistribution
        powerSecs={powerZonesSecs}
        hrSecs={hrZonesSecs}
        ftp={ftp}
        lthr={lthr}
      />

      {/* ── Performance metrics detail ────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Métricas de rendimiento</CardTitle>
        </CardHeader>
        <CardContent>
          <StatRow label="Potencia media" value={activity.avg_power_watts} unit="W" />
          <StatRow label="Potencia normalizada (NP)" value={activity.normalized_power_watts} unit="W" />
          <StatRow label="Factor de intensidad (IF)" value={effectiveIF} />
          <StatRow label="Factor de eficiencia (EF)" value={activity.efficiency_factor} />
          <StatRow label="Trabajo" value={activity.kilojoules != null ? Math.round(activity.kilojoules) : null} unit="kJ" />
          <StatRow label="FC media" value={activity.avg_heart_rate} unit="bpm" />
          <StatRow label="Distancia" value={activity.distance_meters != null ? (activity.distance_meters / 1000).toFixed(2) : null} unit="km" />
          <StatRow label="Duración" value={fmtDuration(activity.moving_time_seconds)} />
          <StatRow label="TSS" value={activity.training_load != null ? Math.round(activity.training_load) : null} />
        </CardContent>
      </Card>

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
