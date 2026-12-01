import { useMemo, useState } from "react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAthleteFormSummary, useAthleteFormTimeline, useFormSummary, useFormTimeline } from "@/modules/form/hooks/useForm";
import { useAthleteWellness, useMyWellness } from "@/modules/wellness/hooks/useWellness";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { Activity } from "lucide-react";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";
import { buildPmcInsight, type InsightTone } from "./pmcInsight";

// ── TSB freshness zones ────────────────────────────────────────────────────────

interface TsbZone {
  y1: number;
  y2: number;
  fill: string;
  fillOpacity: number;
}

const TSB_ZONES: TsbZone[] = [
  { y1: 25, y2: 65,  fill: "#86efac", fillOpacity: 0.12 }, // Pico/tapering
  { y1: 5,  y2: 25,  fill: "#22c55e", fillOpacity: 0.12 }, // Fresco/óptimo
  { y1: 0,  y2: 5,   fill: "#bef264", fillOpacity: 0.10 }, // Neutral
  { y1: -10, y2: 0,  fill: "#fb923c", fillOpacity: 0.10 }, // Carga normal
  { y1: -25, y2: -10, fill: "#f87171", fillOpacity: 0.11 }, // Fatigado
  { y1: -65, y2: -25, fill: "#ef4444", fillOpacity: 0.12 }, // Sobreentrenado
];

// ── Helper functions ───────────────────────────────────────────────────────────

function getTsbBarColor(tsb: number | null): string {
  if (tsb == null) return "#94a3b8";
  if (tsb > 25) return "#4ade80";   // lime-400 — tapering
  if (tsb > 5)  return "#16a34a";   // green-700 — fresco/óptimo
  if (tsb > 0)  return "#a3e635";   // lime — neutral
  if (tsb > -10) return "#f97316";  // orange — carga normal
  if (tsb > -25) return "#ef4444";  // red — fatigado
  return "#be123c";                  // rose-700 — sobreentrenado
}

function getFreshnessInfo(tsb: number | null): {
  label: string;
  color: string;
  bg: string;
  description: string;
} {
  if (tsb == null) {
    return { label: "Sin datos", color: "text-muted-foreground", bg: "bg-muted/30 border-border", description: "Sincroniza con Intervals.icu para ver el estado de forma." };
  }
  if (tsb > 25) {
    return { label: "Pico · Tapering", color: "text-lime-700 dark:text-lime-300", bg: "bg-lime-500/10 border-lime-500/25", description: "Muy fresco. Fase de tapering o descanso extendido. Listo para competir." };
  }
  if (tsb > 5) {
    return { label: "Fresco · Forma óptima", color: "text-emerald-700 dark:text-emerald-300", bg: "bg-emerald-500/10 border-emerald-500/25", description: "En zona de forma óptima. Ideal para sesiones clave o competición." };
  }
  if (tsb > 0) {
    return { label: "Neutral", color: "text-amber-700 dark:text-amber-400", bg: "bg-amber-400/10 border-amber-400/25", description: "Equilibrio entre carga y recuperación. Apto para entrenamientos de calidad moderada." };
  }
  if (tsb > -10) {
    return { label: "Carga normal", color: "text-orange-700 dark:text-orange-400", bg: "bg-orange-500/10 border-orange-500/25", description: "Bajo carga de entrenamiento normal. Continúa el plan con atención a la recuperación." };
  }
  if (tsb > -25) {
    return { label: "Fatigado", color: "text-red-700 dark:text-red-400", bg: "bg-red-500/10 border-red-500/25", description: "Fatiga acumulada significativa. Considera reducir intensidad o añadir recuperación activa." };
  }
  return { label: "Sobreentrenado", color: "text-rose-700 dark:text-rose-300", bg: "bg-rose-500/15 border-rose-500/30", description: "Nivel de fatiga muy alto. Se recomienda descanso activo y revisar el volumen de entrenamiento." };
}

function getHrvBarColor(hrv: number | null): string {
  if (hrv == null) return "#94a3b8";
  if (hrv >= 55) return "#10b981"; // emerald
  if (hrv >= 40) return "#f59e0b"; // amber
  return "#ef4444"; // red
}

function getCtlAtlColor(tsb: number | null): string {
  if (tsb == null) return "text-muted-foreground";
  if (tsb > 5)  return "text-emerald-600 dark:text-emerald-400";
  if (tsb > 0)  return "text-amber-600 dark:text-amber-400";
  if (tsb > -10) return "text-orange-600 dark:text-orange-400";
  return "text-red-600 dark:text-red-400";
}

