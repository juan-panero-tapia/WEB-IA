import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useAllWeight, useDeleteWeight, useLogWeight, useMyWeight } from "@/modules/wellness/hooks/useWellness";

type MetricKey = "weight" | "fat" | "muscle" | "water" | "bone" | "bmi";

const METRICS: {
  key: MetricKey;
  label: string;
  color: string;
  unit: string;
  yAxis: "left" | "right";
}[] = [
  { key: "weight",  label: "Peso",    color: "#2563eb", unit: "kg", yAxis: "left"  },
  { key: "fat",     label: "Grasa",   color: "#ef4444", unit: "%",  yAxis: "right" },
  { key: "muscle",  label: "Músculo", color: "#16a34a", unit: "kg", yAxis: "left"  },
  { key: "water",   label: "Agua",    color: "#0ea5e9", unit: "%",  yAxis: "right" },
  { key: "bone",    label: "Hueso",   color: "#d97706", unit: "kg", yAxis: "left"  },
  { key: "bmi",     label: "BMI",     color: "#f97316", unit: "",   yAxis: "right" },
];

const PRESETS: { label: string; keys: MetricKey[] }[] = [
  { label: "Composición", keys: ["weight", "fat", "muscle"] },
  { label: "Hidratación",  keys: ["weight", "water"]         },
  { label: "Completo",     keys: ["weight", "fat", "muscle", "water", "bone", "bmi"] },
];

const PERIOD_OPTIONS = [
  { label: "7d", value: 7 },
  { label: "30d", value: 30 },
  { label: "90d", value: 90 },
  { label: "180d", value: 180 },
  { label: "360d", value: 360 },
  { label: "Todo", value: 9999 },
];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", {
    weekday: "short", day: "numeric", month: "short",
  });
}

function fmtShortDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function fmtUpdatedDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function fmt1(n: number | null | undefined): string {
  return n != null ? n.toFixed(1) : "—";
}

function isMondayDate(dateStr: string): boolean {
  return new Date(dateStr + "T00:00:00").getDay() === 1;
}

function MondayTick({ x, y, payload, data }: { x?: number; y?: number; payload?: { value: string; index: number }; data: { date: string; label: string }[] }) {
  if (!payload) return <g />;
  const entry = data[payload.index];
  const isMonday = entry ? isMondayDate(entry.date) : false;
  if (!isMonday) return <g />;
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0} y={0} dy={12}
        textAnchor="middle"
        fontSize={10}
        fill="#f97316"
        fontWeight={600}
      >
        {payload.value}
      </text>
    </g>
  );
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

