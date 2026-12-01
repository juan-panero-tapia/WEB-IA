import { useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAthleteSleepTimeline, useSleepTimeline } from "@/modules/sleep/hooks/useSleep";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { Moon } from "lucide-react";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

const PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

type MetricKey = "score" | "total" | "deep" | "rem" | "light" | "hrv" | "rhr" | "hr" | "spo2";

const METRICS: { key: MetricKey; label: string; color: string; unit: string; yAxis: "left" | "right" }[] = [
  { key: "score",  label: "Score",   color: "#f59e0b", unit: "",    yAxis: "right" },
  { key: "total",  label: "Total",   color: "#3b82f6", unit: "h",   yAxis: "left"  },
  { key: "deep",   label: "Profundo",color: "#1d4ed8", unit: "h",   yAxis: "left"  },
  { key: "rem",    label: "REM",     color: "#7c3aed", unit: "h",   yAxis: "left"  },
  { key: "light",  label: "Ligero",  color: "#60a5fa", unit: "h",   yAxis: "left"  },
  { key: "hrv",    label: "HRV",     color: "#a855f7", unit: "ms",  yAxis: "right" },
  { key: "rhr",    label: "FC rep.", color: "#ef4444", unit: "bpm", yAxis: "right" },
  { key: "hr",     label: "FC med.", color: "#f97316", unit: "bpm", yAxis: "right" },
  { key: "spo2",   label: "SpO2",    color: "#06b6d4", unit: "%",   yAxis: "right" },
];

const PRESETS: { label: string; keys: MetricKey[] }[] = [
  { label: "Fases",     keys: ["deep", "rem", "light"]       },
  { label: "Score",     keys: ["score", "total"]              },
  { label: "Cardio",    keys: ["hrv", "rhr", "hr"]            },
  { label: "Completo",  keys: ["score", "total", "deep", "rem", "light", "hrv", "rhr", "hr", "spo2"] },
];

function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function isWeekendDate(iso: string): boolean {
  const d = new Date(iso + "T00:00:00");
  return d.getDay() === 0 || d.getDay() === 6;
}

function fmt1(n: number | null | undefined): string {
  return n != null ? n.toFixed(1) : "—";
}

function activePreset(active: Set<MetricKey>): string | null {
  for (const p of PRESETS) {
    if (p.keys.length === active.size && p.keys.every((k) => active.has(k))) return p.label;
  }
  return null;
}

interface Props {
  days?: number;
  onDaysChange?: (d: number) => void;
}

