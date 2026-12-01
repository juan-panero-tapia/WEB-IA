/**
 * CalendarioPage — calendario ÚNICO de planificación.
 *
 * Una sola pantalla a todo el ancho con:
 *  - actividades reales (pasado) y entrenamientos programados en Garmin (futuro)
 *  - TSS planificado editable en línea sobre cada entrenamiento programado
 *  - detalle serie a serie al pulsar un entrenamiento, con acciones mover/borrar
 *  - previsión CTL/ATL/TSB de los próximos 21 días
 *
 * La biblioteca de workouts (crear/editar plantillas de Garmin) sigue
 * accesible desde el botón "Biblioteca" → /biblioteca-workouts.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, Clock, Loader2, Trash2, TrendingUp, X } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import {
  useDeleteScheduledWorkout,
  useFormForecast,
  useMoveScheduledWorkout,
  useMySyncJobs,
  useScheduledWorkouts,
  useTriggerSync,
} from "@/modules/integrations/hooks/useIntegrations";
import { useSetPlannedTss, useWorkoutDetail } from "@/modules/integrations/hooks/useGarminWorkouts";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import type { ScheduledWorkout, WorkoutStep } from "@/modules/integrations/types";
import CalendarioWidget from "@/modules/dashboard/widgets/CalendarioWidget";
import WorkoutLibraryPanel from "@/modules/calendar/components/WorkoutLibraryPanel";
import { useAuthStore } from "@/shared/auth.store";
import { usePrescribeWorkoutTemplate } from "@/modules/integrations/hooks/useWorkoutTemplates";
import TrainingImportDialog from "@/modules/athletes/components/TrainingImportDialog";

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function errorMessage(err: unknown): string {
  const shaped = err as { response?: { data?: { detail?: string } }; message?: string };
  return shaped?.response?.data?.detail ?? shaped?.message ?? "Error desconocido";
}

function fmtDuration(seconds: number | null | undefined): string {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m > 0 ? `${m}m` : ""}`.trim();
  return `${m}m`;
}

const STEP_STYLE: Record<WorkoutStep["kind"], string> = {
  warmup: "bg-amber-50 text-amber-800 border-amber-200",
  interval: "bg-red-50 text-red-800 border-red-200",
  recovery: "bg-emerald-50 text-emerald-800 border-emerald-200",
  cooldown: "bg-blue-50 text-blue-800 border-blue-200",
};

const STEP_LABEL: Record<WorkoutStep["kind"], string> = {
  warmup: "Calentamiento",
  interval: "Trabajo",
  recovery: "Recuperación",
  cooldown: "Enfriamiento",
};

// ── Detail dialog ─────────────────────────────────────────────────────────────

function ScheduledWorkoutDialog({
  workout,
  athleteId,
  onClose,
}: {
  workout: ScheduledWorkout;
  athleteId: number | null;
  onClose: () => void;
}) {
  const workoutId = workout.workout_id;
  const { data: detail, isLoading } = useWorkoutDetail(workoutId, athleteId);
  const setTss = useSetPlannedTss();
  const moveWorkout = useMoveScheduledWorkout();
  const deleteWorkout = useDeleteScheduledWorkout();

  const [newDate, setNewDate] = useState(workout.date);
  const [tssDraft, setTssDraft] = useState(
    workout.planned_tss != null ? String(Math.round(workout.planned_tss)) : ""
  );
  const [error, setError] = useState<string | null>(null);

  const canMutate = !!workoutId;
  const busy = moveWorkout.isPending || deleteWorkout.isPending || setTss.isPending;

  async function handleMove() {
    if (!workoutId) return;
    setError(null);
    try {
      await moveWorkout.mutateAsync({
        workoutId,
        fromDate: workout.date,
        toDate: newDate,
        athleteId,
      });
      onClose();
    } catch (err) {
      setError(String((err as Error)?.message ?? "No se pudo mover el entrenamiento"));
    }
  }

  async function handleDelete() {
    if (!workoutId) return;
    setError(null);
    try {
      await deleteWorkout.mutateAsync({ workoutId, date: workout.date, athleteId });
      onClose();
    } catch (err) {
      setError(String((err as Error)?.message ?? "No se pudo borrar el entrenamiento"));
    }
  }

  async function handleSaveTss() {
    if (!workoutId) return;
    const trimmed = tssDraft.trim();
    const next = trimmed === "" ? null : Number(trimmed);
    setError(null);
    try {
      await setTss.mutateAsync({
        workoutId,
        plannedTss: next,
        name: workout.title,
        athleteId,
      });
    } catch (err) {
      setError(String((err as Error)?.message ?? "No se pudo guardar el TSS"));
    }
  }

  const steps = detail?.steps ?? [];
  const totalSeconds =
    detail?.estimated_duration_seconds ??
    steps.reduce(
      (sum, step) => sum + (step.duration_seconds ?? 0) * (step.repetitions || 1),
      0
    );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-2xl space-y-5 rounded-xl border bg-card p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">{workout.title}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {new Date(`${workout.date}T00:00:00`).toLocaleDateString("es-ES", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
              {" · "}
              {fmtDuration(totalSeconds)}
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-accent" aria-label="Cerrar">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Serie a serie */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Sesión serie a serie
          </p>
          {isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando detalle…
            </p>
          ) : steps.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
              Este entrenamiento no trae definición de pasos en Garmin (o no está
              disponible). Puedes planificar su TSS igualmente.
            </p>
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">Fase</th>
                    <th className="px-3 py-2 text-center">Reps</th>
                    <th className="px-3 py-2 text-right">Duración</th>
                    <th className="px-3 py-2 text-right">Objetivo</th>
                  </tr>
                </thead>
                <tbody>
                  {steps.map((step, index) => (
                    <tr key={index} className="border-t">
                      <td className="px-3 py-1.5">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium ${STEP_STYLE[step.kind]}`}
                        >
                          {STEP_LABEL[step.kind]}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-center tabular-nums">
                        {step.repetitions > 1 ? `${step.repetitions}×` : "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {fmtDuration(step.duration_seconds)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {step.target_type === "power_zone" && step.zone
                          ? `Z${step.zone}`
                          : step.target_type === "power_watts"
                            ? `${step.watts_low ?? "?"}-${step.watts_high ?? "?"} W`
                            : step.target_type === "hr_zone" && step.zone
                              ? `FC Z${step.zone}`
                              : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* TSS planificado */}
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/20 p-3">
          <div>
            <Label htmlFor="planned-tss">TSS planificado</Label>
            <Input
              id="planned-tss"
              type="number"
              min={0}
              step={1}
              value={tssDraft}
              onChange={(e) => setTssDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSaveTss();
              }}
              className="mt-1 w-24"
              placeholder="—"
              disabled={!canMutate}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleSaveTss}
            disabled={!canMutate || busy}
          >
            Guardar TSS
          </Button>
          <p className="text-xs text-muted-foreground">
            Se usa para la previsión de CTL/ATL/TSB.
          </p>
        </div>

        {/* Acciones */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="move-date">Mover a</Label>
              <Input
                id="move-date"
                type="date"
                value={newDate}
                min={todayIso()}
                onChange={(e) => setNewDate(e.target.value)}
                className="mt-1 w-40"
                disabled={!canMutate}
              />
            </div>
            <Button
              size="sm"
              onClick={handleMove}
              disabled={!canMutate || busy || !newDate || newDate === workout.date}
            >
              {moveWorkout.isPending ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <CalendarDays className="mr-1.5 h-3.5 w-3.5" />
              )}
              Mover
            </Button>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="text-destructive"
            onClick={handleDelete}
            disabled={!canMutate || busy}
            title={
              canMutate
                ? "Quitar del calendario"
                : "Garmin no expone workout_id para este entrenamiento"
            }
          >
            {deleteWorkout.isPending ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            )}
            Borrar del calendario
          </Button>
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Mover = programar en la nueva fecha en Garmin + ocultar la fecha original en
          esta plataforma. Borrar intenta desprogramar en Garmin y, si Garmin no lo
          permite, oculta el entrenamiento solo aquí (el workout sigue existiendo en tu
          biblioteca de Garmin).
        </p>

        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}

// ── Forecast panel ────────────────────────────────────────────────────────────

function ForecastPanel({ athleteId }: { athleteId: number | null }) {
  const days = 21;
  const { data: rows = [], isLoading } = useFormForecast(days, athleteId);

  const chartData = useMemo(
    () =>
      rows.map((row) => ({
        date: row.date.slice(5),
        CTL: row.ctl,
        ATL: row.atl,
        TSB: row.tsb,
      })),
    [rows]
  );

  const todayRow = rows[0];
  const lastRow = rows[rows.length - 1];

  return (
    <Card className="w-full max-w-none">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4" />
            Previsión de forma · próximos {days} días
          </CardTitle>
          {todayRow && (
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>
                Hoy: <strong className="text-foreground">CTL {todayRow.ctl}</strong> /{" "}
                <strong className="text-foreground">ATL {todayRow.atl}</strong> /{" "}
                <strong className="text-foreground">TSB {todayRow.tsb}</strong>
              </span>
              {lastRow && (
                <span>
                  Día {days}: CTL {lastRow.ctl} · TSB {lastRow.tsb}
                </span>
              )}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Calculando previsión…
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sin datos de forma todavía. Sincroniza actividades o asigna TSS a los
            entrenamientos programados.
          </p>
        ) : (
          <>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} interval={2} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                    labelFormatter={(label) => `Día ${label}`}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="CTL" stroke="#0ea5e9" dot={false} strokeWidth={2} />
                  <Line type="monotone" dataKey="ATL" stroke="#f97316" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="TSB" stroke="#22c55e" dot={false} strokeWidth={1.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="max-h-64 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/80 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="px-3 py-2 text-left">Fecha</th>
                    <th className="px-3 py-2 text-right">TSS plan</th>
                    <th className="px-3 py-2 text-right">CTL</th>
                    <th className="px-3 py-2 text-right">ATL</th>
                    <th className="px-3 py-2 text-right">TSB</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.date} className="border-t tabular-nums">
                      <td className="px-3 py-1.5">
                        {new Date(`${row.date}T00:00:00`).toLocaleDateString("es-ES", {
                          weekday: "short",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {row.planned_tss > 0 ? row.planned_tss : "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right">{row.ctl}</td>
                      <td className="px-3 py-1.5 text-right">{row.atl}</td>
                      <td
                        className={`px-3 py-1.5 text-right font-medium ${
                          row.tsb >= 0 ? "text-emerald-600" : "text-orange-600"
                        }`}
                      >
                        {row.tsb}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CalendarioPage() {
  const navigate = useNavigate();
  const athleteId = useTrainingAthleteId();
  const [selected, setSelected] = useState<ScheduledWorkout | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const prescribeTemplate = usePrescribeWorkoutTemplate();
  const role = useAuthStore((s) => s.user?.role);
  const canPrescribe = role === "admin" || role === "coach" || role === "self_coached";

  const { data: syncJobs = [] } = useMySyncJobs();
  const isSyncing = syncJobs.some((j) => j.status === "pending" || j.status === "running");
  const triggerSync = useTriggerSync();

  // Se usa para refrescar la previsión cuando se edita el TSS.
  const { data: scheduled = [] } = useScheduledWorkouts(30, athleteId);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handlePrescribe(templateId: number, date: string) {
    setToast(null);
    try {
      const created = await prescribeTemplate.mutateAsync({ templateId, date, athleteId });
      const day = new Date(`${date}T00:00:00`).toLocaleDateString("es-ES", {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
      setToast({
        kind: "ok",
        text: `«${created.name}» programado el ${day}${
          created.planned_tss != null ? ` · ${Math.round(created.planned_tss)} TSS` : ""
        }.`,
      });
    } catch (err) {
      setToast({ kind: "error", text: errorMessage(err) });
    }
  }

  function handleSync90d() {
    triggerSync.mutate({ services: ["garmin", "intervals_icu"], lookback_days: 90 });
  }

  return (
    <div className="w-full max-w-none space-y-6">
      <SectionHero
        badge="Planificación"
        title="Calendario único"
        description="Biblioteca de sesiones a la izquierda y calendario a la derecha: arrastra una sesión a un día, se crea en Garmin con su TSS y entra en la previsión de forma."
        chips={["Biblioteca", "Calendario", "Garmin", "TSS"]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSyncing && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-500" />
                Sincronizando…
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setImportOpen(true)}
              title="Importar archivos FIT, GPX o CSV de entrenamientos históricos"
            >
              Cargar entrenamientos
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSync90d}
              disabled={isSyncing || triggerSync.isPending}
              title="Descargar y sincronizar los últimos 90 días desde Garmin + Intervals"
            >
              Descargar 90d
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/biblioteca-workouts")}
              title="Crear series y sesiones estructuradas (se pueden programar en el calendario)"
            >
              Crear series
            </Button>
          </div>
        }
      />

      <div className={`grid gap-4 ${canPrescribe ? "lg:grid-cols-[300px_1fr]" : ""} lg:items-start lg:gap-6`}>
        {/* Biblioteca de entrenamientos */}
        {canPrescribe && (
        <aside className="lg:sticky lg:top-4 lg:self-start">
          <button
            type="button"
            onClick={() => setLibraryOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm font-semibold lg:hidden"
            aria-expanded={libraryOpen}
          >
            <span>Biblioteca de entrenamientos</span>
            <span className="text-muted-foreground">{libraryOpen ? "−" : "+"}</span>
          </button>
          <div className={libraryOpen ? "mt-2 lg:mt-0" : "hidden lg:block"}>
            <WorkoutLibraryPanel onPrescribe={handlePrescribe} />
          </div>
        </aside>
        )}

        {/* Calendario + previsión */}
        <div className="min-w-0 space-y-6">
          {toast && (
            <div
              role="status"
              className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
                toast.kind === "ok"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-destructive/40 bg-destructive/5 text-destructive"
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="shrink-0 rounded px-1 text-xs opacity-70 hover:opacity-100"
                aria-label="Cerrar aviso"
              >
                ×
              </button>
            </div>
          )}

          {prescribeTemplate.isPending && (
            <p className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-medium text-primary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Creando la sesión en Garmin y programándola en el calendario…
            </p>
          )}

          <CalendarioWidget
            isSyncing={isSyncing}
            planningMode
            onScheduledClick={(workout) => setSelected(workout)}
            onTemplateDrop={handlePrescribe}
          />

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              {scheduled.length} entrenamientos programados en los próximos 30 días
            </span>
            <span>·</span>
            <span>Clic en un entrenamiento para ver la sesión, moverla o borrarla.</span>
            <span>·</span>
            <span>Arrastra una sesión de la biblioteca a un día para prescribirla.</span>
          </div>

          <ForecastPanel athleteId={athleteId} />
        </div>
      </div>

      {selected && (
        <ScheduledWorkoutDialog
          workout={selected}
          athleteId={athleteId}
          onClose={() => setSelected(null)}
        />
      )}

      <TrainingImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
