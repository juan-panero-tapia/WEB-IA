import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAthleteFormSummary, useAthleteFormTimeline, useFormSummary, useFormTimeline } from "@/modules/form/hooks/useForm";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

type MetricKey = "CTL" | "ATL" | "TSB" | "HRV" | "RHR";

const METRICS: {
  key: MetricKey;
  label: string;
  color: string;
  dashed?: boolean;
  yAxis?: "left" | "right";
  unit?: string;
}[] = [
  { key: "CTL", label: "CTL", color: "#2563eb" },
  { key: "ATL", label: "ATL", color: "#ef4444" },
  { key: "TSB", label: "TSB", color: "#16a34a", dashed: true },
  { key: "HRV", label: "HRV", color: "#9333ea", yAxis: "right", unit: "ms" },
  { key: "RHR", label: "FC rep.", color: "#f97316", yAxis: "right", unit: "bpm" },
];

const PRESETS: { label: string; keys: MetricKey[] }[] = [
  { label: "PMC", keys: ["CTL", "ATL", "TSB"] },
  { label: "Carga", keys: ["CTL", "ATL"] },
  { label: "Recuperación", keys: ["HRV", "RHR"] },
];

const PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

function fmt1(n: number | null | undefined): string {
  return n != null ? n.toFixed(1) : "—";
}

function tsbColor(tsb: number | null | undefined): string {
  if (tsb == null) return "text-muted-foreground";
  if (tsb > 5) return "text-emerald-600";
  if (tsb < -20) return "text-rose-600";
  return "text-amber-600";
}

function activePreset(active: Set<MetricKey>): string | null {
  for (const p of PRESETS) {
    if (p.keys.length === active.size && p.keys.every((k) => active.has(k))) return p.label;
  }
  return null;
}

interface Props {
  period?: number;
  onPeriodChange?: (p: number) => void;
}

export default function FormTrendsWidget({ period: propPeriod, onPeriodChange }: Props = {}) {
  const [internalPeriod, setInternalPeriod] = useState(90);
  const period = propPeriod ?? internalPeriod;
  const setPeriod = onPeriodChange ?? setInternalPeriod;
  const standalone = propPeriod === undefined;

  const athleteId = useTrainingAthleteId();
  const ownSummary = useFormSummary(!athleteId);
  const athleteSummary = useAthleteFormSummary(athleteId ?? 0, !!athleteId);
  const ownTimeline = useFormTimeline(undefined, !athleteId);
  const athleteTimeline = useAthleteFormTimeline(athleteId ?? 0, undefined, !!athleteId);

  const summary = athleteId ? athleteSummary.data : ownSummary.data;
  const timeline = athleteId ? athleteTimeline.data : ownTimeline.data;
  const isLoading = athleteId ? athleteTimeline.isLoading : ownTimeline.isLoading;
  const [active, setActive] = useState<Set<MetricKey>>(new Set(["CTL", "ATL", "TSB"]));

  function toggleMetric(key: MetricKey) {
    setActive((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  const sorted = (timeline ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const sliced = sorted.slice(-period);
  const hasData = sorted.length > 0;
  const latest = summary;
  const showRight = active.has("HRV") || active.has("RHR");
  const showLeft = active.has("CTL") || active.has("ATL") || active.has("TSB");
  const currentPreset = activePreset(active);
  const interval = sliced.length > 60 ? Math.floor(sliced.length / 8) : sliced.length > 20 ? 6 : 3;

  const chartData = sliced.map((r) => ({
    label: r.date.slice(5),
    CTL: r.ctl != null ? +r.ctl.toFixed(1) : null,
    ATL: r.atl != null ? +r.atl.toFixed(1) : null,
    TSB: r.tsb != null ? +r.tsb.toFixed(1) : null,
    HRV: r.hrv != null ? +r.hrv.toFixed(1) : null,
    RHR: r.resting_hr ?? null,
  }));

  const tooltipFmt = (value: number, name: string) => {
    const m = METRICS.find((mm) => mm.key === name);
    return [`${value?.toFixed(1)}${m?.unit ? " " + m.unit : ""}`, name];
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Tendencias</CardTitle>
          {standalone && (
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => setPeriod(o.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                    period === o.value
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
          <p className="text-sm text-muted-foreground py-4">Cargando datos…</p>
        ) : !hasData ? (
          <p className="text-sm text-muted-foreground py-4">
            Sin datos de forma. Sincroniza con Intervals.icu para ver CTL / ATL / TSB.
          </p>
        ) : (
          <>
            {/* Summary stat cards */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 mb-4">
              {[
                { label: "CTL", value: fmt1(latest?.ctl), unit: "", color: "text-blue-600" },
                { label: "ATL", value: fmt1(latest?.atl), unit: "", color: "text-red-500" },
                { label: "TSB", value: fmt1(latest?.tsb), unit: "", color: tsbColor(latest?.tsb) },
                { label: "HRV", value: fmt1(latest?.hrv), unit: "ms", color: "text-purple-600" },
                { label: "FC rep.", value: latest?.resting_hr != null ? String(latest.resting_hr) : "—", unit: "bpm", color: "text-orange-600" },
              ].map((s) => (
                <div key={s.label} className="rounded-md border p-2 space-y-0.5">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className={`text-lg font-semibold tabular-nums ${s.color}`}>
                    {s.value}
                    {s.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{s.unit}</span>}
                  </p>
                </div>
              ))}
            </div>

            {/* Presets + metric toggles */}
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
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
              <LineChart
                data={chartData}
                margin={{ top: 4, right: showRight ? 36 : 8, bottom: 0, left: showLeft ? -8 : 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={interval} />
                <YAxis yAxisId="left" tick={{ fontSize: 10 }} width={showLeft ? 36 : 0} hide={!showLeft} />
                {showRight && (
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={36} />
                )}
                <Tooltip
                  contentStyle={{ fontSize: 12 }}
                  formatter={tooltipFmt}
                  labelFormatter={(l) => `Fecha: ${l}`}
                />
                {showLeft && (
                  <ReferenceLine yAxisId="left" y={0} stroke="hsl(var(--border))" strokeDasharray="4 2" />
                )}
                {METRICS.filter((m) => active.has(m.key)).map((m) => (
                  <Line
                    key={m.key}
                    yAxisId={m.yAxis === "right" ? "right" : "left"}
                    type="monotone"
                    dataKey={m.key}
                    stroke={m.color}
                    dot={false}
                    strokeWidth={m.key === "TSB" ? 1.5 : 2}
                    strokeDasharray={m.dashed ? "4 2" : undefined}
                    isAnimationActive={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
            <p className="text-xs text-muted-foreground mt-1 text-right">Fuente: Intervals.icu</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
