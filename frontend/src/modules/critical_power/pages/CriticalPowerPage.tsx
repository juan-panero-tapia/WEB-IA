import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import { DEFAULT_TIME_RANGE_DAYS, TIME_RANGE_OPTIONS } from "@/shared/timeRanges";
import { useActiveAthleteId } from "@/shared/activeAthlete";
import { getProtocolGuide, type FitResult, type ProtocolGuide, type Trial } from "../api";
import { useScopedPowerMeters } from "@/modules/form/hooks/useForm";
import { buildCsPoints, buildTrialsFromCurve, fitCs, fitTrials, usePowerCurveForCp, useSpeedCurveForCs, type CpTrial } from "../criticalPower";
import CriticalPowerChart from "../CriticalPowerChart";
import RaceSimPage from "@/modules/race_sim/pages/RaceSimPage";
import WorkoutLabPage from "@/modules/race_sim/pages/WorkoutLabPage";
import { getAccess } from "@/modules/race_sim/api";

const PRESETS: { label: string; trials: Trial[] }[] = [
  { label: "3 + 12", trials: [{ duration_min: 3, power_w: 330 }, { duration_min: 12, power_w: 255 }] },
  { label: "2 + 12", trials: [{ duration_min: 2, power_w: 360 }, { duration_min: 12, power_w: 255 }] },
  { label: "5 + 20", trials: [{ duration_min: 5, power_w: 305 }, { duration_min: 20, power_w: 245 }] },
  { label: "3 + 7 + 12", trials: [{ duration_min: 3, power_w: 335 }, { duration_min: 7, power_w: 278 }, { duration_min: 12, power_w: 253 }] },
];

