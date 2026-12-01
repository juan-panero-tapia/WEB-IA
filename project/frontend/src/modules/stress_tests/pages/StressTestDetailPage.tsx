import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Activity } from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import SectionHero from "@/shared/components/SectionHero";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import {
  useAnalyzeCpet,
  useDeleteStressTest,
  useDownloadCpetReport,
  useStressTestDetail,
} from "../hooks/useStressTests";
import type { CpetAnalysis, CpetSmoothedPoint, DataPoint, VslopeScatterPoint } from "../types";

// ── Constants ─────────────────────────────────────────────────────────────────

const COLORS = ["#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#be185d", "#78716c"];

const TYPE_LABEL: Record<string, string> = {
  ramp: "Ramp", step: "Step / Lactate", incremental: "Incremental", field: "Field", custom: "Custom",
};

// ── Formatters ────────────────────────────────────────────────────────────────

function formatElapsed(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Decimal minutes (e.g. 7.033) → "7:02" */
function fmtMin(v: number): string {
  const m = Math.floor(v);
  const s = Math.round((v % 1) * 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function flattenPoints(points: DataPoint[]): Record<string, number>[] {
  return points.map((p) => ({ elapsed_seconds: p.elapsed_seconds, ...p.values }));
}

function fmt1(v: number | null | undefined): string {
  return v != null ? v.toFixed(1) : "—";
}

function fmtInt(v: number | null | undefined): string {
  return v != null ? String(Math.round(v)) : "—";
}

// ── CPET sub-components ───────────────────────────────────────────────────────

function KpiCard({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className="space-y-0.5 rounded-2xl border border-border/70 bg-background/70 p-3 shadow-sm">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">
        {value}
        {unit && <span className="text-xs font-normal text-muted-foreground ml-1">{unit}</span>}
      </p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function VentEquivChart({
  data, vt1RefX, vt2RefX,
}: {
  data: CpetSmoothedPoint[];
  vt1RefX: number;
  vt2RefX: number;
}) {
  return (
    <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
      <CardHeader><CardTitle className="text-sm">Equivalentes ventilatorios</CardTitle></CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="t_min" tickFormatter={fmtMin} tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={35} domain={["auto", "auto"]} />
            <Tooltip labelFormatter={(v) => `Tiempo: ${fmtMin(Number(v))}`} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine x={vt1RefX} stroke="#2196F3" strokeDasharray="4 4"
              label={{ value: "VT1", fill: "#2196F3", fontSize: 10, position: "top" }} />
            <ReferenceLine x={vt2RefX} stroke="#ef4444" strokeDasharray="4 4"
              label={{ value: "VT2", fill: "#ef4444", fontSize: 10, position: "top" }} />
            <Line type="monotone" dataKey="VE_VO2" stroke="#3b82f6" dot={false} strokeWidth={2}
              name="VE/VO₂" isAnimationActive={false} connectNulls />
            <Line type="monotone" dataKey="VE_VCO2" stroke="#ef4444" dot={false} strokeWidth={2}
              name="VE/VCO₂" isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function Vo2kgChart({
  data, vt1, vt2,
}: {
  data: CpetSmoothedPoint[];
  vt1: CpetAnalysis["vt1"];
  vt2: CpetAnalysis["vt2"];
}) {
  const vt1RefX = vt1.t_sec / 60;
  const vt2RefX = vt2.t_sec / 60;
  return (
    <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
      <CardHeader><CardTitle className="text-sm">VO₂/kg vs tiempo</CardTitle></CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="t_min" tickFormatter={fmtMin} tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={40} />
            <Tooltip
              labelFormatter={(v) => `Tiempo: ${fmtMin(Number(v))}`}
              formatter={(v) => [`${v} mL/kg/min`, "VO₂/kg"]}
            />
            <ReferenceLine x={vt1RefX} stroke="#2196F3" strokeDasharray="4 4"
              label={{ value: "VT1", fill: "#2196F3", fontSize: 10, position: "top" }} />
            <ReferenceLine x={vt2RefX} stroke="#ef4444" strokeDasharray="4 4"
              label={{ value: "VT2", fill: "#ef4444", fontSize: 10, position: "top" }} />
            {vt1.VO2kg != null && (
              <ReferenceLine y={vt1.VO2kg} stroke="#2196F3" strokeDasharray="2 2" strokeOpacity={0.5} />
            )}
            {vt2.VO2kg != null && (
              <ReferenceLine y={vt2.VO2kg} stroke="#ef4444" strokeDasharray="2 2" strokeOpacity={0.5} />
            )}
            <Line type="monotone" dataKey="VO2kg" stroke="#16a34a" dot={false} strokeWidth={2}
              name="VO₂/kg" isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function PetChart({
  data, vt1RefX, vt2RefX,
}: {
  data: CpetSmoothedPoint[];
  vt1RefX: number;
  vt2RefX: number;
}) {
  return (
    <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
      <CardHeader><CardTitle className="text-sm">PetO₂ y PetCO₂</CardTitle></CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="t_min" tickFormatter={fmtMin} tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={35} />
            <Tooltip labelFormatter={(v) => `Tiempo: ${fmtMin(Number(v))}`} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine x={vt1RefX} stroke="#2196F3" strokeDasharray="4 4"
              label={{ value: "VT1", fill: "#2196F3", fontSize: 10, position: "top" }} />
            <ReferenceLine x={vt2RefX} stroke="#ef4444" strokeDasharray="4 4"
              label={{ value: "VT2", fill: "#ef4444", fontSize: 10, position: "top" }} />
            <Line type="monotone" dataKey="PetO2" stroke="#f97316" dot={false} strokeWidth={2}
              name="PetO₂" isAnimationActive={false} connectNulls />
            <Line type="monotone" dataKey="PetCO2" stroke="#3b82f6" dot={false} strokeWidth={2}
              name="PetCO₂" isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function VslopeChart({ scatter }: { scatter: VslopeScatterPoint[] }) {
  if (!scatter.length) {
    return (
      <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
        <CardHeader><CardTitle className="text-sm">V-Slope (VCO₂ vs VO₂)</CardTitle></CardHeader>
        <CardContent><p className="text-sm text-muted-foreground">Sin datos de V-slope.</p></CardContent>
      </Card>
    );
  }

  const tMin = Math.min(...scatter.map((p) => p.t_sec));
  const tMax = Math.max(...scatter.map((p) => p.t_sec));

  function timeToColor(t: number): string {
    const r = tMax > tMin ? (t - tMin) / (tMax - tMin) : 0;
    const red = Math.round(r * 220);
    const blue = Math.round((1 - r) * 200);
    return `rgb(${red},80,${blue})`;
  }

  return (
    <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
      <CardHeader><CardTitle className="text-sm">V-Slope (VCO₂ vs VO₂)</CardTitle></CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <ScatterChart margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis type="number" dataKey="VO2_L" name="VO₂" unit=" L/min" tick={{ fontSize: 11 }}
              label={{ value: "VO₂ (L/min)", position: "insideBottomRight", offset: -4, fontSize: 10 }} />
            <YAxis type="number" dataKey="VCO2_L" name="VCO₂" unit=" L/min" tick={{ fontSize: 11 }} width={48} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3" }}
              formatter={(v: unknown) => [`${v} L/min`]}
            />
            <Scatter data={scatter} fill="#3b82f6">
              {scatter.map((p, i) => (
                <Cell key={i} fill={timeToColor(p.t_sec)} />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
        <p className="text-xs text-muted-foreground mt-1 text-center">Color: azul → rojo (progresión temporal)</p>
      </CardContent>
    </Card>
  );
}

// ── CPET run form ─────────────────────────────────────────────────────────────

function CpetRunForm({
  onRun, isPending,
}: {
  onRun: (pesoKg: number | null) => void;
  isPending: boolean;
}) {
  const [pesoKg, setPesoKg] = useState("");
  return (
    <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
      <CardHeader><CardTitle className="text-base">Ejecutar análisis CPET</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          El análisis detecta VT1, VT2 y el V-slope a partir de los gases espirados. Introduce el
          peso opcionalmente para calcular VO₂/kg si no está en los datos.
        </p>
        <div className="flex items-end gap-3">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Peso corporal (kg) — opcional</label>
            <input
              type="number"
              min="30"
              max="180"
              step="0.1"
              className="h-9 w-28 rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="75.0"
              value={pesoKg}
              onChange={(e) => setPesoKg(e.target.value)}
            />
          </div>
          <Button
            disabled={isPending}
            onClick={() => onRun(pesoKg ? parseFloat(pesoKg) : null)}
          >
            {isPending ? "Analizando…" : "Ejecutar análisis"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ── CPET analysis view ────────────────────────────────────────────────────────

function CpetAnalysisView({
  analysis,
  onDownload,
  isDownloading,
  onRerun,
  isRerunning,
}: {
  analysis: CpetAnalysis;
  onDownload: () => void;
  isDownloading: boolean;
  onRerun: (pesoKg: number | null) => void;
  isRerunning: boolean;
}) {
  const [showRerun, setShowRerun] = useState(false);
  const { maximal, vt1, vt2, vslope, zones, quality, smooth_data } = analysis;
  const vt1RefX = vt1.t_sec / 60;
  const vt2RefX = vt2.t_sec / 60;
  const sd: CpetSmoothedPoint[] = smooth_data ?? [];

  return (
    <div className="space-y-6">
      {/* Quality badges + Download */}
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap gap-2">
          {quality.max_test_confirmed && (
            <span className="rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs px-2.5 py-1 font-medium">
              ✓ Test máximo (RER {quality.rqmax})
            </span>
          )}
          {quality.hrmax_achieved && (
            <span className="rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-xs px-2.5 py-1 font-medium">
              ✓ FCmax alcanzada
            </span>
          )}
          {quality.has_power && (
            <span className="rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 text-xs px-2.5 py-1 font-medium">
              ✓ Potencia disponible
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" className="text-xs text-muted-foreground"
            onClick={() => setShowRerun((v) => !v)}>
            Re-analizar
          </Button>
          <Button variant="outline" size="sm" disabled={isDownloading} onClick={onDownload}>
            {isDownloading ? "Generando PDF…" : "⬇ Descargar PDF"}
          </Button>
        </div>
      </div>

      {/* Optional re-run form */}
      {showRerun && (
        <CpetRunForm
          onRun={(kg) => { onRerun(kg); setShowRerun(false); }}
          isPending={isRerunning}
        />
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard label="VO₂max" value={fmt1(maximal.vo2max_kg)} unit="mL/kg/min" />
        <KpiCard label="FCmax" value={fmtInt(maximal.hrmax)} unit="bpm" />
        <KpiCard label="Wmax" value={fmtInt(maximal.wmax)} unit="W" />
        <KpiCard label="RERmax" value={fmt1(maximal.rqmax)} />
        <KpiCard
          label="VT1"
          value={vt1.t_str}
          sub={[
            vt1.W != null ? `${Math.round(vt1.W)}W` : null,
            vt1.HR != null ? `${Math.round(vt1.HR)}bpm` : null,
          ].filter(Boolean).join(" · ")}
        />
        <KpiCard
          label="VT2"
          value={vt2.t_str}
          sub={[
            vt2.W != null ? `${Math.round(vt2.W)}W` : null,
            vt2.HR != null ? `${Math.round(vt2.HR)}bpm` : null,
          ].filter(Boolean).join(" · ")}
        />
      </div>

      {/* 4 charts in 2×2 grid */}
      {sd.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <VentEquivChart data={sd} vt1RefX={vt1RefX} vt2RefX={vt2RefX} />
          <Vo2kgChart data={sd} vt1={vt1} vt2={vt2} />
          <PetChart data={sd} vt1RefX={vt1RefX} vt2RefX={vt2RefX} />
          <VslopeChart scatter={vslope.scatter ?? []} />
        </div>
      )}

      {/* Training zones table */}
      <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
        <CardHeader><CardTitle className="text-base">Zonas de entrenamiento</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                  <th className="pb-2 pr-4 font-medium">Zona</th>
                  <th className="pb-2 pr-6 font-medium">Nombre</th>
                  <th className="pb-2 pr-4 font-medium">Vatios</th>
                  <th className="pb-2 font-medium">FC</th>
                </tr>
              </thead>
              <tbody>
                {zones.map((z) => (
                  <tr key={z.zone} className="border-b last:border-0">
                    <td className="py-2 pr-4 font-semibold text-primary">{z.zone}</td>
                    <td className="py-2 pr-6 text-muted-foreground">{z.name}</td>
                    <td className="py-2 pr-4 tabular-nums font-mono text-sm">{z.watts}</td>
                    <td className="py-2 tabular-nums font-mono text-sm">{z.bpm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function StressTestDetailPage() {
  const { testId } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const { data: test, isLoading } = useStressTestDetail(Number(testId));
  const deleteTest = useDeleteStressTest();
  const analyzeCpet = useAnalyzeCpet(Number(testId));
  const downloadReport = useDownloadCpetReport(Number(testId));

  const [activeTab, setActiveTab] = useState<"raw" | "cpet">("raw");
  const [visibleCols, setVisibleCols] = useState<Set<string> | null>(null);

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!test) return <p className="text-sm text-destructive">Test not found.</p>;

  const columns = test.columns;
  const active = visibleCols ?? new Set(columns);
  const chartData = flattenPoints(test.data_points);

  function toggleCol(col: string) {
    const next = new Set(active);
    next.has(col) ? next.delete(col) : next.add(col);
    setVisibleCols(next);
  }

  async function handleDelete() {
    if (!confirm(`Delete "${test!.name}"?`)) return;
    await deleteTest.mutateAsync(test!.id);
    navigate("/stress-tests");
  }

  const colLabel = (col: string) => test.column_meta[col]?.label ?? col;
  const colUnit = (col: string) => test.column_meta[col]?.unit ?? "";
  const activeCount = columns.filter((col) => active.has(col)).length;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Stress Lab"
        title={test.name}
        description={
          test.notes
            ? `${formatDate(test.date)} · ${TYPE_LABEL[test.test_type] ?? test.test_type} · ${test.point_count} registros. ${test.notes}`
            : `${formatDate(test.date)} · ${TYPE_LABEL[test.test_type] ?? test.test_type} · ${test.point_count} registros listos para revisar en crudo o en analisis CPET.`
        }
        chips={[
          `${test.point_count} data points`,
          TYPE_LABEL[test.test_type] ?? test.test_type,
          test.has_analysis ? "CPET disponible" : "Sin CPET",
          `${activeCount} series visibles`,
        ]}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate("/stress-tests")}>
              Volver
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-destructive/30 text-destructive hover:border-destructive/60 hover:text-destructive"
              onClick={handleDelete}
            >
              Delete
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Formato</p>
            <p className="mt-2 text-xl font-semibold">{TYPE_LABEL[test.test_type] ?? test.test_type}</p>
          </CardContent>
        </Card>
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Analisis</p>
            <p className="mt-2 text-xl font-semibold">{test.has_analysis ? "CPET listo" : "Pendiente"}</p>
          </CardContent>
        </Card>
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Series activas</p>
            <p className="mt-2 text-xl font-semibold">{activeCount}</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-[1.5rem] border border-border/70 bg-background/80 p-2 shadow-sm backdrop-blur">
        {(["raw", "cpet"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab
                ? "bg-accent text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            }`}
          >
            <Activity className="h-4 w-4" />
            {tab === "raw" ? (
              "Datos raw"
            ) : (
              <span className="flex items-center gap-1.5">
                Análisis CPET
                {test.has_analysis && (
                  <span className="w-2 h-2 rounded-full bg-green-500 inline-block" title="Análisis disponible" />
                )}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Raw data tab ──────────────────────────────────────────────────────── */}
      {activeTab === "raw" && (
        <>
          {/* Target values */}
          {test.expected_values.length > 0 && (
            <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
              <CardHeader><CardTitle className="text-base">Target Values</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {test.expected_values.map((ev) => (
                    <div key={ev.key} className="space-y-0.5 rounded-2xl border border-border/70 bg-background/70 p-3 shadow-sm">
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

          {/* Time-series chart */}
          <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
            <CardHeader>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-base">Time Series</CardTitle>
                <div className="flex flex-wrap gap-1">
                  {columns.map((col) => (
                    <button
                      key={col}
                      onClick={() => toggleCol(col)}
                      className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                        active.has(col)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {colLabel(col)}{colUnit(col) ? ` (${colUnit(col)})` : ""}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {chartData.length === 0 ? (
                <p className="text-sm text-muted-foreground">No data points.</p>
              ) : (
                <ResponsiveContainer width="100%" height={360}>
                  <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="elapsed_seconds"
                      tickFormatter={formatElapsed}
                      label={{ value: "Elapsed (mm:ss)", position: "insideBottomRight", offset: -4, fontSize: 11 }}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis tick={{ fontSize: 11 }} width={40} />
                    <Tooltip
                      labelFormatter={(v) => `Time: ${formatElapsed(Number(v))}`}
                      formatter={(value, name) => [
                        `${value}${colUnit(String(name)) ? ` ${colUnit(String(name))}` : ""}`,
                        colLabel(String(name)),
                      ]}
                    />
                    <Legend formatter={(name) => colLabel(String(name))} />
                    {columns.map((col, i) =>
                      active.has(col) ? (
                        <Line
                          key={col}
                          type="monotone"
                          dataKey={col}
                          stroke={COLORS[i % COLORS.length]}
                          dot={false}
                          strokeWidth={2}
                          isAnimationActive={false}
                        />
                      ) : null
                    )}
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Summary stats */}
          {columns.length > 0 && test.data_points.length > 0 && (
            <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
              <CardHeader><CardTitle className="text-base">Summary</CardTitle></CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                        <th className="pb-2 pr-6 font-medium">Metric</th>
                        <th className="pb-2 pr-4 font-medium">Min</th>
                        <th className="pb-2 pr-4 font-medium">Max</th>
                        <th className="pb-2 pr-4 font-medium">Avg</th>
                        <th className="pb-2 font-medium">Last</th>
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

          <RawDataTable test={test} />
        </>
      )}

      {/* ── CPET analysis tab ─────────────────────────────────────────────────── */}
      {activeTab === "cpet" && (
        <>
          {analyzeCpet.isError && (
            <div className="rounded-2xl border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive shadow-sm">
              Error en el análisis:{" "}
              {String((analyzeCpet.error as Error)?.message ?? "Error desconocido")}
            </div>
          )}

          {!test.analysis_results ? (
            <CpetRunForm
              onRun={(kg) => analyzeCpet.mutate(kg)}
              isPending={analyzeCpet.isPending}
            />
          ) : (
            <CpetAnalysisView
              analysis={test.analysis_results}
              onDownload={() => downloadReport.mutate()}
              isDownloading={downloadReport.isPending}
              onRerun={(kg) => analyzeCpet.mutate(kg)}
              isRerunning={analyzeCpet.isPending}
            />
          )}
        </>
      )}
    </div>
  );
}

// ── Raw data table ────────────────────────────────────────────────────────────

function RawDataTable({ test }: { test: NonNullable<ReturnType<typeof useStressTestDetail>["data"]> }) {
  const [open, setOpen] = useState(false);
  const columns = test.columns;

  return (
    <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
      <CardHeader>
        <button
          className="flex items-center justify-between w-full text-left"
          onClick={() => setOpen((v) => !v)}
        >
          <CardTitle className="text-base">Raw Data</CardTitle>
          <span className="text-xs text-muted-foreground">
            {open ? "▲ Hide" : "▼ Show"} {test.data_points.length} rows
          </span>
        </button>
      </CardHeader>
      {open && (
        <CardContent>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b text-left text-muted-foreground uppercase tracking-wide">
                  <th className="pb-2 pr-4 font-medium">Time</th>
                  {columns.map((col) => (
                    <th key={col} className="pb-2 pr-4 font-medium">
                      {test.column_meta[col]?.label ?? col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {test.data_points.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="py-1 pr-4 text-muted-foreground">{formatElapsed(p.elapsed_seconds)}</td>
                    {columns.map((col) => (
                      <td key={col} className="py-1 pr-4">{p.values[col] ?? "—"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