export default function WeightWidget({ period: propPeriod, onPeriodChange }: Props = {}) {
  const [internalPeriod, setInternalPeriod] = useState(90);
  const period = propPeriod ?? internalPeriod;
  const setPeriod = onPeriodChange ?? setInternalPeriod;
  const standalone = propPeriod === undefined;

  // Full history for the chart / "Todo" and a paginated query for the table.
  const { data: weightData } = useAllWeight();
  const [tablePage, setTablePage] = useState(1);
  const [tablePerPage, setTablePerPage] = useState<number | "all">(30);
  const { data: pagedWeight } = useMyWeight(
    tablePage,
    tablePerPage === "all" ? 365 : tablePerPage,
  );
  useEffect(() => {
    setTablePage(1);
  }, [tablePerPage]);

  const logWeight = useLogWeight();
  const deleteWeight = useDeleteWeight();

  const [active, setActive] = useState<Set<MetricKey>>(new Set(["weight", "fat", "muscle"]));
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(today());
  const [kg, setKg] = useState("");
  const [notes, setNotes] = useState("");
  const [fat, setFat] = useState("");
  const [muscle, setMuscle] = useState("");
  const [water, setWater] = useState("");
  const [bone, setBone] = useState("");
  const [bmiVal, setBmiVal] = useState("");
  const [error, setError] = useState("");

  const allEntries = weightData?.data ?? [];

  const sorted = useMemo(
    () => [...allEntries].sort((a, b) => a.date.localeCompare(b.date)),
    [allEntries],
  );

  const sliced = period >= 9999 ? sorted : sorted.slice(-period);

  // Build chartData: all calendar days in range with linear interpolation for missing days
  const chartData = useMemo(() => {
    if (sliced.length === 0) return [];
    const dataMap = new Map(sliced.map((e) => [e.date, e]));

    // Generate every calendar day from first to last entry
    const startDate = new Date(sliced[0].date + "T00:00:00");
    const endDate   = new Date(sliced[sliced.length - 1].date + "T00:00:00");
    const allDates: string[] = [];
    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      allDates.push(cursor.toISOString().slice(0, 10));
      cursor.setDate(cursor.getDate() + 1);
    }

    type MK = "weight" | "fat" | "muscle" | "water" | "bone" | "bmi";
    const getters: Record<MK, (e: typeof sliced[0]) => number | null> = {
      weight: (e) => e.weight_kg           != null ? +Number(e.weight_kg).toFixed(2)           : null,
      fat:    (e) => e.body_fat_percentage != null ? +Number(e.body_fat_percentage).toFixed(1)  : null,
      muscle: (e) => e.muscle_mass_kg      != null ? +Number(e.muscle_mass_kg).toFixed(2)       : null,
      water:  (e) => e.water_percentage    != null ? +Number(e.water_percentage).toFixed(1)     : null,
      bone:   (e) => e.bone_mass_kg        != null ? +Number(e.bone_mass_kg).toFixed(2)         : null,
      bmi:    (e) => e.bmi                 != null ? +Number(e.bmi).toFixed(1)                  : null,
    };

    // First pass: populate real values, null where missing
    const raw: Array<{ date: string; isReal: boolean } & Record<MK, number | null>> =
      allDates.map((d) => {
        const e = dataMap.get(d);
        if (e) {
          return { date: d, isReal: true,
            weight: getters.weight(e), fat: getters.fat(e), muscle: getters.muscle(e),
            water: getters.water(e), bone: getters.bone(e), bmi: getters.bmi(e) };
        }
        return { date: d, isReal: false, weight: null, fat: null, muscle: null, water: null, bone: null, bmi: null };
      });

    // Second pass: linear interpolation for each metric independently
    const metrics: MK[] = ["weight", "fat", "muscle", "water", "bone", "bmi"];
    for (const mk of metrics) {
      for (let i = 0; i < raw.length; i++) {
        if (raw[i][mk] !== null) continue;
        // Find nearest real neighbours
        let pi = -1; let pv: number | null = null;
        for (let p = i - 1; p >= 0; p--) { if (raw[p][mk] !== null) { pi = p; pv = raw[p][mk]; break; } }
        let ni = -1; let nv: number | null = null;
        for (let n = i + 1; n < raw.length; n++) { if (raw[n][mk] !== null) { ni = n; nv = raw[n][mk]; break; } }
        if (pv !== null && nv !== null) {
          const t = (i - pi) / (ni - pi);
          raw[i][mk] = +(pv + t * (nv - pv)).toFixed(2);
        } else if (pv !== null) {
          raw[i][mk] = pv;
        } else if (nv !== null) {
          raw[i][mk] = nv;
        }
      }
    }

    return raw.map((r) => ({
      label:     fmtShortDate(r.date),
      date:      r.date,
      isReal:    r.isReal,
      mondayBg:  isMondayDate(r.date) ? 1 : null,
      weight: r.weight, fat: r.fat, muscle: r.muscle,
      water:  r.water,  bone: r.bone, bmi: r.bmi,
    }));
  }, [sliced]);

  // Latest values for KPI cards
  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  // Table: complete history, newest first, paginated by the backend.
  const tableEntries = tablePerPage === "all"
    ? [...allEntries].sort((a, b) => b.date.localeCompare(a.date))
    : (pagedWeight?.data ?? []);
  const tableTotal = tablePerPage === "all"
    ? allEntries.length
    : (pagedWeight?.meta.total ?? 0);
  const tableSize = tablePerPage === "all" ? Math.max(tableTotal, 1) : tablePerPage;
  const tablePages = Math.max(1, Math.ceil(tableTotal / tableSize));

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

  const tooltipFmt = (value: number, name: string) => {
    const m = METRICS.find((mm) => mm.key === name);
    return [`${value?.toFixed(1)}${m?.unit ? " " + m.unit : ""}`, m?.label ?? name];
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await logWeight.mutateAsync({
        date,
        weight_kg: parseFloat(kg),
        notes: notes || null,
        body_fat_percentage: fat     ? parseFloat(fat)     : null,
        muscle_mass_kg:      muscle  ? parseFloat(muscle)  : null,
        water_percentage:    water   ? parseFloat(water)   : null,
        bone_mass_kg:        bone    ? parseFloat(bone)    : null,
        bmi:                 bmiVal  ? parseFloat(bmiVal)  : null,
      });
      setKg(""); setNotes(""); setDate(today());
      setFat(""); setMuscle(""); setWater(""); setBone(""); setBmiVal("");
      setShowForm(false);
    } catch {
      setError("Error al guardar el peso");
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">Peso corporal</CardTitle>
            <span className="text-xs text-muted-foreground">
              Ult. actualizacion: {fmtUpdatedDate(latest?.date)}
            </span>
          </div>
          <div className="flex items-center gap-2">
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
            <Button variant="outline" size="sm" onClick={() => { setShowForm((v) => !v); setError(""); }}>
              {showForm ? "Cancelar" : "Registrar"}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Registration form */}
        {showForm && (
          <form onSubmit={handleSubmit} className="space-y-3 pb-3 border-b">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="w-date">Fecha</Label>
                <Input id="w-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w-kg">Peso (kg)</Label>
                <Input id="w-kg" type="number" step="0.1" min={1} max={999} value={kg} onChange={(e) => setKg(e.target.value)} placeholder="74.5" required />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="w-fat">Grasa (%)</Label>
                <Input id="w-fat" type="number" step="0.1" min={0} max={100} value={fat} onChange={(e) => setFat(e.target.value)} placeholder="15.4" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w-muscle">Músculo (kg)</Label>
                <Input id="w-muscle" type="number" step="0.1" min={0} max={999} value={muscle} onChange={(e) => setMuscle(e.target.value)} placeholder="42.1" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w-water">Agua (%)</Label>
                <Input id="w-water" type="number" step="0.1" min={0} max={100} value={water} onChange={(e) => setWater(e.target.value)} placeholder="54.3" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="w-bone">Hueso (kg)</Label>
                <Input id="w-bone" type="number" step="0.1" min={0} max={99} value={bone} onChange={(e) => setBone(e.target.value)} placeholder="3.1" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w-bmi">BMI</Label>
                <Input id="w-bmi" type="number" step="0.1" min={0} max={99} value={bmiVal} onChange={(e) => setBmiVal(e.target.value)} placeholder="23.1" />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="w-notes">Notas (opcional)</Label>
              <Input id="w-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Mañana, en ayunas…" />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="sm" disabled={logWeight.isPending}>
              {logWeight.isPending ? "Guardando…" : "Guardar"}
            </Button>
          </form>
        )}

        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">Sin registros de peso aún.</p>
        ) : (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {[
                { label: "Peso",    value: fmt1(latest?.weight_kg           != null ? Number(latest.weight_kg)           : null), unit: "kg", color: "text-blue-600"   },
                { label: "Grasa",   value: fmt1(latest?.body_fat_percentage  != null ? Number(latest.body_fat_percentage)  : null), unit: "%",  color: "text-red-500"    },
                { label: "Músculo", value: fmt1(latest?.muscle_mass_kg       != null ? Number(latest.muscle_mass_kg)       : null), unit: "kg", color: "text-emerald-600"},
                { label: "Agua",    value: fmt1(latest?.water_percentage     != null ? Number(latest.water_percentage)     : null), unit: "%",  color: "text-sky-500"    },
                { label: "Hueso",   value: fmt1(latest?.bone_mass_kg         != null ? Number(latest.bone_mass_kg)         : null), unit: "kg", color: "text-amber-600"  },
                { label: "BMI",     value: fmt1(latest?.bmi                  != null ? Number(latest.bmi)                  : null), unit: "",   color: "text-orange-500" },
              ].map((s) => (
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
                margin={{ top: 4, right: showRight ? 40 : 8, bottom: 0, left: showLeft ? -8 : 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={(props) => <MondayTick {...props} data={chartData} />} interval={0} />
                {/* Hidden bg axis for weekend bars */}
                <YAxis yAxisId="bg" hide domain={[0, 1]} />
                <YAxis yAxisId="left"  tick={{ fontSize: 10 }} width={showLeft ? 40 : 0} hide={!showLeft} domain={["auto", "auto"]} />
                {showRight && (
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={40} domain={["auto", "auto"]} />
                )}
                <Tooltip
                  contentStyle={{ fontSize: 12 }}
                  formatter={(value, name, props) => {
                    if (name === "mondayBg") return null;
                    const isReal = (props as any)?.payload?.isReal ?? true;
                    const [fmtVal, fmtName] = tooltipFmt(value as number, name as string);
                    return [isReal ? fmtVal : `${fmtVal} (est.)`, fmtName];
                  }}
                  labelFormatter={(l, payload) => {
                    const p = (payload as any)?.[0]?.payload;
                    return p && !p.isReal ? `${l} · estimado` : `${l}`;
                  }}
                />
                {/* Monday highlight background bars */}
                <Bar
                  yAxisId="bg"
                  dataKey="mondayBg"
                  fill="#f97316"
                  fillOpacity={0.15}
                  isAnimationActive={false}
                  legendType="none"
                />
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
                  />
                ))}
              </ComposedChart>
            </ResponsiveContainer>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[700px]">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                    <th className="pb-2 pr-2 font-medium">Fecha</th>
                    <th className="pb-2 pr-2 font-medium">Peso</th>
                    <th className="pb-2 pr-2 font-medium text-orange-600 dark:text-orange-400">Grasa</th>
                    <th className="pb-2 pr-2 font-medium text-emerald-600 dark:text-emerald-400">Músculo</th>
                    <th className="pb-2 pr-2 font-medium text-sky-500">Agua</th>
                     <th className="pb-2 pr-2 font-medium text-amber-600 dark:text-amber-400">Hueso</th>
                     <th className="pb-2 pr-2 font-medium text-orange-500">BMI</th>
                    <th className="pb-2 pr-2 font-medium">Nota</th>
                    <th className="pb-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {tableEntries.map((entry) => (
                    <tr key={entry.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="py-2 pr-2 text-muted-foreground whitespace-nowrap">{fmtDate(entry.date)}</td>
                      <td className="py-2 pr-2 font-medium whitespace-nowrap">{Number(entry.weight_kg).toFixed(1)} kg</td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        {entry.body_fat_percentage != null
                          ? <span className="text-orange-600 dark:text-orange-400 font-medium">{Number(entry.body_fat_percentage).toFixed(1)}%</span>
                          : <span className="text-muted-foreground/40">—</span>}
                      </td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        {entry.muscle_mass_kg != null
                          ? <span className="text-emerald-600 dark:text-emerald-400 font-medium">{Number(entry.muscle_mass_kg).toFixed(1)} kg</span>
                          : <span className="text-muted-foreground/40">—</span>}
                      </td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        {entry.water_percentage != null
                          ? <span className="text-sky-500 font-medium">{Number(entry.water_percentage).toFixed(1)}%</span>
                          : <span className="text-muted-foreground/40">—</span>}
                      </td>
                       <td className="py-2 pr-2 whitespace-nowrap">
                        {entry.bone_mass_kg != null
                          ? <span className="text-amber-600 dark:text-amber-400 font-medium">{Number(entry.bone_mass_kg).toFixed(1)} kg</span>
                          : <span className="text-muted-foreground/40">—</span>}
                      </td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        {entry.bmi != null
                          ? <span className="text-orange-500 font-medium">{Number(entry.bmi).toFixed(1)}</span>
                          : <span className="text-muted-foreground/40">—</span>}
                      </td>
                      <td className="py-2 pr-2 text-muted-foreground text-xs max-w-[120px] truncate" title={entry.notes ?? ""}>
                        {entry.notes ?? ""}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button
                          onClick={() => deleteWeight.mutate(entry.date)}
                          disabled={deleteWeight.isPending}
                          className="text-xs text-muted-foreground hover:text-destructive"
                        >×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Table pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>{tableTotal} registros</span>
                <label className="flex items-center gap-1">
                  <span>Mostrar</span>
                  <select
                    value={tablePerPage}
                    onChange={(e) => setTablePerPage(e.target.value === "all" ? "all" : Number(e.target.value))}
                    className="rounded border border-border bg-background px-1.5 py-0.5 text-xs"
                  >
                    <option value={30}>30</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value="all">Todo</option>
                  </select>
                </label>
              </div>
              {tablePerPage !== "all" && tablePages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    disabled={tablePage === 1}
                    onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                    className="disabled:opacity-40 hover:text-foreground"
                  >
                    ← Anterior
                  </button>
                  <select
                    value={tablePage}
                    onChange={(e) => setTablePage(Number(e.target.value))}
                    className="rounded border border-border bg-background px-1.5 py-0.5 text-xs"
                    title="Ir a la página"
                  >
                    {Array.from({ length: tablePages }, (_, i) => i + 1).map((p) => (
                      <option key={p} value={p}>Página {p}</option>
                    ))}
                  </select>
                  <span>de {tablePages}</span>
                  <button
                    disabled={tablePage >= tablePages}
                    onClick={() => setTablePage((p) => Math.min(tablePages, p + 1))}
                    className="disabled:opacity-40 hover:text-foreground"
                  >
                    Siguiente →
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