function fmt(value: number, digits = 0) {
  return value.toLocaleString("es-ES", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function mmss(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtShortDate(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(`${iso}T00:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function BalanceWidget({ cp, wPrime }: { cp: number; wPrime: number }) {
  const [power, setPower] = useState(300);
  const above = power > cp;
  const seconds = above ? wPrime / (power - cp) : null;
  const fraction = seconds ? Math.max(0.04, Math.min(1, 1 - seconds / 600)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">Potencia objetivo</span>
        <span className="text-sm font-semibold tabular-nums">{power} W</span>
      </div>
      <input
        type="range"
        min={Math.round(cp)}
        max={Math.round(cp + 350)}
        step={5}
        value={power}
        onChange={(e) => setPower(Number(e.target.value))}
        className="w-full accent-teal-600"
      />
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Tiempo hasta el fallo</p>
          <p className="text-2xl font-bold tabular-nums">{above ? mmss(seconds ?? 0) : "Ilimitado"}</p>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <p>CP {Math.round(cp)} W</p>
          <p>W' {fmt(wPrime / 1000, 1)} kJ</p>
        </div>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-gradient-to-r from-teal-500 to-teal-700 transition-all" style={{ width: `${fraction * 100}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        Por encima de la CP, el depósito de W' se vacía de forma predecible: t = W' / (P − CP).
      </p>
    </div>
  );
}

export default function CriticalPowerPage() {
  const [range, setRange] = useState(DEFAULT_TIME_RANGE_DAYS);
  const [model, setModel] = useState<"2p" | "3p">("2p");
  const [trials, setTrials] = useState<CpTrial[]>([]);
  const [result, setResult] = useState<FitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [guide, setGuide] = useState<ProtocolGuide | null>(null);
  const [manual, setManual] = useState(false);
  const [discipline, setDiscipline] = useState<"road" | "mtb" | "gravel" | "indoor" | "all">("all");
  const [meter, setMeter] = useState<string>("");
  const [csSport, setCsSport] = useState<"running" | "swimming">("running");
  const [searchParams, setSearchParams] = useSearchParams();
  const [privateAllowed, setPrivateAllowed] = useState<boolean | null>(null);

  const tabParam = searchParams.get("tab");
  const requestedTab: "modelo" | "simulador" | "series" =
    tabParam === "simulador" || tabParam === "series" ? tabParam : "modelo";
  const tab = privateAllowed ? requestedTab : "modelo";

  function setTab(next: "modelo" | "simulador" | "series") {
    const params = new URLSearchParams(searchParams);
    if (next === "modelo") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true });
  }

  useEffect(() => {
    getAccess().then((r) => setPrivateAllowed(r.allowed)).catch(() => setPrivateAllowed(false));
  }, []);

  const activeAthleteId = useActiveAthleteId();
  const { data: curve, isLoading: loadingCurve } = usePowerCurveForCp(range, activeAthleteId, {
    discipline,
    powerMeter: meter || undefined,
  });
  const { data: meters } = useScopedPowerMeters(activeAthleteId);
  const { data: speedCurve } = useSpeedCurveForCs(range, activeAthleteId, csSport);
  const csResult = useMemo(
    () => fitCs(buildCsPoints(speedCurve ?? [], csSport), csSport),
    [speedCurve, csSport],
  );
  const autoTrials = useMemo(() => buildTrialsFromCurve(curve ?? []), [curve]);
  const runSeq = useRef(0);

  useEffect(() => {
    getProtocolGuide().then(setGuide).catch(() => undefined);
  }, []);

  // Al cambiar el rango (o llegar datos nuevos) se recargan los mejores esfuerzos y se ajusta.
  useEffect(() => {
    // Invalida cualquier ajuste en vuelo y limpia el resultado anterior para que
    // el usuario vea que se está recalculando con la nueva ventana.
    runSeq.current += 1;
    setResult(null);
    setError(null);
    setManual(false);
    if (autoTrials.length === 0) {
      setTrials([]);
      setLoading(false);
      return;
    }
    setTrials(autoTrials);
    void run(autoTrials, model);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTrials]);

  // Al cambiar de modelo se reajusta con los ensayos en pantalla.
  useEffect(() => {
    if (trials.length > 0) void run(trials, model);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  const minTrials = model === "2p" ? 2 : 3;

  async function run(list: Trial[] = trials, fitModel: "2p" | "3p" = model) {
    if (list.length < (fitModel === "2p" ? 2 : 3)) {
      setError(`Necesitas al menos ${fitModel === "2p" ? 2 : 3} ensayos para el modelo de ${fitModel === "2p" ? "2" : "3"} parámetros.`);
      setResult(null);
      setLoading(false);
      return;
    }
    const seq = ++runSeq.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fitTrials(list as CpTrial[], fitModel);
      if (seq !== runSeq.current) return; // respuesta obsoleta
      setResult(data);
    } catch (err: unknown) {
      if (seq !== runSeq.current) return;
      const detail =
        typeof err === "object" && err !== null && "response" in err
          ? // @ts-expect-error axios shape
            (err.response?.data?.detail as string | undefined)
          : undefined;
      setError(detail ?? "No se pudo ajustar el modelo con esos ensayos.");
      setResult(null);
    } finally {
      if (seq === runSeq.current) setLoading(false);
    }
  }

  function updateTrial(index: number, patch: Partial<Trial>) {
    setManual(true);
    setTrials((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  }

  function applyTrials(list: Trial[]) {
    setManual(true);
    setTrials(list.map((t) => ({ ...t, date: null, durationSeconds: t.duration_min * 60 })));
    setResult(null);
    setError(null);
  }

  const cp = result?.cp_w ?? 230;
  const wPrime = result?.w_prime_j ?? 18000;
  const rangeLabel = TIME_RANGE_OPTIONS.find((o) => o.days === range)?.label ?? `${range}d`;
  const busy = loading || loadingCurve;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="CP Lab"
        title="Critical Power"
        description="Estima CP y W' con tus mejores esfuerzos reales, simula recorridos y comprueba si tus series aguantan la batería anaeróbica."
        chips={["Monod & Scherrer", "Morton", "W' balance", "Simulador", "Series W'"]}
        actions={
          tab === "modelo" ? (
            <Button onClick={() => run()} disabled={loading}>{loading ? "Calculando…" : "Recalcular"}</Button>
          ) : undefined
        }
      />

      <div
        role="tablist"
        aria-label="Secciones de Critical Power"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/30 p-1"
      >
        {[
          { key: "modelo" as const, label: "Modelo CP y W'" },
          ...(privateAllowed
            ? [
                { key: "simulador" as const, label: "Simulador privado" },
                { key: "series" as const, label: "Series W'" },
              ]
            : []),
        ].map((item) => {
          const isActive = tab === item.key;
          return (
            <button
              key={item.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => setTab(item.key)}
              className={`rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 ${
                isActive ? "ring-2 ring-primary-foreground/50" : ""
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "simulador" && privateAllowed && <RaceSimPage embedded />}
      {tab === "series" && privateAllowed && <WorkoutLabPage embedded />}

      {tab === "modelo" && (
        <>
      {/* Filtro de fechas compartido con el resto de widgets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <span className="mr-1 text-xs text-muted-foreground">Ventana:</span>
          {TIME_RANGE_OPTIONS.map((o) => (
            <button
              key={o.days}
              onClick={() => {
                setRange(o.days);
                setResult(null);
                setError(null);
              }}
              className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                range === o.days ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="text-xs text-muted-foreground">
          {loadingCurve
            ? "Leyendo tus actividades…"
            : autoTrials.length > 0
              ? `Mejores esfuerzos de los últimos ${range} días · ${autoTrials.length} ensayos`
              : `Sin datos de potencia en los últimos ${range} días`}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Bici:</span>
        {([
          ["all", "Todas"],
          ["road", "Carretera"],
          ["mtb", "BTT"],
          ["gravel", "Gravel"],
          ["indoor", "Rodillo"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setDiscipline(value)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              discipline === value
                ? "border-teal-700 bg-teal-700 text-white"
                : "border-border bg-background text-muted-foreground hover:border-teal-600"
            }`}
          >
            {label}
          </button>
        ))}
        <select
          value={meter}
          onChange={(e) => setMeter(e.target.value)}
          className="rounded-lg border border-border bg-background px-2 py-1 text-xs"
          title="Filtrar por potenciómetro"
        >
          <option value="">Todos los potenciómetros</option>
          {(meters ?? []).map((m) => (
            <option key={m.power_meter} value={m.power_meter}>
              {m.power_meter} ({m.activities})
            </option>
          ))}
        </select>
        <span className="text-[10px] text-muted-foreground">
          La curva de bici solo usa potencia de potenciómetro; nunca la estimada del reloj en carrera.
        </span>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ensayos de carga constante</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(["2p", "3p"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setModel(m)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    model === m ? "border-teal-700 bg-teal-700 text-white" : "border-border bg-background text-muted-foreground hover:border-teal-600"
                  }`}
                >
                  {m === "2p" ? "2 parámetros" : "3 parámetros"}
                </button>
              ))}
              <span className="text-xs text-muted-foreground">
                {model === "2p" ? "Recomendado 3-5 ensayos de 2 a 15 min" : "Necesita ≥3 ensayos, ideal 4 con uno ≤1 min"}
              </span>
            </div>

            {manual && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                <span>Ensayos editados a mano.</span>
                {autoTrials.length > 0 && (
                  <button
                    onClick={() => {
                      setTrials(autoTrials);
                      setManual(false);
                      void run(autoTrials, model);
                    }}
                    className="font-semibold underline underline-offset-2"
                  >
                    Volver a mis datos ({rangeLabel})
                  </button>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                <span>Duración (min)</span>
                <span>Potencia (W)</span>
                <span />
              </div>
              {trials.length === 0 && (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                  {loadingCurve ? "Cargando ensayos desde tus actividades…" : "Sin ensayos. Añade uno o elige un ejemplo."}
                </p>
              )}
              {trials.map((t, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={t.duration_min}
                    onChange={(e) => updateTrial(i, { duration_min: Number(e.target.value) })}
                    className="h-9 rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    min={50}
                    step={1}
                    value={t.power_w}
                    onChange={(e) => updateTrial(i, { power_w: Number(e.target.value) })}
                    className="h-9 rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                  />
                  <button
                    onClick={() => {
                      setManual(true);
                      setTrials((prev) => prev.filter((_, idx) => idx !== i));
                    }}
                    className="h-9 w-9 rounded-xl border border-border text-muted-foreground hover:text-destructive"
                    title="Eliminar ensayo"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {autoTrials.length > 0 && !manual && (
              <div className="flex flex-wrap gap-1.5">
                {autoTrials.map((t) => (
                  <span
                    key={`${t.durationSeconds}-${t.power_w}`}
                    className="rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10px] text-muted-foreground"
                    title={t.date ? `Mejor esfuerzo del ${new Date(`${t.date}T00:00:00`).toLocaleDateString("es-ES")}` : undefined}
                  >
                    {fmt(t.duration_min, t.duration_min < 10 ? 0 : 0)} min · {t.power_w} W
                    {fmtShortDate(t.date) ? ` · ${fmtShortDate(t.date)}` : ""}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setManual(true);
                  setTrials((prev) => [...prev, { duration_min: 8, power_w: 270, date: null, durationSeconds: 480 }]);
                }}
              >
                Añadir ensayo
              </Button>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Ejemplos:</span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => applyTrials(p.trials)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-teal-600 hover:text-foreground"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
            {!error && trials.length > 0 && trials.length < minTrials && (
              <p className="text-xs text-muted-foreground">Añade al menos {minTrials} ensayos para ajustar el modelo.</p>
            )}

            {busy ? (
              <div className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                Calculando CP y W' con los esfuerzos de los últimos {range} días…
              </div>
            ) : result ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">CP</p>
                  <p className="text-xl font-bold text-teal-700">{Math.round(result.cp_w)} W</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">W'</p>
                  <p className="text-xl font-bold text-orange-700">{fmt(result.w_prime_kj, 1)} kJ</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{result.p_max_w ? "Pmax" : "R²"}</p>
                  <p className="text-xl font-bold">{result.p_max_w ? `${Math.round(result.p_max_w)} W` : result.r2 ?? "—"}</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{result.p_max_w ? "R²" : "Ensayos"}</p>
                  <p className="text-xl font-bold">{result.p_max_w ? result.r2 ?? "—" : result.n_trials}</p>
                </div>
              </div>
            ) : null}

            {!busy && result && (
              <p className="text-[10px] text-muted-foreground">Resultado para los últimos {range} días ({rangeLabel}).</p>
            )}

            {!busy && result && result.warnings.length > 0 && (
              <ul className="space-y-1.5">
                {result.warnings.map((w, i) => (
                  <li key={i} className="rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Curva potencia-tiempo</CardTitle>
          </CardHeader>
          <CardContent>
            <CriticalPowerChart result={result} trials={trials} />
            <p className="mt-2 text-xs text-muted-foreground">
              La línea discontinua es la CP: la asíntota que el modelo no permite superar de forma sostenible. Los puntos son los ensayos usados.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Balance de W'</CardTitle>
          </CardHeader>
          <CardContent>
            <BalanceWidget cp={cp} wPrime={wPrime} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Predicciones del modelo</CardTitle>
          </CardHeader>
          <CardContent>
            {result ? (
              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Duración</th>
                      <th className="px-3 py-2 text-right">Potencia prevista</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.predictions.map((p) => (
                      <tr key={p.duration_s} className="border-t border-border/70">
                        <td className="px-3 py-2">{p.duration_label}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{Math.round(p.power_w)} W</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Ajusta un modelo para ver las predicciones.</p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Recuerda: fuera del rango en el que se ajustó el modelo (2-15 min) las predicciones son extrapolaciones.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">{csSport === "swimming" ? "Natación" : "Carrera"} · CS y D'</CardTitle>
            <div className="flex gap-1">
              {(["running", "swimming"] as const).map((sp) => (
                <button
                  key={sp}
                  onClick={() => setCsSport(sp)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    csSport === sp ? "border-teal-700 bg-teal-700 text-white" : "border-border text-muted-foreground"
                  }`}
                >
                  {sp === "running" ? "Carrera" : "Natación"}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {csSport === "swimming"
              ? "En natación se usa la velocidad crítica (CS) y el déficit de distancia (D') con el modelo distancia = CS · t + D'. Sin potencia: el agua no permite medirla de forma fiable."
              : "En carrera no se usa la potencia del reloj, que es una estimación indirecta. Se usa la velocidad: el modelo distancia = CS · t + D' da la velocidad crítica (CS) y el déficit de distancia (D'), el equivalente a CP y W' en la bici."}
          </p>
          {csResult ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">CS</p>
                  <p className="text-xl font-bold text-teal-700">{csResult.cs_kmh.toFixed(1)} km/h</p>
                  <p className="text-[10px] text-muted-foreground">{csResult.cs_mps.toFixed(2)} m/s</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">D'</p>
                  <p className="text-xl font-bold text-orange-700">{Math.round(csResult.d_prime_m)} m</p>
                  <p className="text-[10px] text-muted-foreground">déficit de distancia</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">R²</p>
                  <p className="text-xl font-bold">{csResult.r2 != null ? csResult.r2.toFixed(3) : "—"}</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Puntos</p>
                  <p className="text-xl font-bold">{csResult.points.length}</p>
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Distancia</th>
                      <th className="px-3 py-2 text-right">Tiempo previsto</th>
                      <th className="px-3 py-2 text-right">Ritmo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {csResult.predictions.map((p) => {
                      const meters = p.label.includes("Media") ? 21097 : p.label === "5 km" ? 5000 : p.label === "10 km" ? 10000 : parseInt(p.label.replace(/[^0-9]/g, ""), 10) || 1000;
                      const pace = csSport === "swimming" ? p.seconds / (meters / 100) : p.seconds / (meters / 1000);
                      return (
                        <tr key={p.label} className="border-t border-border/70">
                          <td className="px-3 py-2">{p.label}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{mmss(p.seconds)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{mmss(pace)} /{csSport === "swimming" ? "100 m" : "km"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Calculado solo con actividades de carrera de los últimos {range} días. Nada de potencia estimada del reloj.
              </p>
            </>
          ) : (
            <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
              Sin datos de velocidad de carrera en los últimos {range} días. Conecta Garmin o Intervals para verlo.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Protocolos recomendados</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {guide ? (
            <>
              <p className="text-sm text-muted-foreground">
                Rango válido del modelo: {Math.round(guide.valid_range_s[0] / 60)}-{Math.round(guide.valid_range_s[1] / 60)} min. Elige una pareja y mantén siempre el mismo protocolo y modelo.
              </p>
              <div className="grid gap-2">
                {guide.pairs.map((pair) => (
                  <details key={pair.rank} className="group rounded-xl border border-border bg-background px-3 py-2">
                    <summary className="flex cursor-pointer list-none items-center gap-3">
                      <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${pair.rank === 1 ? "bg-teal-700 text-white" : pair.rank <= 2 ? "bg-teal-100 text-teal-800" : "bg-muted text-muted-foreground"}`}>
                        {pair.rank}
                      </span>
                      <span className="font-semibold">{pair.times}</span>
                      <span className="ml-auto text-xs text-muted-foreground">{pair.verdict}</span>
                    </summary>
                    <p className="mt-2 pl-10 text-sm text-muted-foreground">{pair.reason}</p>
                  </details>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Cargando guía de protocolos…</p>
          )}
        </CardContent>
      </Card>
        </>
      )}
    </div>
  );
}
