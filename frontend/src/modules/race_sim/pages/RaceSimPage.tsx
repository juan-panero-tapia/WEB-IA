import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import {
  getAccess,
  planRace,
  uploadRoute,
  type PlanResult,
  type RouteData,
  type SimParams,
} from "../api";

const DEFAULT_PARAMS: SimParams = {
  cp_w: 250,
  w_prime_j: 20000,
  mass_kg: 72,
  cda: 0.32,
  crr: 0.005,
  laps: 1,
  aggressiveness: 0.55,
  auto_balance: true,
  mode: "tt",
  tau_s: 316,
  recovery_model: "skiba",
  bike_mass_kg: 8.5,
  drivetrain_eff: 0.97,
  temp_c: 20,
  pressure_hpa: 1013,
  altitude_m: 0,
  wind_speed_kmh: 0,
  wind_from_deg: 0,
  target_time_s: null,
};

function mmss(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function ProfileChart({ route, result }: { route: RouteData | null; result: PlanResult | null }) {
  const width = 760;
  const height = 300;
  const pad = { l: 44, r: 44, t: 18, b: 34 };
  const points = result?.points ?? route?.points ?? [];
  if (!points.length) {
    return <p className="text-sm text-muted-foreground">Sube un recorrido para ver el perfil.</p>;
  }
  const maxD = Math.max(...points.map((p) => p.distance_m), 1);
  const elevs = points.map((p) => p.elevation_m);
  const minE = Math.min(...elevs) - 10;
  const maxE = Math.max(...elevs) + 10;
  const maxW = result ? Math.max(...result.points.map((p) => p.w_balance_kj), 1) : 1;

  const x = (d: number) => pad.l + ((width - pad.l - pad.r) * d) / maxD;
  const y = (e: number) => pad.t + (height - pad.t - pad.b) * (1 - (e - minE) / Math.max(maxE - minE, 1));
  const yw = (w: number) => pad.t + (height - pad.t - pad.b) * (1 - w / maxW);

  const step = Math.max(1, Math.floor(points.length / 600));
  const sampled = points.filter((_, i) => i % step === 0);
  const elevPath = sampled.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.distance_m).toFixed(1)} ${y(p.elevation_m).toFixed(1)}`).join(" ");
  const areaPath = `${elevPath} L ${x(sampled[sampled.length - 1].distance_m).toFixed(1)} ${height - pad.b} L ${pad.l} ${height - pad.b} Z`;
  const wPath = result
    ? sampled
        .map((p, i) => {
          const match = result.points.find((rp) => rp.distance_m >= p.distance_m) ?? result.points[result.points.length - 1];
          return `${i === 0 ? "M" : "L"} ${x(p.distance_m).toFixed(1)} ${yw(match.w_balance_kj).toFixed(1)}`;
        })
        .join(" ")
    : "";

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      <rect x={pad.l} y={pad.t} width={width - pad.l - pad.r} height={height - pad.t - pad.b} fill="hsl(var(--muted) / 0.3)" rx="8" />
      <path d={areaPath} fill="#0f766e22" />
      <path d={elevPath} fill="none" stroke="#0f766e" strokeWidth="2" />
      {result && <path d={wPath} fill="none" stroke="#c2410c" strokeWidth="2" strokeDasharray="5 4" />}
      <text x={pad.l} y={height - 10} fontSize="10" fill="hsl(var(--muted-foreground))">0 km</text>
      <text x={width - pad.r} y={height - 10} textAnchor="end" fontSize="10" fill="hsl(var(--muted-foreground))">
        {(maxD / 1000).toFixed(1)} km
      </text>
      <text x={pad.l - 6} y={pad.t + 10} textAnchor="end" fontSize="10" fill="hsl(var(--muted-foreground))">
        {Math.round(maxE)} m
      </text>
    </svg>
  );
}

export default function RaceSimPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [params, setParams] = useState<SimParams>(DEFAULT_PARAMS);
  const [result, setResult] = useState<PlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getAccess()
      .then((r) => setAllowed(r.allowed))
      .catch(() => setAllowed(false));
  }, []);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const data = await uploadRoute(file);
      setRoute(data);
      setResult(null);
    } catch (err: unknown) {
      const detail =
        typeof err === "object" && err !== null && "response" in err
          ? // @ts-expect-error axios
            (err.response?.data?.detail as string | undefined)
          : undefined;
      setError(detail ?? "No se pudo leer el archivo. Prueba con GPX o TCX.");
    } finally {
      setBusy(false);
    }
  }

  async function simulate() {
    if (!route) return;
    setBusy(true);
    setError(null);
    try {
      const data = await planRace(route.points, params);
      setResult(data);
    } catch (err: unknown) {
      const detail =
        typeof err === "object" && err !== null && "response" in err
          ? // @ts-expect-error axios
            (err.response?.data?.detail as string | undefined)
          : undefined;
      setError(detail ?? "No se pudo simular el reparto.");
    } finally {
      setBusy(false);
    }
  }

  const totals = useMemo(() => {
    if (!route) return null;
    return {
      km: route.total_distance_m / 1000,
      ascent: route.total_ascent_m,
      descent: route.total_descent_m,
      loops: params.laps,
    };
  }, [route, params.laps]);

  if (allowed === false) {
    return (
      <div className="space-y-6">
        {!embedded && (
          <SectionHero badge="Privado" title="Simulador de carrera" description="Sección restringida." chips={[]} />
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
            Sube el recorrido, define CP y W' y reparte la batería para llegar a meta con el depósito a cero.
          </p>
          <Button onClick={simulate} disabled={!route || busy}>{busy ? "Calculando…" : "Simular"}</Button>
        </div>
      ) : (
        <SectionHero
          badge="Privado"
          title="Simulador de crono y ciclo-cross"
          description="Sube el recorrido, define CP y W' y reparte la batería: dónde apretar, dónde guardar y cómo llegar a meta con el depósito a cero."
          chips={["GPX / TCX", "W' balance", "Crono", "Ciclo-cross"]}
          actions={<Button onClick={simulate} disabled={!route || busy}>{busy ? "Calculando…" : "Simular"}</Button>}
        />
      )}

      <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recorrido y parámetros</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept=".gpx,.tcx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
              Subir GPX o TCX
            </Button>
            {route && totals && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
                <p className="font-semibold">{route.name ?? "Recorrido"}</p>
                <p className="text-muted-foreground">
                  {totals.km.toFixed(1)} km · +{Math.round(totals.ascent)} m · −{Math.round(totals.descent)} m
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {[
                ["cp_w", "CP (W)"],
                ["w_prime_j", "W' (J)"],
                ["mass_kg", "Peso (kg)"],
                ["cda", "CdA"],
                ["crr", "Crr"],
                ["laps", "Vueltas"],
                ["tau_s", "τ (s)"],
                ["bike_mass_kg", "Bici (kg)"],
                ["temp_c", "Temp (ºC)"],
                ["pressure_hpa", "Presión (hPa)"],
                ["wind_speed_kmh", "Viento (km/h)"],
                ["wind_from_deg", "Dir. viento (º)"],
              ].map(([key, label]) => (
                <label key={key} className="text-xs text-muted-foreground">
                  {label}
                  <input
                    type="number"
                    step={key === "cda" || key === "crr" ? 0.001 : 1}
                    value={params[key as keyof SimParams] as number}
                    onChange={(e) => setParams((p) => ({ ...p, [key]: Number(e.target.value) }))}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                  />
                </label>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={params.recovery_model}
                onChange={(e) => setParams((p) => ({ ...p, recovery_model: e.target.value as "skiba" | "linear" }))}
                className="rounded-lg border border-border bg-background px-2 py-1 text-xs"
                title="Modelo de recuperación de W'"
              >
                <option value="skiba">Recuperación Skiba (τ)</option>
                <option value="linear">Recuperación lineal</option>
              </select>
              {(["tt", "cx"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setParams((p) => ({ ...p, mode: m }))}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    params.mode === m ? "border-teal-700 bg-teal-700 text-white" : "border-border text-muted-foreground"
                  }`}
                >
                  {m === "tt" ? "Crono" : "Ciclo-cross"}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={params.auto_balance}
                  onChange={(e) => setParams((p) => ({ ...p, auto_balance: e.target.checked }))}
                />
                Ajustar para acabar a cero
              </label>
            </div>

            {!params.auto_balance && (
              <div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Agresividad</span>
                  <span className="font-semibold">{Math.round(params.aggressiveness * 100)} %</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={params.aggressiveness}
                  onChange={(e) => setParams((p) => ({ ...p, aggressiveness: Number(e.target.value) }))}
                  className="w-full accent-teal-600"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={params.target_time_s != null}
                onChange={(e) => setParams((p) => ({ ...p, target_time_s: e.target.checked ? 3600 : null }))}
              />
              Tiempo objetivo (cálculo inverso)
              {params.target_time_s != null && (
                <input
                  type="number"
                  min={60}
                  step={10}
                  value={params.target_time_s}
                  onChange={(e) => setParams((p) => ({ ...p, target_time_s: Number(e.target.value) }))}
                  className="ml-2 h-8 w-28 rounded-lg border border-border bg-background px-2 text-xs tabular-nums"
                />
              )}
            </label>

            {result?.required_avg_power_w != null && (
              <div className="rounded-xl border border-teal-300/60 bg-teal-50 px-3 py-2 text-sm text-teal-900">
                Para ese tiempo necesitas <strong>{Math.round(result.required_avg_power_w)} W</strong> de media.
              </div>
            )}

            {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Perfil y balance de W'</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfileChart route={route} result={result} />
            <p className="mt-2 text-xs text-muted-foreground">
              Verde: perfil del recorrido. Naranja discontinuo: depósito de W' restante a lo largo de la ruta.
            </p>
          </CardContent>
        </Card>
      </div>

      {result && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Resultado</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Tiempo</p>
                  <p className="text-xl font-bold">{mmss(result.total_time_s)}</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Potencia media</p>
                  <p className="text-xl font-bold">{Math.round(result.avg_power_w)} W</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">NP</p>
                  <p className="text-xl font-bold">{Math.round(result.normalized_power_w)} W</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">W' final</p>
                  <p className={`text-xl font-bold ${result.w_end_kj <= 0.5 ? "text-teal-700" : "text-orange-700"}`}>
                    {result.w_end_kj.toFixed(1)} kJ
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Agresividad aplicada: {Math.round(result.aggressiveness * 100)} % · {result.laps} vuelta(s)
              </p>
              {result.warnings.map((w, i) => (
                <p key={i} className="mt-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {w}
                </p>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Subidas y potencia objetivo</CardTitle>
            </CardHeader>
            <CardContent>
              {result.climbs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin subidas relevantes en el recorrido.</p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">Km</th>
                        <th className="px-3 py-2 text-right">Longitud</th>
                        <th className="px-3 py-2 text-right">Pendiente</th>
                        <th className="px-3 py-2 text-right">Potencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.climbs.map((c, i) => (
                        <tr key={i} className="border-t border-border/70">
                          <td className="px-3 py-2">{(c.start_m / 1000).toFixed(1)}</td>
                          <td className="px-3 py-2 text-right">{Math.round(c.length_m)} m</td>
                          <td className="px-3 py-2 text-right">{c.avg_gradient_pct.toFixed(1)} %</td>
                          <td className="px-3 py-2 text-right font-semibold">{Math.round(c.avg_power_w)} W</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
