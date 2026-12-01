import { useState, type ReactNode } from "react";
import { useParams, useNavigate, Link, Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ClipboardList, Edit, Settings, Dumbbell, Heart, Moon, Activity } from "lucide-react";
import { api } from "@/shared/api";
import { useAuthStore } from "@/shared/auth.store";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { useAthleteFormSummary, useAthleteFormTimeline, useAthletePowerCurve } from "@/modules/form/hooks/useForm";
import { useAthleteSleepSummary, useAthleteSleepTimeline } from "@/modules/sleep/hooks/useSleep";
import { useAthleteWeight, useAthleteWellness, useAthleteTrainingComments, useAthletePerformanceFactors } from "@/modules/wellness/hooks/useWellness";
import { useAthleteStressTestDetail, useAthleteStressTests } from "@/modules/stress_tests/hooks/useStressTests";
import { SleepTableWidget } from "@/modules/dashboard/widgets/SleepDetailWidget";
import TrainingPage from "@/modules/training/pages/TrainingPage";
import type { FormPoint } from "@/modules/form/types";

// ── Shared helpers ──────────────────────────────────────────────────────────────

function fmt1(n: number | null | undefined) { return n != null ? n.toFixed(1) : "—"; }
function fmtInt(n: number | null | undefined) { return n != null ? Math.round(n).toString() : "—"; }
function fmtDate(iso: string) {
  return new Date(iso + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}
function fmtHours(secs: number | null | undefined) {
  if (secs == null) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return `${h}h ${m}m`;
}

function StatCard({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  return (
    <div className="rounded-md border p-3 space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${color ?? ""}`}>
        {value}
        {unit && <span className="text-xs font-normal text-muted-foreground ml-1">{unit}</span>}
      </p>
    </div>
  );
}

function PeriodBtn({ options, value, onChange }: { options: { label: string; value: number }[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${value === o.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"
            }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Forma tab ────────────────────────────────────────────────────────────────────

type MetricKey = "CTL" | "ATL" | "TSB" | "HRV" | "RHR";

const METRICS: { key: MetricKey; label: string; color: string; dashed?: boolean; yAxis?: "right"; unit?: string }[] = [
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

const PERIOD_FORM = [{ label: "7d", value: 7 }, { label: "30d", value: 30 }, { label: "90d", value: 90 }, { label: "180d", value: 180 }, { label: "360d", value: 360 }, { label: "Todo", value: 9999 }];

function activePreset(active: Set<MetricKey>) {
  for (const p of PRESETS) {
    if (p.keys.length === active.size && p.keys.every((k) => active.has(k))) return p.label;
  }
  return null;
}

function AthleteFormView({ userId }: { userId: number }) {
  const { data: summary } = useAthleteFormSummary(userId);
  const [period, setPeriod] = useState(90);
  const { data: timeline, isLoading } = useAthleteFormTimeline(userId, period >= 9999 ? undefined : period);
  const { data: powerCurve } = useAthletePowerCurve(userId);
  const [active, setActive] = useState<Set<MetricKey>>(new Set(["CTL", "ATL", "TSB"]));

  const sorted = (timeline ?? []).slice().sort((a: FormPoint, b: FormPoint) => a.date.localeCompare(b.date));
  const hasData = sorted.length > 0;
  const showRight = active.has("HRV") || active.has("RHR");
  const showLeft = active.has("CTL") || active.has("ATL") || active.has("TSB");
  const currentPreset = activePreset(active);

  const chartData = sorted.map((r: FormPoint) => ({
    label: r.date.slice(5),
    CTL: r.ctl != null ? +r.ctl.toFixed(1) : null,
    ATL: r.atl != null ? +r.atl.toFixed(1) : null,
    TSB: r.tsb != null ? +r.tsb.toFixed(1) : null,
    HRV: r.hrv != null ? +r.hrv.toFixed(1) : null,
    RHR: r.resting_hr,
  }));
  const interval = chartData.length > 60 ? Math.floor(chartData.length / 8) : 6;

  const tsbColor = (v: number | null | undefined) => v == null ? "" : v > 5 ? "text-emerald-600" : v < -20 ? "text-rose-600" : "text-amber-600";

  if (isLoading) return <p className="text-sm text-muted-foreground py-4">Cargando datos de forma…</p>;

  if (!hasData) return (
    <Card>
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        Sin datos de forma para este atleta. Sincroniza Intervals.icu para ver CTL / ATL / TSB / HRV.
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <StatCard label="CTL (Fitness)" value={fmt1(summary?.ctl)} unit="TSS/d" color="text-blue-600" />
        <StatCard label="ATL (Fatiga)" value={fmt1(summary?.atl)} unit="" color="text-red-500" />
        <StatCard label="TSB (Forma)" value={fmt1(summary?.tsb)} color={tsbColor(summary?.tsb)} />
        <StatCard label="HRV" value={fmt1(summary?.hrv)} unit="ms" color="text-purple-600" />
        <StatCard label="FC reposo" value={summary?.resting_hr != null ? String(summary.resting_hr) : "—"} unit="bpm" color="text-orange-500" />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Tendencias</CardTitle>
            <PeriodBtn options={PERIOD_FORM} value={period} onChange={setPeriod} />
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-xs text-muted-foreground">Vista:</span>
            {PRESETS.map((p) => (
              <button key={p.label} onClick={() => setActive(new Set(p.keys))}
                className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors border ${currentPreset === p.label ? "bg-primary text-primary-foreground border-transparent" : "border-border text-muted-foreground hover:bg-accent"}`}>
                {p.label}
              </button>
            ))}
            <span className="text-muted-foreground/40 text-xs mx-1">|</span>
            {METRICS.map((m) => (
              <button key={m.key}
                onClick={() => setActive((prev) => { const n = new Set(prev); n.has(m.key) ? n.delete(m.key) : n.add(m.key); return n; })}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors border ${active.has(m.key) ? "border-transparent text-white" : "border-border text-muted-foreground hover:bg-accent"}`}
                style={active.has(m.key) ? { backgroundColor: m.color } : undefined}>
                {m.label}
              </button>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData} margin={{ top: 4, right: showRight ? 36 : 8, bottom: 0, left: showLeft ? -8 : 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={interval} />
              <YAxis yAxisId="left" tick={{ fontSize: 11 }} width={showLeft ? 36 : 0} hide={!showLeft} />
              {showRight && <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} width={36} />}
              <Tooltip contentStyle={{ fontSize: 12 }} labelFormatter={(l) => `Fecha: ${l}`} />
              {showLeft && <ReferenceLine yAxisId="left" y={0} stroke="hsl(var(--border))" strokeDasharray="4 2" />}
              {METRICS.filter((m) => active.has(m.key)).map((m) => (
                <Line key={m.key} yAxisId={m.yAxis ?? "left"} type="monotone" dataKey={m.key}
                  stroke={m.color} dot={false} strokeWidth={m.key === "TSB" ? 1.5 : 2}
                  strokeDasharray={m.dashed ? "4 2" : undefined} isAnimationActive={false} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* TSB bars */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Forma (TSB)</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={interval} />
              <YAxis tick={{ fontSize: 11 }} width={36} />
              <Tooltip contentStyle={{ fontSize: 12 }} formatter={(v: number) => [`${v?.toFixed(1)}`, "TSB"]} labelFormatter={(l) => `Fecha: ${l}`} />
              <ReferenceLine y={0} stroke="hsl(var(--border))" strokeWidth={1.5} />
              <ReferenceLine y={5} stroke="#16a34a" strokeDasharray="4 2" strokeWidth={1} />
              <ReferenceLine y={-20} stroke="#ef4444" strokeDasharray="4 2" strokeWidth={1} />
              <Bar dataKey="TSB" isAnimationActive={false} maxBarSize={10}>
                {chartData.map((entry, i) => (
                  <Cell key={i} fill={(entry.TSB ?? 0) >= 0 ? "#16a34a" : "#ef4444"} fillOpacity={0.85} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Power curve */}
      {(() => {
        const hasWatts = (powerCurve ?? []).some((p) => p.watts != null);
        if (!hasWatts) return null;
        const pcData = (powerCurve ?? []).map((p) => ({ label: p.label, watts: p.watts ?? 0 }));
        const maxW = Math.max(...pcData.map((d) => d.watts), 1);
        return (
          <Card>
            <CardHeader className="pb-2">
              <div>
                <CardTitle className="text-base">Curva de potencia</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">Potencia máxima media — mejor esfuerzo por duración</p>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={pcData} margin={{ top: 16, right: 8, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={44} domain={[0, Math.ceil(maxW * 1.15)]} tickFormatter={(v: number) => `${v}W`} />
                  <Tooltip contentStyle={{ fontSize: 12 }} formatter={(v: number) => [`${v} W`, "Potencia máx."]} />
                  <Bar dataKey="watts" isAnimationActive={false} radius={[3, 3, 0, 0]}>
                    {pcData.map((entry, i) => (
                      <Cell key={i} fill={entry.watts >= maxW * 0.85 ? "#2563eb" : "#93c5fd"} />
                    ))}
                    <LabelList dataKey="watts" position="top" formatter={(v: number) => v > 0 ? `${v}W` : ""} style={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-5 gap-2">
                {(powerCurve ?? []).map((p) => (
                  <div key={p.duration_seconds} className="rounded-md border p-2 text-center space-y-0.5">
                    <p className="text-xs text-muted-foreground">{p.label}</p>
                    <p className="text-base font-semibold tabular-nums text-blue-600">{p.watts != null ? `${p.watts}W` : "—"}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })()}
    </div>
  );
}

// ── Sueño tab ────────────────────────────────────────────────────────────────────

const PERIOD_SLEEP = [{ label: "7d", value: 7 }, { label: "30d", value: 30 }, { label: "90d", value: 90 }, { label: "180d", value: 180 }, { label: "360d", value: 360 }, { label: "Todo", value: 3650 }];

function AthleteSleepView({ userId }: { userId: number }) {
  const { data: summary } = useAthleteSleepSummary(userId);
  const [period, setPeriod] = useState(30);
  const { data: timeline, isLoading } = useAthleteSleepTimeline(userId, period);

  const sorted = (timeline ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const hasData = sorted.length > 0;

  const chartData = sorted.map((r) => ({
    label: fmtDate(r.date),
    deep: r.deep_sleep_seconds != null ? +(r.deep_sleep_seconds / 3600).toFixed(2) : null,
    rem: r.rem_sleep_seconds != null ? +(r.rem_sleep_seconds / 3600).toFixed(2) : null,
    light: r.light_sleep_seconds != null ? +(r.light_sleep_seconds / 3600).toFixed(2) : null,
    score: r.sleep_score,
  }));
  const interval = chartData.length > 20 ? Math.floor(chartData.length / 7) : 3;

  if (isLoading) return <p className="text-sm text-muted-foreground py-4">Cargando datos de sueño…</p>;

  if (!hasData) return (
    <Card>
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        Sin datos de sueño. Los datos de sueño se obtienen mediante integración con Garmin Connect.
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Sueño total (últ.)" value={fmtHours(summary?.total_hours != null ? summary.total_hours * 3600 : null)} color="text-indigo-600" />
        <StatCard label="Profundo (últ.)" value={fmtHours(summary?.deep_hours != null ? summary.deep_hours * 3600 : null)} color="text-blue-600" />
        <StatCard label="Sleep Score (últ.)" value={fmtInt(summary?.sleep_score)} color="text-purple-600" />
        <StatCard label="Media score 7d" value={fmt1(summary?.avg_score_7d)} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Fases de sueño y score</CardTitle>
            <PeriodBtn options={PERIOD_SLEEP} value={period} onChange={setPeriod} />
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={chartData} margin={{ top: 4, right: 36, bottom: 0, left: -8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={interval} />
              <YAxis yAxisId="hours" tick={{ fontSize: 11 }} width={36} unit="h" />
              <YAxis yAxisId="score" orientation="right" tick={{ fontSize: 11 }} width={36} domain={[0, 100]} />
              <Tooltip contentStyle={{ fontSize: 11 }} />
              <Bar yAxisId="hours" dataKey="deep" stackId="s" fill="#1d4ed8" name="Profundo" isAnimationActive={false} />
              <Bar yAxisId="hours" dataKey="rem" stackId="s" fill="#7c3aed" name="REM" isAnimationActive={false} />
              <Bar yAxisId="hours" dataKey="light" stackId="s" fill="#93c5fd" name="Ligero" isAnimationActive={false} />
              <Line yAxisId="score" type="monotone" dataKey="score" stroke="#f97316" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls name="Score" />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-blue-700 inline-block" /> Profundo</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-violet-600 inline-block" /> REM</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-blue-300 inline-block" /> Ligero</span>
            <span className="flex items-center gap-1 ml-auto"><span className="w-4 h-0.5 bg-orange-500 inline-block" /> Score (der.)</span>
          </div>
        </CardContent>
      </Card>

      {/* Daily Sleep Detail Table for Athlete */}
      <SleepTableWidget days={period} onDaysChange={setPeriod} userId={userId} />
    </div>
  );
}

// ── Seguimiento tab ──────────────────────────────────────────────────────────────

const SENSATION_BADGE_ADMIN: Record<string, string> = {
  muy_mal: "bg-red-100 text-red-700",
  mal: "bg-orange-100 text-orange-700",
  normal: "bg-yellow-100 text-yellow-700",
  bien: "bg-green-100 text-green-700",
  muy_bien: "bg-emerald-100 text-emerald-800",
};
const SENSATION_LABEL: Record<string, string> = {
  muy_mal: "Muy mal", mal: "Mal", normal: "Normal", bien: "Bien", muy_bien: "Muy bien",
};
const IMPACT_BADGE_ADMIN: Record<string, string> = {
  positivo: "bg-green-100 text-green-700",
  neutro: "bg-gray-100 text-gray-600",
  negativo: "bg-red-100 text-red-700",
};

function AthleteWellnessView({ userId }: { userId: number }) {
  const { data: weightData, isLoading: weightLoading } = useAthleteWeight(userId, 1, 60);
  const { data: wellnessData, isLoading: wellnessLoading } = useAthleteWellness(userId, 1, 30);
  const { data: commentsData } = useAthleteTrainingComments(userId, 1, 15);
  const { data: factorsData } = useAthletePerformanceFactors(userId, 1, 15);

  const weights = (weightData?.data ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const entries = (wellnessData?.data ?? []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const comments = commentsData?.data ?? [];
  const factors = factorsData?.data ?? [];

  const hasWeight = weights.length > 0;
  const hasWellness = entries.length > 0;

  const weightChartData = weights.map((w) => ({ label: fmtDate(w.date), kg: w.weight_kg }));
  const latestWeight = weights[weights.length - 1];
  const firstWeight = weights[0];
  const weightDelta = latestWeight && firstWeight ? latestWeight.weight_kg - firstWeight.weight_kg : null;

  if (weightLoading || wellnessLoading) return <p className="text-sm text-muted-foreground py-4">Cargando datos de seguimiento…</p>;

  if (!hasWeight && !hasWellness && comments.length === 0 && factors.length === 0) return (
    <Card>
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        Sin datos de seguimiento para este atleta.
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      {/* Weight section */}
      {hasWeight && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard label="Peso actual" value={latestWeight ? latestWeight.weight_kg.toFixed(1) : "—"} unit="kg" color="text-blue-600" />
            <StatCard label="Mínimo período" value={Math.min(...weights.map((w) => w.weight_kg)).toFixed(1)} unit="kg" />
            <StatCard label="Máximo período" value={Math.max(...weights.map((w) => w.weight_kg)).toFixed(1)} unit="kg" />
            <StatCard
              label="Variación"
              value={weightDelta != null ? `${weightDelta >= 0 ? "+" : ""}${weightDelta.toFixed(1)}` : "—"}
              unit="kg"
              color={weightDelta == null ? "" : weightDelta > 0 ? "text-red-500" : "text-emerald-600"}
            />
          </div>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Evolución del peso</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={180}>
                <AreaChart data={weightChartData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
                  <defs>
                    <linearGradient id="wGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={Math.max(1, Math.floor(weightChartData.length / 6))} />
                  <YAxis tick={{ fontSize: 11 }} width={40} domain={["auto", "auto"]} />
                  <Tooltip contentStyle={{ fontSize: 12 }} formatter={(v: number) => [`${v} kg`, "Peso"]} />
                  <Area type="monotone" dataKey="kg" stroke="#2563eb" strokeWidth={2} fill="url(#wGrad)" dot={false} isAnimationActive={false} connectNulls />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </>
      )}

      {/* Wellness survey section */}
      {hasWellness && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Encuesta de seguimiento (últimas {entries.length} entradas)</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground uppercase tracking-wide">
                    <th className="pb-2 pr-4 font-medium text-left">Fecha</th>
                    {Object.keys(entries[0]?.values ?? {}).slice(0, 5).map((k) => (
                      <th key={k} className="pb-2 pr-4 font-medium text-center capitalize">{k}</th>
                    ))}
                    <th className="pb-2 font-medium text-left">Notas</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.slice(0, 15).map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 text-muted-foreground whitespace-nowrap">{fmtDate(e.date)}</td>
                      {Object.keys(entries[0]?.values ?? {}).slice(0, 5).map((k) => (
                        <td key={k} className="py-2 pr-4 text-center tabular-nums">
                          {e.values[k] != null ? String(e.values[k]) : "—"}
                        </td>
                      ))}
                      <td className="py-2 text-xs text-muted-foreground max-w-[160px] truncate">{e.notes ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Training comments */}
      {comments.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Comentarios de entrenamiento</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {comments.map((c) => (
              <div key={c.id} className="rounded-lg border p-3 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${SENSATION_BADGE_ADMIN[c.sensation] ?? "bg-muted text-muted-foreground"}`}>
                    {SENSATION_LABEL[c.sensation] ?? c.sensation}
                  </span>
                  {c.activity_name && (
                    <span className="text-xs text-muted-foreground">· {c.activity_name}</span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {new Date(c.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </div>
                <p className="text-sm">{c.comment}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Performance factors */}
      {factors.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Factores de rendimiento</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {factors.map((f) => (
              <div key={f.id} className="rounded-lg border p-3 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${IMPACT_BADGE_ADMIN[f.impact] ?? "bg-muted text-muted-foreground"}`}>
                    {f.impact.charAt(0).toUpperCase() + f.impact.slice(1)}
                  </span>
                  <span className="text-xs bg-accent/60 text-accent-foreground rounded px-1.5 py-0.5">
                    {f.category.charAt(0).toUpperCase() + f.category.slice(1)}
                  </span>
                  <span className="text-xs text-muted-foreground">{fmtDate(f.date)}</span>
                </div>
                <p className="text-sm font-medium">{f.title}</p>
                {f.notes && <p className="text-xs text-muted-foreground">{f.notes}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ── Pruebas de esfuerzo tab ───────────────────────────────────────────────────────

const STRESS_TYPE_LABEL: Record<string, string> = {
  ramp: "Ramp", step: "Step / Lactate", incremental: "Incremental", field: "Field", custom: "Custom",
};

const STRESS_COLORS = ["#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#be185d", "#78716c"];

function formatElapsed(secs: number) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function AthleteStressDetail({ userId, testId, onBack }: { userId: number; testId: number; onBack: () => void }) {
  const { data: test, isLoading } = useAthleteStressTestDetail(userId, testId);
  const [visibleCols, setVisibleCols] = useState<Set<string> | null>(null);

  if (isLoading) return <p className="text-sm text-muted-foreground py-4">Cargando prueba…</p>;
  if (!test) return <p className="text-sm text-destructive py-4">Prueba no encontrada.</p>;

  const columns = test.columns;
  const active = visibleCols ?? new Set(columns);
  const chartData = test.data_points.map((p) => ({ elapsed_seconds: p.elapsed_seconds, ...p.values }));
  const colLabel = (col: string) => test.column_meta[col]?.label ?? col;
  const colUnit = (col: string) => test.column_meta[col]?.unit ?? "";

  function toggleCol(col: string) {
    const next = new Set(active);
    next.has(col) ? next.delete(col) : next.add(col);
    setVisibleCols(next);
  }

  return (
    <div className="space-y-4">
      <div>
        <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground mb-1 block">
          ← Volver a la lista
        </button>
        <h3 className="text-xl font-bold">{test.name}</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          {fmtDate(test.date)} · {STRESS_TYPE_LABEL[test.test_type] ?? test.test_type} · {test.point_count} puntos
        </p>
        {test.notes && <p className="text-sm text-muted-foreground mt-1 italic">{test.notes}</p>}
      </div>

      {test.expected_values.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Valores objetivo</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {test.expected_values.map((ev) => (
                <div key={ev.key} className="rounded-md border p-3 space-y-0.5">
                  <p className="text-xs text-muted-foreground">{ev.label}</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {ev.value}
                    {ev.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{ev.unit}</span>}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base">Serie temporal</CardTitle>
            <div className="flex flex-wrap gap-1">
              {columns.map((col) => (
                <button key={col} onClick={() => toggleCol(col)}
                  className={`text-xs px-2 py-1 rounded-full border transition-colors ${active.has(col) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                    }`}>
                  {colLabel(col)}{colUnit(col) ? ` (${colUnit(col)})` : ""}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin puntos de datos.</p>
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="elapsed_seconds" tickFormatter={formatElapsed} tick={{ fontSize: 11 }}
                  label={{ value: "Tiempo (mm:ss)", position: "insideBottomRight", offset: -4, fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={40} />
                <Tooltip labelFormatter={(v) => `Tiempo: ${formatElapsed(Number(v))}`}
                  formatter={(value, name) => [`${value}${colUnit(String(name)) ? ` ${colUnit(String(name))}` : ""}`, colLabel(String(name))]} />
                <Legend formatter={(name) => colLabel(String(name))} />
                {columns.map((col, i) =>
                  active.has(col) ? (
                    <Line key={col} type="monotone" dataKey={col}
                      stroke={STRESS_COLORS[i % STRESS_COLORS.length]} dot={false} strokeWidth={2} isAnimationActive={false} />
                  ) : null
                )}
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {columns.length > 0 && test.data_points.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Resumen</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                    <th className="pb-2 pr-6 font-medium">Métrica</th>
                    <th className="pb-2 pr-4 font-medium">Mín.</th>
                    <th className="pb-2 pr-4 font-medium">Máx.</th>
                    <th className="pb-2 pr-4 font-medium">Media</th>
                    <th className="pb-2 font-medium">Último</th>
                  </tr>
                </thead>
                <tbody>
                  {columns.map((col) => {
                    const vals = test.data_points.map((p) => p.values[col]).filter((v) => v != null);
                    if (!vals.length) return null;
                    const min = Math.min(...vals);
                    const max = Math.max(...vals);
                    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
                    const last = vals[vals.length - 1];
                    const unit = colUnit(col);
                    const fmt = (n: number) => `${n.toFixed(1)}${unit ? ` ${unit}` : ""}`;
                    return (
                      <tr key={col} className="border-b last:border-0">
                        <td className="py-2 pr-6 font-medium">{colLabel(col)}</td>
                        <td className="py-2 pr-4 tabular-nums">{fmt(min)}</td>
                        <td className="py-2 pr-4 tabular-nums">{fmt(max)}</td>
                        <td className="py-2 pr-4 tabular-nums">{fmt(avg)}</td>
                        <td className="py-2 tabular-nums">{fmt(last)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function AthleteStressView({ userId }: { userId: number }) {
  const { data, isLoading } = useAthleteStressTests(userId);
  const [selectedTestId, setSelectedTestId] = useState<number | null>(null);
  const tests = data?.data ?? [];

  if (selectedTestId !== null) {
    return <AthleteStressDetail userId={userId} testId={selectedTestId} onBack={() => setSelectedTestId(null)} />;
  }

  if (isLoading) return <p className="text-sm text-muted-foreground py-4">Cargando pruebas de esfuerzo…</p>;

  if (tests.length === 0) return (
    <Card>
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        Este atleta no tiene pruebas de esfuerzo registradas.
      </CardContent>
    </Card>
  );

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Historial de pruebas ({data?.meta.total ?? tests.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {tests.map((t) => (
          <div key={t.id} className="flex items-center gap-4 py-3 border-b last:border-0">
            <div className="flex-1 min-w-0">
              <button onClick={() => setSelectedTestId(t.id)}
                className="text-sm font-medium hover:underline text-left truncate block">
                {t.name}
              </button>
              <p className="text-xs text-muted-foreground mt-0.5">
                {fmtDate(t.date)} · {STRESS_TYPE_LABEL[t.test_type] ?? t.test_type} · {t.point_count} puntos
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {t.expected_values.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {t.expected_values.length} objetivo{t.expected_values.length !== 1 ? "s" : ""}
                </span>
              )}
              <Button variant="outline" size="sm" onClick={() => setSelectedTestId(t.id)}>Ver</Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ── Tab definitions ──────────────────────────────────────────────────────────────

type Tab = "training" | "form" | "sleep" | "wellness" | "stress";

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: "training", label: "Entrenamiento", icon: <Dumbbell className="h-3.5 w-3.5" /> },
  { id: "form", label: "Estado de forma", icon: <Activity className="h-3.5 w-3.5" /> },
  { id: "sleep", label: "Sueño", icon: <Moon className="h-3.5 w-3.5" /> },
  { id: "wellness", label: "Seguimiento", icon: <Heart className="h-3.5 w-3.5" /> },
  { id: "stress", label: "Pruebas de esfuerzo", icon: <ClipboardList className="h-3.5 w-3.5" /> },
];

// ── Main page ────────────────────────────────────────────────────────────────────

export default function AdminAthleteDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const uid = Number(userId);
  const [activeTab, setActiveTab] = useState<Tab>("training");

  const { data: athlete } = useQuery({
    queryKey: ["athlete-profile", uid],
    queryFn: async () => {
      const { data } = await api.get<{ data: { first_name: string; last_name: string; is_active: boolean; email: string } }>(
        `/athletes/${uid}`
      );
      return data.data;
    },
    enabled: !!uid,
  });

  if (user?.role !== "admin") return <Navigate to="/dashboard" replace />;

  const athleteName = athlete ? `${athlete.first_name} ${athlete.last_name}` : "Atleta";

  return (
    <div className="space-y-4">
      {/* ── Back link ────────────────────────────────────────────────────────── */}
      <button
        onClick={() => navigate("/athletes")}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        ← Volver a atletas
      </button>

      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold">{athleteName}</h2>
            {athlete?.is_active === false && (
              <span className="text-xs rounded px-1.5 py-0.5 bg-muted text-muted-foreground">Inactivo</span>
            )}
          </div>
          {athlete?.email && <p className="text-sm text-muted-foreground mt-0.5">{athlete.email}</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to={`/athletes/${uid}/integrations`}>
              <Settings className="h-4 w-4 mr-1.5" />
              Integraciones
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to={`/athletes/${uid}`}>
              <Edit className="h-4 w-4 mr-1.5" />
              Editar perfil
            </Link>
          </Button>
        </div>
      </div>

      {/* ── Tab bar ──────────────────────────────────────────────────────────── */}
      <div className="flex gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${activeTab === t.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Tab content ──────────────────────────────────────────────────────── */}
      <div>
        {activeTab === "training" && (
          <TrainingPage userId={uid} athleteName={athleteName} />
        )}
        {activeTab === "form" && (
          <AthleteFormView userId={uid} />
        )}
        {activeTab === "sleep" && (
          <AthleteSleepView userId={uid} />
        )}
        {activeTab === "wellness" && (
          <AthleteWellnessView userId={uid} />
        )}
        {activeTab === "stress" && (
          <AthleteStressView userId={uid} />
        )}
      </div>
    </div>
  );
}
