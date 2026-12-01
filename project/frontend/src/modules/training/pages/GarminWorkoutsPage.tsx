/**
 * GarminWorkoutsPage — manage structured Garmin cycling workouts.
 *
 * Left panel: list of workouts stored in Garmin Connect (with schedule / delete).
 * Right panel: WorkoutBuilder form to create a new workout.
 *
 * Scheduling a workout adds it to the Garmin Connect calendar and it will
 * automatically sync to the user's paired Garmin device on the next sync.
 */
import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Loader2, Pencil, Plus, Trash2, X, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import {
  useGarminWorkouts,
  useCreateGarminWorkout,
  useDeleteGarminWorkout,
  useScheduleGarminWorkout,
  useUpdateGarminWorkout,
} from "@/modules/integrations/hooks/useGarminWorkouts";
import { useMySyncConfig, useScheduledWorkouts, useMyActivities } from "@/modules/integrations/hooks/useIntegrations";
import type { ActivityRecord, GarminWorkoutOut, ScheduledWorkout, WorkoutIn } from "@/modules/integrations/types";
import WorkoutBuilder from "../components/WorkoutBuilder";

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmtDuration(secs: number | null): string {
  if (!secs) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m > 0 ? m + "m" : ""}`.trim() : `${m}m`;
}

function today(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function fmtUpdatedDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// ── Weekly calendar (Mon–Sun × 2) ─────────────────────────────────────────────

/** Returns 14 dates (2 weeks) starting from the Monday of week (offset) relative to current week. */
function getWeekDays(offset: number = 0): Date[] {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) + offset * 7);
  monday.setHours(0, 0, 0, 0);
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DAYS_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// ── WeeklyCalendar component ───────────────────────────────────────────────────

function WeeklyCalendar({
  workouts,
  activities,
  weekOffset,
  onPrev,
  onNext,
}: {
  workouts: ScheduledWorkout[];
  activities: ActivityRecord[];
  weekOffset: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const days = getWeekDays(weekOffset);
  const todayStr = toIsoDate(new Date());

  // Build lookup maps
  const activitiesByDate: Record<string, ActivityRecord[]> = {};
  for (const a of activities) {
    if (!activitiesByDate[a.date]) activitiesByDate[a.date] = [];
    activitiesByDate[a.date].push(a);
  }

  const workoutsByDate: Record<string, ScheduledWorkout[]> = {};
  for (const w of workouts) {
    if (!workoutsByDate[w.date]) workoutsByDate[w.date] = [];
    workoutsByDate[w.date].push(w);
  }

  // Weekly summary helper
  function weekSummary(weekDays: Date[]) {
    let tss = 0, km = 0, secs = 0;
    for (const d of weekDays) {
      const dateStr = toIsoDate(d);
      for (const a of activitiesByDate[dateStr] ?? []) {
        tss += a.training_load ?? 0;
        km += (a.distance_meters ?? 0) / 1000;
        secs += a.moving_time_seconds ?? 0;
      }
    }
    return { tss: Math.round(tss), km, secs };
  }

  function renderWeek(weekDays: Date[], weekIdx: number) {
    const summary = weekSummary(weekDays);
    const hasSummary = summary.tss > 0 || summary.km > 0 || summary.secs > 0;
    const weekLabel = (() => {
      const d0 = weekDays[0];
      const d6 = weekDays[6];
      const sameMonth = d0.getMonth() === d6.getMonth();
      return sameMonth
        ? `${d0.getDate()}–${d6.getDate()} ${d6.toLocaleString("es", { month: "short" })}`
        : `${d0.getDate()} ${d0.toLocaleString("es", { month: "short" })} – ${d6.getDate()} ${d6.toLocaleString("es", { month: "short" })}`;
    })();

    return (
      <div key={weekIdx} className="space-y-1">
        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide px-0.5">
          {weekLabel}
        </p>
        <div className="grid grid-cols-7 gap-1">
          {weekDays.map((d, i) => {
            const dateStr = toIsoDate(d);
            const dayActivities = activitiesByDate[dateStr] ?? [];
            const dayWorkouts = workoutsByDate[dateStr] ?? [];
            const isToday = dateStr === todayStr;
            return (
              <div
                key={dateStr}
                className={`rounded-md border p-1.5 min-h-[80px] ${
                  isToday ? "border-primary bg-primary/5" : "border-border"
                }`}
              >
                <p
                  className={`text-[10px] font-semibold uppercase text-center ${
                    isToday ? "text-primary" : "text-muted-foreground"
                  }`}
                >
                  {DAYS_ES[i]}
                </p>
                <p
                  className={`text-xs font-bold text-center ${
                    isToday ? "text-primary" : "text-foreground"
                  }`}
                >
                  {d.getDate()}
                </p>
                <div className="mt-1 space-y-1">
                  {/* Completed activities (green pills) */}
                  {dayActivities.map((a, ai) => (
                    <div
                      key={`a-${ai}`}
                      className="rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-1 py-1 text-[9px] leading-tight"
                    >
                      <p className="font-semibold truncate" title={a.name ?? "Actividad"}>
                        {a.name ?? "Actividad"}
                      </p>
                      {a.training_load ? (
                        <p className="opacity-80 mt-0.5">{Math.round(a.training_load)} TSS</p>
                      ) : a.distance_meters ? (
                        <p className="opacity-80 mt-0.5">{(a.distance_meters / 1000).toFixed(1)} km</p>
                      ) : null}
                    </div>
                  ))}
                  {/* Scheduled workouts (blue pills) */}
                  {dayWorkouts.map((w, wi) => (
                    <div
                      key={`w-${wi}`}
                      className="rounded bg-primary/10 text-primary px-1 py-1 text-[9px] leading-tight"
                    >
                      <p className="font-semibold truncate" title={w.title}>
                        {w.title}
                      </p>
                      {w.duration_seconds ? (
                        <p className="opacity-70 mt-0.5">{fmtDuration(w.duration_seconds)}</p>
                      ) : w.distance_meters ? (
                        <p className="opacity-70 mt-0.5">{(w.distance_meters / 1000).toFixed(1)} km</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {/* Weekly totals */}
        {hasSummary && (
          <div className="flex items-center gap-3 px-2 py-1.5 rounded-md bg-muted/40 border border-border text-xs text-muted-foreground">
            <span className="font-medium text-foreground/70">Total:</span>
            {summary.tss > 0 && (
              <span>
                <span className="font-semibold text-foreground">{summary.tss}</span> TSS
              </span>
            )}
            {summary.km > 0 && (
              <span>
                <span className="font-semibold text-foreground">{summary.km.toFixed(0)}</span> km
              </span>
            )}
            {summary.secs > 0 && (
              <span>
                <span className="font-semibold text-foreground">{fmtDuration(summary.secs)}</span>
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  const week1Days = days.slice(0, 7);
  const week2Days = days.slice(7, 14);

  // Label for header: show the month/year of the visible range
  const rangeLabel = (() => {
    const start = week1Days[0];
    const end = week2Days[6];
    const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
    const monthFmt = (d: Date) => d.toLocaleString("es", { month: "long", year: "numeric" });
    return sameMonth ? monthFmt(start) : `${start.toLocaleString("es", { month: "short" })} – ${monthFmt(end)}`;
  })();

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center justify-between gap-2">
          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onPrev} title="Semana anterior">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-medium capitalize truncate">{rangeLabel}</span>
          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onNext} title="Semana siguiente">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-3 pt-0 space-y-3">
        <div className="overflow-x-auto">
          <div className="space-y-3 min-w-[420px]">
            {renderWeek(week1Days, 0)}
            {renderWeek(week2Days, 1)}
          </div>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded bg-emerald-500/20 border border-emerald-500/30" />
            Actividad completada
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded bg-primary/20 border border-primary/30" />
            Entrenamiento programado
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Schedule dialog (inline, no external modal lib) ───────────────────────────

function ScheduleDialog({
  workout,
  onClose,
}: {
  workout: GarminWorkoutOut;
  onClose: () => void;
}) {
  const [date, setDate] = useState(today());
  const schedule = useScheduleGarminWorkout();

  async function handleSchedule() {
    await schedule.mutateAsync({ workout_id: workout.workout_id, date });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card rounded-xl border shadow-xl w-full max-w-sm p-5 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-semibold">Programar entrenamiento</h3>
            <p className="text-sm text-muted-foreground mt-0.5">{workout.name}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <Label htmlFor="schedule-date">Fecha</Label>
          <Input
            id="schedule-date"
            type="date"
            min={today()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1"
          />
        </div>

        <p className="text-xs text-muted-foreground">
          El entrenamiento aparecerá en el calendario de Garmin Connect y se sincronizará
          automáticamente con tu dispositivo Garmin en la próxima conexión.
        </p>

        <div className="flex gap-2 justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            size="sm"
            onClick={handleSchedule}
            disabled={schedule.isPending || !date}
          >
            {schedule.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
            ) : (
              <CalendarDays className="h-3.5 w-3.5 mr-1.5" />
            )}
            {schedule.isPending ? "Programando…" : "Programar"}
          </Button>
        </div>

        {schedule.isError && (
          <p className="text-xs text-destructive">
            Error: {String((schedule.error as Error)?.message ?? "No se pudo programar el entrenamiento")}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Workout card (list item) ───────────────────────────────────────────────────

function WorkoutCard({
  workout,
  onSchedule,
  onDelete,
  onEdit,
  isDeleting,
}: {
  workout: GarminWorkoutOut;
  onSchedule: () => void;
  onDelete: () => void;
  onEdit: () => void;
  isDeleting: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 bg-card hover:bg-accent/20 transition-colors">
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">{workout.name}</p>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-[10px] bg-primary/10 text-primary rounded px-1.5 py-0.5 font-medium uppercase tracking-wide">
            {workout.sport_type || "cycling"}
          </span>
          {workout.estimated_duration_seconds && (
            <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
              <Clock className="h-2.5 w-2.5" />
              {fmtDuration(workout.estimated_duration_seconds)}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs px-2"
          onClick={onEdit}
          title="Editar entrenamiento"
        >
          <Pencil className="h-3.5 w-3.5 mr-1" />
          Editar
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs px-2"
          onClick={onSchedule}
          title="Programar en el calendario"
        >
          <CalendarDays className="h-3.5 w-3.5 mr-1" />
          Programar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
          onClick={onDelete}
          disabled={isDeleting}
          title="Eliminar de Garmin Connect"
        >
          {isDeleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function GarminWorkoutsPage() {
  const { data: workouts, isLoading, refetch, isFetching } = useGarminWorkouts();
  const { data: syncConfig } = useMySyncConfig();
  const [weekOffset, setWeekOffset] = useState(0);

  // Compute date range for the visible 2-week window to fetch activities
  const visibleDays = getWeekDays(weekOffset);
  const rangeStart = toIsoDate(visibleDays[0]);
  const rangeEnd = toIsoDate(visibleDays[13]);

  // Fetch activities only for the visible range
  const { data: activitiesResponse } = useMyActivities(1, 50, {
    startDate: rangeStart,
    endDate: rangeEnd,
  });
  const activities = activitiesResponse?.data ?? [];
  const lastUpdatedAt = useMemo(() => {
    const values = [syncConfig?.last_garmin_sync_at, syncConfig?.last_intervals_sync_at]
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(value).getTime())
      .filter((value) => Number.isFinite(value));
    if (values.length === 0) return null;
    return new Date(Math.max(...values)).toISOString();
  }, [syncConfig?.last_garmin_sync_at, syncConfig?.last_intervals_sync_at]);

  // Scheduled workouts: fetch enough days ahead to cover forward navigation
  const daysAhead = Math.max(14, (weekOffset + 3) * 7);
  const { data: scheduled = [] } = useScheduledWorkouts(daysAhead > 0 ? daysAhead : 14);

  const createWorkout = useCreateGarminWorkout();
  const updateWorkout = useUpdateGarminWorkout();
  const deleteWorkout = useDeleteGarminWorkout();
  const [scheduleTarget, setScheduleTarget] = useState<GarminWorkoutOut | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingWorkout, setEditingWorkout] = useState<GarminWorkoutOut | null>(null);

  async function handleCreate(workout: WorkoutIn) {
    try {
      const created = editingWorkout
        ? await updateWorkout.mutateAsync({ workoutId: editingWorkout.workout_id, body: workout })
        : await createWorkout.mutateAsync(workout);
      setCreateSuccess(created.name);
      setEditingWorkout(null);
      setShowBuilder(false);
    } catch (err) {
      // Error shown via createWorkout.error
    }
  }

  function handleEdit(workout: GarminWorkoutOut) {
    if (!workout.raw_payload) {
      window.alert("Este entrenamiento no tiene definición editable guardada. Solo se podrán editar los creados a partir de ahora.");
      return;
    }
    setEditingWorkout(workout);
    setCreateSuccess(null);
    setShowBuilder(true);
  }

  async function handleDelete(workoutId: string, name: string) {
    if (!window.confirm(`¿Eliminar "${name}" de Garmin Connect?`)) return;
    setDeleteId(workoutId);
    try {
      await deleteWorkout.mutateAsync(workoutId);
    } finally {
      setDeleteId(null);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Series Garmin"
        title="Series Garmin"
        description="Crea y programa series Garmin con el mismo lenguaje visual que Calendario, Peso y Sueño."
        chips={["Series Garmin", "Calendario", "Garmin", "Sync"]}
        actions={<div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            Ult. actualizacion: {fmtUpdatedDate(lastUpdatedAt)}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Recargar desde Garmin Connect"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button size="sm" onClick={() => { setEditingWorkout(null); setShowBuilder(true); setCreateSuccess(null); }}>
            <Plus className="h-4 w-4 mr-1.5" />
            Nuevo entrenamiento
          </Button>
        </div>}
      />

      {/* Weekly calendar */}
      <WeeklyCalendar
        workouts={scheduled}
        activities={activities}
        weekOffset={weekOffset}
        onPrev={() => setWeekOffset((o) => o - 1)}
        onNext={() => setWeekOffset((o) => o + 1)}
      />

      {/* Success banner */}
      {createSuccess && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 flex items-center justify-between">
          <span>
            Entrenamiento <strong>{createSuccess}</strong> creado en Garmin Connect.
            Puedes programarlo para una fecha y sincronizará automáticamente con tu dispositivo.
          </span>
          <button onClick={() => setCreateSuccess(null)} className="ml-3">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Create error */}
      {(createWorkout.isError || updateWorkout.isError) && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Error al guardar: {String(((updateWorkout.error ?? createWorkout.error) as Error)?.message ?? "Error desconocido")}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        {/* Workout list — left */}
        <div className="lg:col-span-3 space-y-3">
          <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center justify-between">
                Mis entrenamientos
                {workouts && (
                  <span className="text-xs font-normal text-muted-foreground">
                    {workouts.length} entrenamiento{workouts.length !== 1 ? "s" : ""}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0 space-y-2">
              {isLoading ? (
                <div className="py-8 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Cargando entrenamientos…
                </div>
              ) : !workouts || workouts.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  <p>Sin entrenamientos creados aún.</p>
                  <p className="mt-1">Crea uno con el botón "Nuevo entrenamiento".</p>
                </div>
              ) : (
                workouts.map((w) => (
                  <WorkoutCard
                    key={w.workout_id}
                    workout={w}
                    onEdit={() => handleEdit(w)}
                    onSchedule={() => setScheduleTarget(w)}
                    onDelete={() => handleDelete(w.workout_id, w.name)}
                    isDeleting={deleteId === w.workout_id}
                  />
                ))
              )}
            </CardContent>
          </Card>

          {/* Info box */}
          <div className="rounded-2xl border border-border/70 bg-background/80 p-4 text-xs text-muted-foreground space-y-1 shadow-sm">
            <p className="font-medium text-foreground text-sm">¿Cómo funciona?</p>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>Crea el entrenamiento con el constructor (calentamiento, series, recuperación, vuelta a la calma).</li>
              <li>Se sube automáticamente a <strong>Garmin Connect</strong>.</li>
              <li>Pulsa <strong>Programar</strong> para asignarlo a un día en el calendario.</li>
              <li>En la próxima sincronización, el entrenamiento aparecerá en tu dispositivo Garmin.</li>
            </ol>
          </div>
        </div>

        {/* Builder — right */}
        <div className="lg:col-span-2">
          {showBuilder ? (
            <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center justify-between">
                  Constructor de entrenamiento
                  <button
                    onClick={() => setShowBuilder(false)}
                    className="p-1 rounded hover:bg-accent"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <WorkoutBuilder
                  onSubmit={handleCreate}
                  isLoading={createWorkout.isPending || updateWorkout.isPending}
                  initialWorkout={editingWorkout?.raw_payload ?? null}
                  submitLabel={editingWorkout ? "Actualizar entrenamiento en Garmin Connect" : "Crear entrenamiento en Garmin Connect"}
                />
              </CardContent>
            </Card>
          ) : (
            <div
              className="rounded-2xl border-2 border-dashed border-border/70 bg-background/70 flex flex-col items-center justify-center p-8 cursor-pointer hover:border-primary/50 hover:bg-accent/10 transition-colors min-h-[200px] shadow-sm"
              onClick={() => setShowBuilder(true)}
            >
              <Plus className="h-8 w-8 text-muted-foreground mb-2" />
              <p className="text-sm font-medium">Nuevo entrenamiento</p>
              <p className="text-xs text-muted-foreground mt-1 text-center">
                Constructor visual de series con potencia, tiempo y distancia
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Schedule dialog */}
      {scheduleTarget && (
        <ScheduleDialog
          workout={scheduleTarget}
          onClose={() => setScheduleTarget(null)}
        />
      )}
    </div>
  );
}
