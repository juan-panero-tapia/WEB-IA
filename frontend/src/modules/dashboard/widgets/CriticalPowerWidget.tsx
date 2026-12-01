import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Gauge } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { DEFAULT_TIME_RANGE_DAYS, TIME_RANGE_OPTIONS } from "@/shared/timeRanges";
import { useCriticalPowerEstimate } from "@/modules/critical_power/criticalPower";
import CriticalPowerChart from "@/modules/critical_power/CriticalPowerChart";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";

/**
 * Widget de Critical Power: estima CP y W' con los mejores esfuerzos reales
 * del periodo seleccionado (3, 5, 12 y 20 min). Misma ventana temporal que el
 * resto de widgets (7/30/90/180/360 días).
 */
export default function CriticalPowerWidget() {
  const navigate = useNavigate();
  const [range, setRange] = useState(DEFAULT_TIME_RANGE_DAYS);
  const [model, setModel] = useState<"2p" | "3p">("2p");

  const athleteId = useTrainingAthleteId();
  const { curve, trials, fit, canFit, minTrials } = useCriticalPowerEstimate(range, model, athleteId);
  const result = fit.data ?? null;

  const isLoading = curve.isLoading || (canFit && fit.isLoading);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-1.5">
            <Gauge className="h-4 w-4 text-teal-600" />
            Critical Power
          </CardTitle>
          <div className="flex gap-1">
            {TIME_RANGE_OPTIONS.map((o) => (
              <button
                key={o.days}
                onClick={() => setRange(o.days)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  range === o.days ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          {(["2p", "3p"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setModel(m)}
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                model === m ? "border-teal-700 bg-teal-700 text-white" : "border-border text-muted-foreground hover:border-teal-600"
              }`}
            >
              {m === "2p" ? "2 parámetros" : "3 parámetros"}
            </button>
          ))}
          <span className="text-[11px] text-muted-foreground">
            {trials.length > 0 ? `${trials.length} ensayos · últimos ${range} días` : `últimos ${range} días`}
          </span>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Calculando CP y W'…</p>
        ) : !canFit ? (
          <div className="space-y-1 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              Sin datos de potencia suficientes en los últimos {range} días.
            </p>
            <p className="text-xs text-muted-foreground">
              El modelo necesita al menos {minTrials} esfuerzos entre 2 y 20 min.
            </p>
          </div>
        ) : fit.isError ? (
          <p className="py-8 text-center text-sm text-destructive">No se pudo ajustar el modelo con esos esfuerzos.</p>
        ) : result ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-border bg-muted/30 p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">CP</p>
                <p className="text-lg font-bold text-teal-700">{Math.round(result.cp_w)} W</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">W'</p>
                <p className="text-lg font-bold text-orange-700">
                  {(result.w_prime_j / 1000).toFixed(1).replace(".", ",")} kJ
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {result.p_max_w ? "Pmax" : "R²"}
                </p>
                <p className="text-lg font-bold">
                  {result.p_max_w ? `${Math.round(result.p_max_w)} W` : result.r2 != null ? result.r2.toFixed(3).replace(".", ",") : "—"}
                </p>
              </div>
            </div>

            <CriticalPowerChart result={result} trials={trials} height={240} />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2">
              <span className="text-[10px] text-muted-foreground">
                Ensayos:{" "}
                {trials
                  .map((t) => `${Math.round(t.duration_min)}′ ${t.power_w} W${t.date ? ` (${new Date(`${t.date}T00:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })})` : ""}`)
                  .join(" · ")}
              </span>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => navigate("/critical-power")}>
                Abrir laboratorio →
              </Button>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
