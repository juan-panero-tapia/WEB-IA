import { useEffect, useMemo, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import { getAccess, planIntervals, type IntervalBlock, type IntervalResult } from "../api";

interface Row {
  reps: number;
  work_min: number;
  power_pct: number;
  recovery_min: number;
  recovery_pct: number;
}

const DEFAULT_ROWS: Row[] = [
  { reps: 4, work_min: 4, power_pct: 110, recovery_min: 2, recovery_pct: 50 },
];

function mmss(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function BalanceChart({ result }: { result: IntervalResult | null }) {
  const width = 780;
  const height = 260;
  const pad = { l: 44, r: 18, t: 16, b: 32 };
  if (!result || result.points.length === 0) {
    return <p className="text-sm text-muted-foreground">Configura las series y pulsa calcular.</p>;
  }
  const maxT = Math.max(...result.points.map((p) => p.time_s), 1);
  const maxW = Math.max(...result.points.map((p) => p.w_balance_kj), 1);
  const x = (t: number) => pad.l + ((width - pad.l - pad.r) * t) / maxT;
  const y = (w: number) => pad.t + (height - pad.t - pad.b) * (1 - w / maxW);
  const step = Math.max(1, Math.floor(result.points.length / 700));
  const pts = result.points.filter((_, i) => i % step === 0);
  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.time_s).toFixed(1)} ${y(p.w_balance_kj).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      <rect x={pad.l} y={pad.t} width={width - pad.l - pad.r} height={height - pad.t - pad.b} fill="hsl(var(--muted) / 0.3)" rx="8" />
      {[0, 0.5, 1].map((f) => (
        <line key={f} x1={pad.l} x2={width - pad.r} y1={y(maxW * f)} y2={y(maxW * f)} stroke="hsl(var(--border))" strokeWidth="1" />
      ))}
      <path d={path} fill="none" stroke="#c2410c" strokeWidth="2.4" />
      <text x={pad.l} y={height - 8} fontSize="10" fill="hsl(var(--muted-foreground))">0</text>
      <text x={width - pad.r} y={height - 8} textAnchor="end" fontSize="10" fill="hsl(var(--muted-foreground))">
        {mmss(maxT)}
      </text>
      <text x={pad.l - 6} y={pad.t + 10} textAnchor="end" fontSize="10" fill="hsl(var(--muted-foreground))">
        {maxW.toFixed(0)} kJ
      </text>
    </svg>
  );
}

