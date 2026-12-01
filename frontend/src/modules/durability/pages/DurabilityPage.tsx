import { useEffect, useMemo, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import {
  analyzeDurability,
  getDurabilityAccess,
  getDurabilityActivities,
  type DurabilityActivity,
  type DurabilityResult,
} from "../api";

function mmss(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function EFChart({ result }: { result: DurabilityResult | null }) {
  const width = 760;
  const height = 260;
  const pad = { l: 44, r: 18, t: 18, b: 32 };
  if (!result || result.blocks.length === 0) {
    return <p className="text-sm text-muted-foreground">Elige una actividad y analiza para ver la evolución del EF.</p>;
  }
  const efs = result.blocks.map((b) => b.ef);
  const min = Math.min(...efs) * 0.98;
  const max = Math.max(...efs) * 1.02;
  const x = (i: number) => pad.l + ((width - pad.l - pad.r) * i) / Math.max(1, result.blocks.length - 1);
  const y = (v: number) => pad.t + (height - pad.t - pad.b) * (1 - (v - min) / Math.max(0.001, max - min));
  const path = result.blocks.map((b, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(b.ef).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      <rect x={pad.l} y={pad.t} width={width - pad.l - pad.r} height={height - pad.t - pad.b} fill="hsl(var(--muted) / 0.3)" rx="8" />
      {[0, 0.5, 1].map((f) => (
        <line key={f} x1={pad.l} x2={width - pad.r} y1={y(min + (max - min) * f)} y2={y(min + (max - min) * f)} stroke="hsl(var(--border))" />
      ))}
      <path d={path} fill="none" stroke="#0f766e" strokeWidth="2.6" />
      {result.blocks.map((b, i) => (
        <circle key={i} cx={x(i)} cy={y(b.ef)} r="3.5" fill="#0f766e" stroke="#fff" strokeWidth="1.5" />
      ))}
      {result.blocks.map((b, i) => (
        <text key={`t${i}`} x={x(i)} y={height - 8} textAnchor="middle" fontSize="9" fill="hsl(var(--muted-foreground))">
          {mmss(b.end_s)}
        </text>
      ))}
      {result.comparison && (
        <>
          <line x1={pad.l + (width - pad.l - pad.r) * (result.comparison.a_end_s / Math.max(1, result.duration_s))} x2={pad.l + (width - pad.l - pad.r) * (result.comparison.a_end_s / Math.max(1, result.duration_s))} y1={pad.t} y2={height - pad.b} stroke="#c2410c" strokeWidth="1.6" strokeDasharray="4 4" />
          <text x={pad.l + (width - pad.l - pad.r) * (result.comparison.a_end_s / Math.max(1, result.duration_s))} y={pad.t + 10} textAnchor="middle" fontSize="9" fill="#c2410c">A/B</text>
          <rect x={pad.l + (width - pad.l - pad.r) * (result.comparison.b_start_s / Math.max(1, result.duration_s))} y={pad.t} width={Math.max(2, (width - pad.l - pad.r) * ((result.comparison.b_end_s - result.comparison.b_start_s) / Math.max(1, result.duration_s)))} height={height - pad.t - pad.b} fill="#0f766e11" />
        </>
      )}
      <text x={pad.l - 6} y={pad.t + 8} textAnchor="end" fontSize="10" fill="hsl(var(--muted-foreground))">
        {max.toFixed(2)}
      </text>
      <text x={pad.l - 6} y={height - pad.b} textAnchor="end" fontSize="10" fill="hsl(var(--muted-foreground))">
        {min.toFixed(2)}
      </text>
    </svg>
  );
}

export default function DurabilityPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [activities, setActivities] = useState<DurabilityActivity[]>([]);
  const [activityId, setActivityId] = useState<number | null>(null);
  const [blockMin, setBlockMin] = useState(10);
  const [warmupMin, setWarmupMin] = useState(5);
  const [cooldownMin, setCooldownMin] = useState(3);
  const [mode, setMode] = useState<"halves" | "split" | "windows">("halves");
  const [splitMin, setSplitMin] = useState(30);
  const [aStart, setAStart] = useState(15);
  const [aEnd, setAEnd] = useState(30);
  const [bStart, setBStart] = useState(45);
  const [bEnd, setBEnd] = useState(60);
  const [result, setResult] = useState<DurabilityResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDurabilityAccess()
      .then((r) => {
        setAllowed(r.allowed);
        if (r.allowed) {
          getDurabilityActivities().then((list) => {
            setActivities(list);
            if (list.length > 0) {
              setActivityId(list[0].id);
              setSplitMin(Math.round(list[0].duration_min / 2));
              setAEnd(Math.round(list[0].duration_min * 0.4));
              setBStart(Math.round(list[0].duration_min * 0.7));
              setBEnd(Math.round(list[0].duration_min * 0.95));
            }
          });
        }
      })
      .catch(() => setAllowed(false));
  }, []);

  async function run() {
    if (!activityId) return;
    setBusy(true);
    setError(null);
    try {
      const options =
        mode === "split"
          ? { split_s: splitMin * 60 }
          : mode === "windows"
            ? { window_a: { start_s: aStart * 60, end_s: aEnd * 60 }, window_b: { start_s: bStart * 60, end_s: bEnd * 60 } }
            : undefined;
      setResult(await analyzeDurability(activityId, Math.round(blockMin * 60), Math.round(warmupMin * 60), Math.round(cooldownMin * 60), options));
    } catch (err: unknown) {
      const detail =
        typeof err === "object" && err !== null && "response" in err
          ? // @ts-expect-error axios
            (err.response?.data?.detail as string | undefined)
          : undefined;
      setError(detail ?? "No se pudo analizar la actividad.");
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  const selected = useMemo(() => activities.find((a) => a.id === activityId) ?? null, [activities, activityId]);

  if (allowed === false) {
    return (
      <div className="space-y-6">
        <SectionHero badge="Privado" title="Durabilidad" description="Sección restringida." chips={[]} />
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Esta herramienta es privada. Solo Juan y Pepe tienen acceso.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Privado"
        title="Durabilidad · Pw:HR por bloques"
        description="Analiza cómo evoluciona tu eficiencia (potencia normalizada / FC) a lo largo de una actividad. Si el EF cae más del 5 %, la parte final se paga."
        chips={["EF", "Desacoplamiento", "Bloques", "Durabilidad"]}
        actions={<Button onClick={run} disabled={!activityId || busy}>{busy ? "Analizando…" : "Analizar"}</Button>}
      />

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Actividad y parámetros</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block text-xs text-muted-foreground">
              Actividad
              <select
                value={activityId ?? ""}
                onChange={(e) => setActivityId(Number(e.target.value))}
                className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                {activities.length === 0 && <option value="">Sin actividades con potencia</option>}
                {activities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.date} · {a.name ?? a.activity_type ?? "Actividad"} · {a.duration_min} min
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-3 gap-3">
              {[
                ["Bloque (min)", blockMin, setBlockMin, 1],
                ["Calentamiento (min)", warmupMin, setWarmupMin, 1],
                ["Enfriamiento (min)", cooldownMin, setCooldownMin, 1],
              ].map(([label, value, setter, step]) => (
                <label key={String(label)} className="text-xs text-muted-foreground">
                  {String(label)}
                  <input
                    type="number"
                    min={0}
                    step={Number(step)}
                    value={Number(value)}
                    onChange={(e) => (setter as (v: number) => void)(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                  />
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold">Comparación</p>
              <div className="flex flex-wrap gap-1">
                {([
                  ["halves", "Mitades"],
                  ["split", "Corte central"],
                  ["windows", "Dos ventanas"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => setMode(value)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                      mode === value ? "border-teal-700 bg-teal-700 text-white" : "border-border text-muted-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {mode === "split" && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Corte en el minuto
                  <input
                    type="number"
                    min={1}
                    value={splitMin}
                    onChange={(e) => setSplitMin(Number(e.target.value))}
                    className="h-8 w-24 rounded-lg border border-border bg-background px-2 text-xs tabular-nums"
                  />
                </label>
              )}
              {mode === "windows" && (
                <div className="grid grid-cols-4 gap-2">
                  {[
                    ["A inicio", aStart, setAStart],
                    ["A fin", aEnd, setAEnd],
                    ["B inicio", bStart, setBStart],
                    ["B fin", bEnd, setBEnd],
                  ].map(([label, value, setter]) => (
                    <label key={String(label)} className="text-[10px] text-muted-foreground">
                      {String(label)} (min)
                      <input
                        type="number"
                        min={0}
                        value={Number(value)}
                        onChange={(e) => (setter as (v: number) => void)(Number(e.target.value))}
                        className="mt-1 h-8 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            {selected && (
              <p className="text-xs text-muted-foreground">
                {selected.date} · {selected.name ?? selected.activity_type} · {selected.duration_min} min
              </p>
            )}

            {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}

            {result && (
              <div className="space-y-2">
                <div className={`rounded-xl border px-3 py-2 text-sm ${result.overall_decoupling_pct <= 5 ? "border-teal-300/60 bg-teal-50 text-teal-900" : "border-amber-300/60 bg-amber-50 text-amber-900"}`}>
                  {result.verdict}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">EF ventana A</p>
                    <p className="text-xl font-bold">{result.comparison ? result.comparison.a_ef.toFixed(2) : result.overall_ef.toFixed(2)}</p>
                    {result.comparison && <p className="text-[10px] text-muted-foreground">{mmss(result.comparison.a_start_s)}–{mmss(result.comparison.a_end_s)} · {Math.round(result.comparison.a_hr_bpm)} ppm</p>}
                  </div>
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">EF ventana B</p>
                    <p className="text-xl font-bold">{result.comparison ? result.comparison.b_ef.toFixed(2) : "—"}</p>
                    {result.comparison && <p className="text-[10px] text-muted-foreground">{mmss(result.comparison.b_start_s)}–{mmss(result.comparison.b_end_s)} · {Math.round(result.comparison.b_hr_bpm)} ppm</p>}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Desacoplamiento A → B</p>
                  <p className="text-2xl font-bold">{result.overall_decoupling_pct.toFixed(1)} %</p>
                </div>
                {result.warnings.map((w, i) => (
                  <p key={i} className="rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {w}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Evolución del EF</CardTitle>
          </CardHeader>
          <CardContent>
            <EFChart result={result} />
            <p className="mt-2 text-xs text-muted-foreground">
              EF = NP del bloque / FC media. Cada punto es un bloque; el eje inferior marca el final de cada bloque.
            </p>
          </CardContent>
        </Card>
      </div>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Bloques</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">Tramo</th>
                    <th className="px-3 py-2 text-right">Potencia</th>
                    <th className="px-3 py-2 text-right">NP</th>
                    <th className="px-3 py-2 text-right">FC</th>
                    <th className="px-3 py-2 text-right">EF</th>
                    <th className="px-3 py-2 text-right">Desacople</th>
                  </tr>
                </thead>
                <tbody>
                  {result.blocks.map((b, i) => (
                    <tr key={i} className="border-t border-border/70">
                      <td className="px-3 py-2">{mmss(b.start_s)} – {mmss(b.end_s)}</td>
                      <td className="px-3 py-2 text-right">{Math.round(b.power_w)} W</td>
                      <td className="px-3 py-2 text-right">{Math.round(b.np_w)} W</td>
                      <td className="px-3 py-2 text-right">{Math.round(b.hr_bpm)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{b.ef.toFixed(2)}</td>
                      <td className={`px-3 py-2 text-right ${b.decoupling_pct > 5 ? "text-orange-700 font-semibold" : ""}`}>
                        {b.decoupling_pct.toFixed(1)} %
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