function computeMA(values: (number | null)[], windowSize: number): (number | null)[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - windowSize + 1), i + 1);
    const valid = slice.filter((v): v is number => v !== null);
    if (valid.length === 0) return null;
    return +(valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1);
  });
}

function fmt1(n: number | null | undefined): string {
  if (n == null) return "—";
  return n.toFixed(1);
}

function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function toneClass(tone: InsightTone): string {
  switch (tone) {
    case "good":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "warn":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "bad":
      return "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300";
    default:
      return "border-border/60 bg-background/60 text-muted-foreground";
  }
}

// ── Config options ─────────────────────────────────────────────────────────────

const PMC_PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

const HRV_MA_OPTIONS: { label: string; value: 0 | 7 | 21 | -1 }[] = [
  { label: "Sin media", value: 0 },
  { label: "7d",        value: 7 },
  { label: "21d",       value: 21 },
  { label: "Ambas",     value: -1 },
];

// ── Vista (presets + toggles), same controls as FormTrendsWidget ───────────────

type MetricKey = "CTL" | "ATL" | "TSB" | "HRV" | "RHR";

const METRICS: { key: MetricKey; label: string; color: string; unit?: string }[] = [
  { key: "CTL", label: "CTL", color: "#2563eb" },
  { key: "ATL", label: "ATL", color: "#ef4444" },
  { key: "TSB", label: "TSB", color: "#16a34a" },
  { key: "HRV", label: "HRV", color: "#9333ea", unit: "ms" },
  { key: "RHR", label: "FC rep.", color: "#f97316", unit: "bpm" },
];

const PRESETS: { label: string; keys: MetricKey[] }[] = [
  { label: "PMC", keys: ["CTL", "ATL", "TSB"] },
  { label: "Carga", keys: ["CTL", "ATL"] },
  { label: "Recuperación", keys: ["HRV", "RHR"] },
];

function activePreset(active: Set<MetricKey>): string | null {
  for (const p of PRESETS) {
    if (p.keys.length === active.size && p.keys.every((k) => active.has(k))) return p.label;
  }
  return null;
}

// ── PmcHrvWidget ───────────────────────────────────────────────────────────────