export default function SleepPhasesWidget({ days: propDays, onDaysChange }: Props = {}) {
  const [internalDays, setInternalDays] = useState(30);
  const days = propDays ?? internalDays;
  const setDays = onDaysChange ?? setInternalDays;
  const standalone = propDays === undefined;

  const [active, setActive] = useState<Set<MetricKey>>(new Set(["deep", "rem", "light"]));

  const activeAthleteId = useTrainingAthleteId();

  const ownTimeline = useSleepTimeline(days, !activeAthleteId);

  const athleteTimeline = useAthleteSleepTimeline(activeAthleteId ?? 0, days, !!activeAthleteId);

  const { data: timeline, isLoading } = activeAthleteId ? athleteTimeline : ownTimeline;

  const sorted = useMemo(
    () => (timeline ?? []).slice().sort((a, b) => a.date.localeCompare(b.date)),
    [timeline],
  );

  const chartData = sorted.map((p) => ({
    date: fmtDate(p.date),
    score: p.sleep_score,
    total: p.total_sleep_seconds != null ? +(p.total_sleep_seconds / 3600).toFixed(2) : null,
    deep:  p.deep_sleep_seconds  != null ? +(p.deep_sleep_seconds  / 3600).toFixed(2) : null,
    rem:   p.rem_sleep_seconds   != null ? +(p.rem_sleep_seconds   / 3600).toFixed(2) : null,
    light: p.light_sleep_seconds != null ? +(p.light_sleep_seconds / 3600).toFixed(2) : null,
    hrv:   p.hrv  != null ? Math.round(p.hrv) : null,
    rhr:   p.resting_hr,
    hr:    p.avg_heart_rate,
    spo2:  p.avg_spo2 != null ? +p.avg_spo2.toFixed(1) : null,
    weekendBg: isWeekendDate(p.date) ? 1 : null,
  }));

  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  const hasData = chartData.length > 0;
  const showLeft  = METRICS.some((m) => m.yAxis === "left"  && active.has(m.key));
  const showRight = METRICS.some((m) => m.yAxis === "right" && active.has(m.key));
  const currentPreset = activePreset(active);

  function toggleMetric(key: MetricKey) {
    setActive((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  const KPI_CARDS = [
    { label: "Score",    value: latest?.sleep_score != null ? String(latest.sleep_score) : "—", unit: "",    color: "text-amber-500"   },
    { label: "Total",    value: fmt1(latest?.total_sleep_seconds != null ? latest.total_sleep_seconds / 3600 : null), unit: "h",  color: "text-blue-600"   },
    { label: "Profundo", value: fmt1(latest?.deep_sleep_seconds  != null ? latest.deep_sleep_seconds  / 3600 : null), unit: "h",  color: "text-blue-700"   },
    { label: "REM",      value: fmt1(latest?.rem_sleep_seconds   != null ? latest.rem_sleep_seconds   / 3600 : null), unit: "h",  color: "text-violet-600" },
    { label: "Ligero",   value: fmt1(latest?.light_sleep_seconds != null ? latest.light_sleep_seconds / 3600 : null), unit: "h",  color: "text-sky-400"    },
    { label: "HRV",      value: latest?.hrv != null ? String(Math.round(latest.hrv)) : "—",          unit: "ms",  color: "text-purple-500" },
    { label: "FC rep.",  value: latest?.resting_hr != null ? String(latest.resting_hr) : "—",         unit: "bpm", color: "text-rose-500"   },
    { label: "FC med.",  value: latest?.avg_heart_rate != null ? String(latest.avg_heart_rate) : "—", unit: "bpm", color: "text-orange-500" },
    { label: "SpO2",     value: latest?.avg_spo2 != null ? latest.avg_spo2.toFixed(1) : "—",         unit: "%",   color: "text-cyan-500"   },
  ];

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Evolución del sueño</CardTitle>
          {standalone && (
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => setDays(o.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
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
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-4">Cargando…</p>
        ) : !hasData ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <Moon className="h-8 w-8 text-muted-foreground/40" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">Sin datos de sueño para el período seleccionado.</p>
          </div>
        ) : (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
              {KPI_CARDS.map((s) => (
                <div key={s.label} className="rounded-md border p-2 space-y-0.5">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className={`text-base font-semibold tabular-nums ${s.color}`}>
                    {s.value}
                    {s.unit && <span className="text-xs font-normal text-muted-foreground ml-0.5">{s.unit}</span>}
                  </p>
                </div>
              ))}
            </div>

            {/* Presets + metric toggles */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Vista:</span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => setActive(new Set(p.keys))}
                  className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors border ${
                    currentPreset === p.label
                      ? "bg-primary text-primary-foreground border-transparent"
                      : "border-border bg-transparent text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <span className="text-muted-foreground/40 text-xs">|</span>
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  onClick={() => toggleMetric(m.key)}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors border ${
                    active.has(m.key)
                      ? "border-transparent text-white"
                      : "border-border bg-transparent text-muted-foreground hover:bg-accent"
                  }`}
                  style={active.has(m.key) ? { backgroundColor: m.color } : undefined}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Chart */}
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart
                data={chartData}
                margin={{ top: 4, right: showRight ? 40 : 8, left: showLeft ? -8 : 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={30} />
                {showLeft  && <YAxis yAxisId="left"  tick={{ fontSize: 10 }} width={40} unit="h" domain={["auto", "auto"]} />}
                {showRight && <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={40} domain={["auto", "auto"]} />}
                {!showLeft  && <YAxis yAxisId="left"  hide />}
                {!showRight && <YAxis yAxisId="right" orientation="right" hide />}
                <YAxis yAxisId="bg" hide domain={[0, 1]} />
                <Tooltip
                  contentStyle={{ fontSize: 12 }}
                  formatter={(value: number, name: string) => {
                    if (name === "weekendBg") return null;
                    const m = METRICS.find((mm) => mm.key === name);
                    return [`${value?.toFixed(1)}${m?.unit ? " " + m.unit : ""}`, m?.label ?? name];
                  }}
                  labelFormatter={(l) => `Fecha: ${l}`}
                />
                {/* Weekend background bars — rendered first so they appear behind the lines */}
                <Bar yAxisId="bg" dataKey="weekendBg" fill="#f97316" fillOpacity={0.15} isAnimationActive={false} legendType="none" />
                {METRICS.filter((m) => active.has(m.key)).map((m) => (
                  <Line
                    key={m.key}
                    yAxisId={m.yAxis}
                    type="monotone"
                    dataKey={m.key}
                    stroke={m.color}
                    dot={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                    connectNulls
                    name={m.key}
                  />
                ))}
              </ComposedChart>
            </ResponsiveContainer>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// Standalone area chart for total hours
export function SleepTotalHoursWidget({ days: propDays, onDaysChange }: Props = {}) {
  const [internalDays, setInternalDays] = useState(30);
  const days = propDays ?? internalDays;
  const setDays = onDaysChange ?? setInternalDays;
  const standalone = propDays === undefined;

  const activeAthleteId = useTrainingAthleteId();

  const ownTimeline = useSleepTimeline(days, !activeAthleteId);

  const athleteTimeline = useAthleteSleepTimeline(activeAthleteId ?? 0, days, !!activeAthleteId);

  const { data: timeline, isLoading } = activeAthleteId ? athleteTimeline : ownTimeline;

  const chartData = (timeline ?? [])
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => ({
      date: fmtDate(p.date),
      total: p.total_sleep_seconds != null ? +(p.total_sleep_seconds / 3600).toFixed(2) : null,
    }));

  const hasData = chartData.length > 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Horas totales de sueño</CardTitle>
          {standalone && (
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => setDays(o.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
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
          <p className="text-sm text-muted-foreground py-4">Cargando…</p>
        ) : !hasData ? (
          <p className="text-sm text-muted-foreground py-4">Sin datos de sueño.</p>
        ) : (
          <ResponsiveContainer width="100%" height={180}>
            <ComposedChart data={chartData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} unit="h" />
              <Tooltip
                formatter={(v: number) => [`${v.toFixed(1)} h`, "Total"]}
                contentStyle={{ fontSize: 12 }}
              />
              <Area
                type="monotone"
                dataKey="total"
                name="Total"
                stroke="#3b82f6"
                fill="url(#totalGrad)"
                strokeWidth={2}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
