import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useSleepSummary } from "@/modules/sleep/hooks/useSleep";
import { Check, Moon, RotateCcw, Settings2 } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";

function fmtUpdatedDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type SleepMetricKey =
  | "total_hours"
  | "deep_hours"
  | "rem_hours"
  | "light_hours"
  | "sleep_score"
  | "avg_total_hours_7d"
  | "avg_score_7d"
  | "avg_spo2"
  | "avg_heart_rate"
  | "avg_respiration"
  | "awake_count"
  | "hrv"
  | "resting_hr"
  | "avg_hrv_7d"
  | "avg_heart_rate_7d";

interface SleepMetricDef {
  key: SleepMetricKey;
  label: string;
  unit?: string;
  color?: string;
}

const ALL_SLEEP_METRICS: SleepMetricDef[] = [
  { key: "total_hours", label: "Sueño total (último)", unit: "h", color: "text-blue-600 dark:text-blue-400" },
  { key: "deep_hours", label: "Profundo (último)", unit: "h", color: "text-purple-600 dark:text-purple-400" },
  { key: "rem_hours", label: "MOR/REM (último)", unit: "h", color: "text-sky-600 dark:text-sky-400" },
  { key: "light_hours", label: "Ligero (último)", unit: "h", color: "text-indigo-600 dark:text-indigo-400" },
  { key: "sleep_score", label: "Sleep Score", color: "text-amber-600 dark:text-amber-400" },
  { key: "avg_total_hours_7d", label: "Media Sueño 7d", unit: "h", color: "text-emerald-600 dark:text-emerald-400" },
  { key: "avg_score_7d", label: "Media Score 7d", color: "text-orange-600 dark:text-orange-400" },
  { key: "avg_spo2", label: "SpO2 med. (último)", unit: "%", color: "text-teal-600 dark:text-teal-400" },
  { key: "avg_heart_rate", label: "FC noche (última)", unit: "bpm", color: "text-rose-600 dark:text-rose-400" },
  { key: "avg_respiration", label: "Respiración (última)", unit: "rpm", color: "text-cyan-600 dark:text-cyan-400" },
  { key: "awake_count", label: "Despertares (último)", color: "text-slate-600 dark:text-slate-400" },
  { key: "hrv", label: "HRV (última noche)", unit: "ms", color: "text-violet-600 dark:text-violet-400" },
  { key: "avg_hrv_7d", label: "HRV media 7d", unit: "ms", color: "text-fuchsia-600 dark:text-fuchsia-400" },
  { key: "resting_hr", label: "Pulso (última noche)", unit: "bpm", color: "text-pink-600 dark:text-pink-400" },
  { key: "avg_heart_rate_7d", label: "Pulso media 7d", unit: "bpm", color: "text-red-600 dark:text-red-400" },
];

const DEFAULT_METRICS: SleepMetricKey[] = [
  "total_hours",
  "deep_hours",
  "sleep_score",
  "avg_total_hours_7d",
  "hrv",
  "avg_hrv_7d",
  "resting_hr",
  "avg_heart_rate_7d",
];

function storageKey(userId: number) {
  return `sleep-summary-active-metrics-${userId}`;
}