export default function PmcHrvWidget() {
  const [period, setPeriod] = useState(90);
  const [maOption, setMaOption] = useState<0 | 7 | 21 | -1>(7);
  const [active, setActive] = useState<Set<MetricKey>>(new Set(["CTL", "ATL", "TSB"]));

  function toggleMetric(key: MetricKey) {
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  const athleteId = useTrainingAthleteId();
  const ownSummary = useFormSummary(!athleteId);
  const athleteSummary = useAthleteFormSummary(athleteId ?? 0, !!athleteId);
  const ownTimeline = useFormTimeline(undefined, !athleteId);
  const athleteTimeline = useAthleteFormTimeline(athleteId ?? 0, undefined, !!athleteId);
  const { data: wellness } = useMyWellness(1, 14);
  const athleteWellness = useAthleteWellness(athleteId ?? 0, 1, 14, !!athleteId);

  const summary = athleteId ? athleteSummary.data : ownSummary.data;
  const timeline = athleteId ? athleteTimeline.data : ownTimeline.data;
  const isLoading = athleteId ? athleteTimeline.isLoading : ownTimeline.isLoading;
  const wellnessData = athleteId ? athleteWellness.data : wellness;

  const insight = useMemo(
    () => buildPmcInsight({ summary, timeline, wellness: wellnessData?.data }),
    [summary, timeline, wellnessData],
  );

  const { pmcData, hrvData, xInterval } = useMemo(() => {
    if (!timeline) return { pmcData: [], hrvData: [], xInterval: 6 };

    const sorted = [...timeline].sort((a, b) => a.date.localeCompare(b.date));
    const sliced = sorted.slice(-period);

    // HRV moving averages — computed on ALL sorted data for warmup, then sliced
    const allHrv = sorted.map((r) => (r.hrv != null ? +r.hrv.toFixed(1) : null));
    const allMA7  = computeMA(allHrv, 7);
    const allMA21 = computeMA(allHrv, 21);

    const displayStart = period >= 9999 ? 0 : Math.max(0, sorted.length - period);
    const dispHrv  = allHrv.slice(displayStart);
    const dispMA7  = allMA7.slice(displayStart);
    const dispMA21 = allMA21.slice(displayStart);

    const pmcData = sliced.map((r) => ({
      label: fmtDate(r.date),
      CTL: r.ctl  != null ? +r.ctl.toFixed(1)  : null,
      ATL: r.atl  != null ? +r.atl.toFixed(1)  : null,
      TSB: r.tsb  != null ? +r.tsb.toFixed(1)  : null,
      HRV: r.hrv  != null ? +r.hrv.toFixed(1)  : null,
      RHR: r.resting_hr ?? null,
    }));

    const hrvData = sliced.map((r, i) => ({
      label: fmtDate(r.date),
      HRV:  dispHrv[i],
      MA7:  dispMA7[i],
      MA21: dispMA21[i],
    }));

    const n = sliced.length;
    const xInterval = n > 60 ? Math.floor(n / 8) : n > 20 ? 6 : 3;

    return { pmcData, hrvData, xInterval };
  }, [timeline, period]);

  const tsb = summary?.tsb ?? null;
  const hrv = summary?.hrv ?? null;
  const freshness = getFreshnessInfo(tsb);
  const hasData = pmcData.length > 0;

  const showMA7  = maOption === 7  || maOption === -1;
  const showMA21 = maOption === 21 || maOption === -1;

  // Vista toggles → chart series / axes
  const showLeft     = active.has("CTL") || active.has("ATL");
  const showTsb      = active.has("TSB");
  const showWellness = active.has("HRV") || active.has("RHR");
  const currentPreset = activePreset(active);
  const rightAxesCount = (showTsb ? 1 : 0) + (showWellness ? 1 : 0);
  const chartMarginRight = rightAxesCount === 2 ? 78 : rightAxesCount === 1 ? 44 : 8;

  // Tooltip formatter for PMC chart
  const pmcTooltipFmt = (v: number, name: string) => {
    const labels: Record<string, string> = {
      CTL: "CTL (Fitness)",
      ATL: "ATL (Fatiga)",
      TSB: "TSB (Forma)",
      HRV: "HRV (ms)",
      RHR: "FC rep. (bpm)",
    };
    return [`${v?.toFixed(1)}`, labels[name] ?? name];
  };

  // Tooltip formatter for HRV chart
  const hrvTooltipFmt = (v: number, name: string) => {
    const labels: Record<string, string> = {
      HRV: "HRV",
      MA7: "Media 7d",
      MA21: "Media 21d",
    };
    return [`${v?.toFixed(1)} ms`, labels[name] ?? name];
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-blue-500" />
            PMC + HRV · Carga y Frescura
          </CardTitle>
          <div className="flex gap-1">
            {PMC_PERIOD_OPTIONS.map((o) => (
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
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-4">Cargando datos…</p>
        ) : !hasData ? (
          <p className="text-sm text-muted-foreground py-4">
            Sin datos de PMC. Sincroniza con Intervals.icu para ver CTL / ATL / TSB.
          </p>
        ) : (
          <div className="space-y-5">

            {/* ── Freshness badge + análisis ── */}
            <div className={`rounded-xl border px-4 py-3 ${freshness.bg}`}>
              <div className="flex items-start gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-0.5">
                    Estado actual · TSB
                  </p>
                  <p className={`text-base font-bold ${freshness.color}`}>{freshness.label}</p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {insight.text || freshness.description}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-3xl font-bold tabular-nums ${freshness.color}`}>
                    {tsb != null ? (tsb >= 0 ? `+${tsb.toFixed(1)}` : tsb.toFixed(1)) : "—"}
                  </p>
                </div>
              </div>
              {insight.drivers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border/40 pt-2">
                  {insight.drivers.map((d) => (
                    <span
                      key={d.label}
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums ${toneClass(d.tone)}`}
                    >
                      {d.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* ── Summary stat cards ── */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  label: "CTL", unit: "", color: "text-blue-600 dark:text-blue-400",
                  value: fmt1(summary?.ctl),
                  sub: summary?.ctl != null ? "Fitness" : undefined,
                },
                {
                  label: "ATL", unit: "", color: "text-red-500 dark:text-red-400",
                  value: fmt1(summary?.atl),
                  sub: summary?.atl != null ? "Fatiga" : undefined,
                },
                {
                  label: "TSB", unit: "",
                  color: getCtlAtlColor(tsb),
                  value: tsb != null ? (tsb >= 0 ? `+${tsb.toFixed(1)}` : tsb.toFixed(1)) : "—",
                  sub: freshness.label,
                },
                {
                  label: "HRV", unit: "ms",
                  color: hrv != null ? (hrv >= 55 ? "text-emerald-600" : hrv >= 40 ? "text-amber-600" : "text-red-600") : "text-muted-foreground",
                  value: fmt1(hrv),
                  sub: hrv != null ? (hrv >= 55 ? "Excelente" : hrv >= 40 ? "Normal" : "Bajo") : undefined,
                },
              ].map((s) => (
                <div key={s.label} className="rounded-md border p-2.5">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className={`text-lg font-semibold tabular-nums mt-0.5 ${s.color}`}>
                    {s.value}
                    {s.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{s.unit}</span>}
                  </p>
                  {s.sub && <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{s.sub}</p>}
                </div>
              ))}
            </div>

            {/* ── Vista: presets + toggles ── */}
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

            {/* ── PMC chart — CTL / ATL (left) + TSB / HRV / FC rep. (right) ── */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                PMC · métricas seleccionadas
              </p>
              {active.size === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  Selecciona al menos una métrica en «Vista».
                </p>
              ) : (
                <>
              <ResponsiveContainer width="100%" height={230}>
                <ComposedChart data={pmcData} margin={{ top: 4, right: chartMarginRight, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={xInterval} />
                  {/* Left Y: CTL & ATL */}
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 10 }}
                    width={showLeft ? 36 : 0}
                    hide={!showLeft}
                  />
                  {/* Right Y: TSB with zone bands */}
                  {showTsb && (
                    <YAxis
                      yAxisId="tsb"
                      orientation="right"
                      tick={{ fontSize: 10 }}
                      width={36}
                      domain={[-65, 65]}
                    />
                  )}
                  {/* Right Y: HRV / FC rep. */}
                  {showWellness && (
                    <YAxis yAxisId="wellness" orientation="right" tick={{ fontSize: 10 }} width={40} />
                  )}

                  {/* TSB zone reference areas on TSB axis */}
                  {showTsb &&
                    TSB_ZONES.map((zone, i) => (
                      <ReferenceArea
                        key={i}
                        yAxisId="tsb"
                        y1={zone.y1}
                        y2={zone.y2}
                        fill={zone.fill}
                        fillOpacity={zone.fillOpacity}
                        strokeOpacity={0}
                      />
                    ))}

                  {/* TSB = 0 reference line */}
                  {showTsb && (
                    <ReferenceLine yAxisId="tsb" y={0} stroke="hsl(var(--border))" strokeWidth={1.5} />
                  )}

                  <Tooltip
                    contentStyle={{ fontSize: 12 }}
                    formatter={pmcTooltipFmt}
                    labelFormatter={(l) => `Fecha: ${l}`}
                  />

                  {/* TSB colored bars on TSB axis */}
                  {showTsb && (
                    <Bar yAxisId="tsb" dataKey="TSB" isAnimationActive={false} maxBarSize={10} opacity={0.9}>
                      {pmcData.map((entry, i) => (
                        <Cell key={i} fill={getTsbBarColor(entry.TSB)} />
                      ))}
                    </Bar>
                  )}

                  {/* CTL and ATL lines on left Y */}
                  {active.has("CTL") && (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="CTL"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  )}
                  {active.has("ATL") && (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="ATL"
                      stroke="#ef4444"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  )}
                  {/* HRV / FC rep. lines on wellness axis */}
                  {active.has("HRV") && (
                    <Line
                      yAxisId="wellness"
                      type="monotone"
                      dataKey="HRV"
                      stroke="#9333ea"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  )}
                  {active.has("RHR") && (
                    <Line
                      yAxisId="wellness"
                      type="monotone"
                      dataKey="RHR"
                      stroke="#f97316"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
                </>
              )}

              {/* PMC legend */}
              <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                {active.has("CTL") && (
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block w-5 border-t-[2.5px] border-blue-600" />
                    CTL · Fitness
                  </span>
                )}
                {active.has("ATL") && (
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block w-5 border-t-2 border-red-500" />
                    ATL · Fatiga
                  </span>
                )}
                {active.has("HRV") && (
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block w-5 border-t-2 border-purple-600" />
                    HRV · ms
                  </span>
                )}
                {active.has("RHR") && (
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block w-5 border-t-2 border-orange-500" />
                    FC rep. · bpm
                  </span>
                )}
                {showTsb && (
                  <>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "#16a34a", opacity: 0.85 }} />
                      TSB +5…+25 Fresco
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "#f97316", opacity: 0.85 }} />
                      TSB −10…0 Carga
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "#ef4444", opacity: 0.85 }} />
                      TSB &lt; −10 Fatigado
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* ── HRV chart with moving averages ── */}
            <div>
              <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  HRV · Variabilidad cardíaca
                </p>
                <div className="flex gap-1">
                  {HRV_MA_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      onClick={() => setMaOption(o.value)}
                      className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                        maOption === o.value
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:bg-accent"
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              <ResponsiveContainer width="100%" height={170}>
                <ComposedChart data={hrvData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={xInterval} />
                  <YAxis tick={{ fontSize: 10 }} unit=" ms" width={46} />

                  {/* HRV zone bands */}
                  <ReferenceArea y1={55} y2={130} fill="#10b981" fillOpacity={0.07} strokeOpacity={0} />
                  <ReferenceArea y1={40} y2={55}  fill="#f59e0b" fillOpacity={0.08} strokeOpacity={0} />
                  <ReferenceArea y1={0}  y2={40}  fill="#ef4444" fillOpacity={0.07} strokeOpacity={0} />

                  {/* Threshold lines */}
                  <ReferenceLine y={55} stroke="#10b981" strokeDasharray="4 2" strokeWidth={1} />
                  <ReferenceLine y={40} stroke="#f59e0b" strokeDasharray="4 2" strokeWidth={1} />

                  <Tooltip
                    contentStyle={{ fontSize: 11 }}
                    formatter={hrvTooltipFmt}
                    labelFormatter={(l) => `Fecha: ${l}`}
                  />

                  {/* Raw HRV colored bars */}
                  <Bar dataKey="HRV" isAnimationActive={false} maxBarSize={10} opacity={0.85}>
                    {hrvData.map((entry, i) => (
                      <Cell key={i} fill={getHrvBarColor(entry.HRV)} />
                    ))}
                  </Bar>

                  {/* Moving average lines */}
                  {showMA7 && (
                    <Line
                      type="monotone"
                      dataKey="MA7"
                      stroke="#f97316"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  )}
                  {showMA21 && (
                    <Line
                      type="monotone"
                      dataKey="MA21"
                      stroke="#9333ea"
                      strokeWidth={2}
                      strokeDasharray="5 2"
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>

              {/* HRV legend */}
              <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="inline-block w-3 h-3 rounded-sm bg-emerald-500/85" />
                  ≥ 55 ms — Bueno
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block w-3 h-3 rounded-sm bg-amber-500/85" />
                  40-54 ms — Normal
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block w-3 h-3 rounded-sm bg-red-500/85" />
                  &lt; 40 ms — Bajo
                </span>
                {showMA7 && (
                  <span className="flex items-center gap-1 ml-auto">
                    <span className="inline-block w-5 border-t-2 border-orange-500" />
                    MA 7d
                  </span>
                )}
                {showMA21 && (
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-5 border-t-2 border-dashed border-purple-600" />
                    MA 21d
                  </span>
                )}
              </div>
            </div>

            {/* ── TSB zone guide ── */}
            {showTsb && (
              <div className="rounded-md border border-border/60 bg-muted/20 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                  Referencia de zonas TSB
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {[
                    { range: "> +25",      label: "Pico / Tapering",     border: "border-lime-500/40",    bg: "bg-lime-500/10" },
                    { range: "+5 a +25",   label: "Fresco · Óptimo",     border: "border-emerald-500/40", bg: "bg-emerald-500/10" },
                    { range: "0 a +5",     label: "Neutral",              border: "border-amber-400/40",   bg: "bg-amber-400/10" },
                    { range: "-10 a 0",    label: "Carga normal",         border: "border-orange-500/40",  bg: "bg-orange-500/10" },
                    { range: "-25 a -10",  label: "Fatigado",             border: "border-red-500/40",     bg: "bg-red-500/10" },
                    { range: "< -25",      label: "Sobreentrenado",       border: "border-rose-600/40",    bg: "bg-rose-600/10" },
                  ].map((z) => (
                    <div
                      key={z.range}
                      className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-xs ${z.border} ${z.bg}`}
                    >
                      <span className="font-semibold tabular-nums text-foreground whitespace-nowrap">{z.range}</span>
                      <span className="text-muted-foreground truncate">{z.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        )}
      </CardContent>
    </Card>
  );
}