export default function WorkoutLabPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [cp, setCp] = useState(250);
  const [wp, setWp] = useState(20000);
  const [tau, setTau] = useState(316);
  const [rows, setRows] = useState<Row[]>(DEFAULT_ROWS);
  const [result, setResult] = useState<IntervalResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAccess().then((r) => setAllowed(r.allowed)).catch(() => setAllowed(false));
  }, []);

  async function compute() {
    setBusy(true);
    setError(null);
    try {
      const blocks: IntervalBlock[] = rows.map((r) => ({
        reps: r.reps,
        work_s: r.work_min * 60,
        power_pct: r.power_pct,
        recovery_s: r.recovery_min * 60,
        recovery_pct: r.recovery_pct,
      }));
      setResult(await planIntervals(cp, wp, tau, blocks));
    } catch (err: unknown) {
      const detail =
        typeof err === "object" && err !== null && "response" in err
          ? // @ts-expect-error axios
            (err.response?.data?.detail as string | undefined)
          : undefined;
      setError(detail ?? "No se pudo calcular la sesión.");
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  const total = useMemo(() => (result ? mmss(result.total_time_s) : "—"), [result]);

  if (allowed === false) {
    return (
      <div className="space-y-6">
        {!embedded && (
          <SectionHero badge="Privado" title="Series W'" description="Sección restringida." chips={[]} />
        )}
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
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Programa bloques de trabajo y recuperación y comprueba si el W' aguanta la sesión completa.
          </p>
          <Button onClick={compute} disabled={busy}>{busy ? "Calculando…" : "Calcular sesión"}</Button>
        </div>
      ) : (
        <SectionHero
          badge="Privado"
          title="Series y estructura de entrenamiento"
          description="Programa bloques de trabajo y recuperación y comprueba, con el modelo de Skiba, si el W' aguanta la sesión o llega vacío al final."
          chips={["W' balance", "Skiba τ", "Series", "Ciclo-cross"]}
          actions={<Button onClick={compute} disabled={busy}>{busy ? "Calculando…" : "Calcular sesión"}</Button>}
        />
      )}

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Parámetros y bloques</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {[
                ["CP (W)", cp, setCp, 1],
                ["W' (J)", wp, setWp, 100],
                ["τ (s)", tau, setTau, 1],
              ].map(([label, value, setter, step]) => (
                <label key={String(label)} className="text-xs text-muted-foreground">
                  {String(label)}
                  <input
                    type="number"
                    step={Number(step)}
                    value={Number(value)}
                    onChange={(e) => (setter as (v: number) => void)(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                  />
                </label>
              ))}
            </div>

            {rows.map((row, i) => (
              <div key={i} className="rounded-xl border border-border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold">Bloque {i + 1}</p>
                  <button
                    onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                    className="text-xs text-muted-foreground hover:text-destructive"
                  >
                    Eliminar
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-2 text-[10px] text-muted-foreground">
                  {[
                    ["Reps", "reps"],
                    ["Trabajo (min)", "work_min"],
                    ["% CP", "power_pct"],
                    ["Recup. (min)", "recovery_min"],
                    ["% CP recup.", "recovery_pct"],
                  ].map(([label, key]) => (
                    <label key={key} className="flex flex-col gap-1">
                      {label}
                      <input
                        type="number"
                        step={key === "power_pct" || key === "recovery_pct" ? 5 : 0.5}
                        value={row[key as keyof Row]}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, idx) => (idx === i ? { ...r, [key]: Number(e.target.value) } : r)),
                          )
                        }
                        className="h-8 rounded-lg border border-border bg-background px-2 text-xs tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}

            <Button variant="outline" size="sm" onClick={() => setRows((p) => [...p, { reps: 3, work_min: 8, power_pct: 105, recovery_min: 3, recovery_pct: 50 }])}>
              Añadir bloque
            </Button>

            {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Balance de W' de la sesión</CardTitle>
          </CardHeader>
          <CardContent>
            <BalanceChart result={result} />
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Duración</p>
                <p className="text-lg font-bold">{total}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Trabajo</p>
                <p className="text-lg font-bold">{result ? `${result.total_work_kj.toFixed(0)} kJ` : "—"}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">W' mínimo</p>
                <p className={`text-lg font-bold ${result && result.min_balance_kj < 2 ? "text-orange-700" : ""}`}>
                  {result ? `${result.min_balance_kj.toFixed(1)} kJ` : "—"}
                </p>
              </div>
            </div>
            {result && !result.feasible && (
              <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                Sesión no completable: el W' se agota antes del final.
              </p>
            )}
            {result?.warnings.map((w, i) => (
              <p key={i} className="mt-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {w}
              </p>
            ))}
          </CardContent>
        </Card>
      </div>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Resumen por bloque</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">Bloque</th>
                    <th className="px-3 py-2 text-right">Reps</th>
                    <th className="px-3 py-2 text-right">Trabajo</th>
                    <th className="px-3 py-2 text-right">Potencia</th>
                    <th className="px-3 py-2 text-right">Recuperación</th>
                    <th className="px-3 py-2 text-right">Coste W'</th>
                    <th className="px-3 py-2 text-right">W' mínimo</th>
                  </tr>
                </thead>
                <tbody>
                  {result.blocks.map((b) => (
                    <tr key={b.index} className="border-t border-border/70">
                      <td className="px-3 py-2">{b.index}</td>
                      <td className="px-3 py-2 text-right">{b.reps}</td>
                      <td className="px-3 py-2 text-right">{mmss(b.work_s)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{Math.round(b.power_w)} W</td>
                      <td className="px-3 py-2 text-right">
                        {mmss(b.recovery_s)} @ {Math.round(b.recovery_w)} W
                      </td>
                      <td className="px-3 py-2 text-right">{b.cost_kj.toFixed(1)} kJ</td>
                      <td className="px-3 py-2 text-right">{b.min_balance_kj.toFixed(1)} kJ</td>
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