function StatCard({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  return (
    <div className="rounded-md border p-3 space-y-0.5 transition-all hover:shadow-sm">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${color ?? ""}`}>
        {value}
        {unit && <span className="text-xs font-normal text-muted-foreground ml-1">{unit}</span>}
      </p>
    </div>
  );
}

export default function SleepSummaryWidget() {
  const userId = useAuthStore((s) => s.user?.id ?? 0);
  const { data: summary, isLoading } = useSleepSummary();
  const [activeMetrics, setActiveMetrics] = useState<Set<SleepMetricKey>>(new Set(DEFAULT_METRICS));
  const [showSettings, setShowSettings] = useState(false);
  const [tempMetrics, setTempMetrics] = useState<Set<SleepMetricKey>>(new Set());

  useEffect(() => {
    if (!userId) {
      setActiveMetrics(new Set(DEFAULT_METRICS));
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey(userId));
      if (saved) {
        const parsed = JSON.parse(saved) as SleepMetricKey[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setActiveMetrics(new Set(parsed));
          return;
        }
      }
    } catch (e) {
      console.error("Error reading saved sleep metrics", e);
    }
    setActiveMetrics(new Set(DEFAULT_METRICS));
  }, [userId]);

  useEffect(() => {
    if (!showSettings) {
      setTempMetrics(new Set(activeMetrics));
    }
  }, [activeMetrics, showSettings]);

  const hasData = !!summary?.date;

  function handleToggleSettings() {
    if (!showSettings) {
      setTempMetrics(new Set(activeMetrics));
    }
    setShowSettings(!showSettings);
  }

  function toggleTempMetric(key: SleepMetricKey) {
    setTempMetrics((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 1) {
          next.delete(key);
        }
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function handleSave() {
    setActiveMetrics(new Set(tempMetrics));
    try {
      if (userId) {
        localStorage.setItem(storageKey(userId), JSON.stringify(Array.from(tempMetrics)));
      }
    } catch (e) {
      console.error("Error saving sleep metrics configuration", e);
    }
    setShowSettings(false);
  }

  function handleReset() {
    setTempMetrics(new Set(DEFAULT_METRICS));
  }

  function getFormattedValue(key: SleepMetricKey): string {
    if (!summary) return "—";
    const val = summary[key];
    if (val == null) return "—";

    switch (key) {
      case "total_hours":
      case "deep_hours":
      case "rem_hours":
      case "light_hours":
      case "avg_total_hours_7d":
        return val.toFixed(1);
      case "avg_score_7d":
      case "avg_spo2":
      case "avg_respiration":
      case "hrv":
      case "avg_hrv_7d":
      case "avg_heart_rate_7d":
        return val.toFixed(1);
      case "sleep_score":
      case "avg_heart_rate":
      case "awake_count":
      case "resting_hr":
        return String(Math.round(val));
      default:
        return String(val);
    }
  }

  return (
    <Card className="relative overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">Resumen de sueño</CardTitle>
            <span className="text-xs text-muted-foreground">
              Ult. actualizacion: {fmtUpdatedDate(summary?.date)}
            </span>
          </div>
          <button
            onClick={handleToggleSettings}
            className={`rounded-md p-1.5 transition-colors border hover:bg-accent text-muted-foreground ${
              showSettings ? "bg-accent border-accent" : "bg-transparent border-transparent"
            }`}
            title="Personalizar métricas de sueño"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : !hasData ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <Moon className="h-8 w-8 text-muted-foreground/40" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">Sin datos de sueño. Conecta Garmin desde tu perfil.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Settings panel */}
            {showSettings && (
              <div className="rounded-md border bg-muted/30 p-3 space-y-3">
                <p className="text-xs font-semibold text-foreground">Mostrar / ocultar métricas:</p>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_SLEEP_METRICS.map((m) => {
                    const isActive = tempMetrics.has(m.key);
                    return (
                      <button
                        key={m.key}
                        onClick={() => toggleTempMetric(m.key)}
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-all border ${
                          isActive
                            ? "bg-primary text-primary-foreground border-transparent shadow-sm"
                            : "bg-background hover:bg-accent text-muted-foreground border-border"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-border pt-2 mt-2 flex-wrap gap-2">
                  <span className="text-[10px] text-muted-foreground">
                    * Tu selección se recordará al volver a abrir la página.
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 rounded border border-input bg-background hover:bg-accent hover:text-accent-foreground px-2 py-1 text-xs font-medium transition-colors"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restablecer
                    </button>
                    <button
                      onClick={handleSave}
                      className="inline-flex items-center gap-1 rounded bg-primary text-primary-foreground hover:bg-primary/90 px-2.5 py-1 text-xs font-medium transition-colors shadow-sm"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Guardar configuración
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Stats display grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ALL_SLEEP_METRICS.filter((m) => activeMetrics.has(m.key)).map((m) => (
                <StatCard
                  key={m.key}
                  label={m.label}
                  value={getFormattedValue(m.key)}
                  unit={m.unit}
                  color={m.color}
                />
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
