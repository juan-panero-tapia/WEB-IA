import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useScheduledWorkouts, useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import {
  useTrainingPeaksCalendar,
  useTrainingPeaksStatus,
  type TrainingPeaksWorkout,
} from "@/modules/integrations/hooks/useTrainingPeaks";
import { useSetPlannedTss } from "@/modules/integrations/hooks/useGarminWorkouts";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import type { ScheduledWorkout, ActivityRecord } from "@/modules/integrations/types";
import { activityTypeColor, activityTypeLabel } from "@/modules/training/utils/activityTypeUtils";

function fmtDuration(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h${m > 0 ? m.toString().padStart(2, "0") : ""}`;
  return `${m}m`;
}

function fmtDist(meters: number | null | undefined): string {
  if (!meters || meters < 500) return "";
  return `${(meters / 1000).toFixed(0)} km`;
}

function toIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Build a calendar grid: weeksToShow rows of 7 days each, starting from the
// Monday of the week that contains the first day of viewDate's month.
function buildCalendarGrid(viewDate: Date, weeksToShow: number) {
  const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
  // Monday = 0 … Sunday = 6
  const dayOfWeek = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(firstDay);
  startDate.setDate(startDate.getDate() - dayOfWeek);

  const weeks: Date[][] = [];
  const current = new Date(startDate);

  for (let w = 0; w < weeksToShow; w++) {
    const week: Date[] = [];
    for (let d = 0; d < 7; d++) {
      week.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    weeks.push(week);
  }

  return { weeks, startDate, endDate: new Date(current) };
}

const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const WEEKS_OPTIONS = [4, 6, 8, 12];

// ── Sync badge ────────────────────────────────────────────────────────────────

function SyncBadge({ isSyncing }: { isSyncing: boolean }) {
  if (!isSyncing) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
      <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-500" />
      Sincronizando…
    </span>
  );
}

// ── Weekly summary cell ───────────────────────────────────────────────────────

function WeekSummaryCell({
  totalKm,
  totalSecs,
  totalTss,
  plannedTss = 0,
}: {
  totalKm: number;
  totalSecs: number;
  totalTss: number;
  plannedTss?: number;
}) {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const dur =
    h > 0
      ? `${h}h${m > 0 ? String(m).padStart(2, "0") : ""}`
      : m > 0
        ? `${m}m`
        : "";
  const hasData = totalKm >= 0.5 || totalSecs > 60 || totalTss > 0;

  return (
    <div
      className={[
        "h-[104px] lg:h-[124px] overflow-hidden rounded-lg border px-1.5 py-1 flex flex-col justify-center items-end gap-0.5",
        hasData
          ? "border-border/50 bg-muted/20"
          : "border-dashed border-border/20",
      ].join(" ")}
    >
      {totalKm >= 0.5 && (
        <span className="text-[10px] font-semibold tabular-nums text-foreground/80">
          {totalKm.toFixed(0)} km
        </span>
      )}
      {dur && (
        <span className="text-[10px] tabular-nums text-muted-foreground">{dur}</span>
      )}
      {(totalTss >= 1 || plannedTss >= 1) && (
        <span className="text-[10px] tabular-nums text-muted-foreground">
          {Math.round(totalTss)} TSS
          {plannedTss >= 1 && (
            <span className="opacity-70"> / {Math.round(plannedTss)}</span>
          )}
        </span>
      )}
    </div>
  );
}

// ── Day cell ──────────────────────────────────────────────────────────────────

interface DayCellProps {
  date: Date;
  isCurrentMonth: boolean;
  isToday: boolean;
  activities: ActivityRecord[];
  scheduled: ScheduledWorkout[];
  /** Workouts importados de TrainingPeaks para este día. */
  tpWorkouts?: TrainingPeaksWorkout[];
  onActivityClick: (id: number) => void;
  onScheduledClick?: (workout: ScheduledWorkout) => void;
  onTpClick?: (workout: TrainingPeaksWorkout) => void;
  /** Muestra lo programado aunque ese día ya tenga actividades hechas. */
  showScheduledAlongside?: boolean;
  /** Permite editar el TSS planificado en línea. */
  editableTss?: boolean;
  /** Suelta una sesión de la biblioteca en este día. */
  onTemplateDrop?: (templateId: number, dateIso: string) => void;
}

function DayCell({
  date,
  isCurrentMonth,
  isToday,
  activities,
  scheduled,
  tpWorkouts = [],
  onActivityClick,
  onScheduledClick,
  onTpClick,
  showScheduledAlongside = false,
  editableTss = false,
  onTemplateDrop,
}: DayCellProps) {
  const [dragOver, setDragOver] = useState(false);
  const showScheduled =
    scheduled.length > 0 && (showScheduledAlongside || activities.length === 0);
  const droppable = !!onTemplateDrop;

  return (
    <div
      onDragOver={
        droppable
          ? (e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              if (!dragOver) setDragOver(true);
            }
          : undefined
      }
      onDragLeave={
        droppable
          ? (e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
            }
          : undefined
      }
      onDrop={
        droppable
          ? (e) => {
              e.preventDefault();
              setDragOver(false);
              const raw =
                e.dataTransfer.getData("application/x-workout-template") ||
                e.dataTransfer.getData("text/plain");
              const id = Number(raw);
              if (Number.isFinite(id) && id > 0) onTemplateDrop!(id, toIso(date));
            }
          : undefined
      }
      className={[
        "rounded-lg border p-1.5 h-[104px] lg:h-[124px] overflow-hidden flex flex-col gap-0.5 transition-colors",
        dragOver
          ? "border-primary bg-primary/10 ring-2 ring-primary/40"
          : isToday
            ? "border-primary bg-primary/5 dark:bg-primary/10"
            : "border-border bg-card",
        !isCurrentMonth ? "opacity-40" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Cabecera del día al estilo TrainingPeaks: día de la semana + número */}
      <div className="flex items-center justify-between leading-none">
        <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
          {date.toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "")}
        </span>
        <span
          className={[
            "flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold",
            isToday ? "bg-primary text-primary-foreground" : "text-foreground/70",
          ].join(" ")}
        >
          {date.getDate()}
        </span>
      </div>

      {/* Completed activities — clickable */}
      {activities.slice(0, 2).map((a, i) => {
        const c = activityTypeColor(a.activity_type);
        return (
          <button
            key={i}
            onClick={() => onActivityClick(a.id)}
            className={`w-full text-left truncate rounded-sm ${c.bg} ${c.text} px-1 py-0.5 text-[10px] leading-tight hover:brightness-95 transition-[filter]`}
            title={a.name ?? activityTypeLabel(a.activity_type)}
          >
            {a.name?.trim() || activityTypeLabel(a.activity_type)}
            {fmtDuration(a.moving_time_seconds) && (
              <span className="ml-0.5 font-normal opacity-80">
                {fmtDuration(a.moving_time_seconds)}
              </span>
            )}
            {!fmtDuration(a.moving_time_seconds) && fmtDist(a.distance_meters) && (
              <span className="ml-0.5 font-normal opacity-80">
                {fmtDist(a.distance_meters)}
              </span>
            )}
            {a.training_load != null && a.training_load > 0 && (
              <span className="ml-0.5 font-semibold opacity-90">
                {Math.round(a.training_load)} TSS
              </span>
            )}
          </button>
        );
      })}
      {activities.length > 2 && (
        <span className="text-[9px] text-muted-foreground pl-0.5">
          +{activities.length - 2} más
        </span>
      )}

      {/* Scheduled (Garmin calendar) */}
      {showScheduled &&
        scheduled.slice(0, 3).map((w, i) => {
          const c = activityTypeColor(w.activity_type);
          return (
            <div
              key={i}
              className={`rounded-sm ${c.bg} ${c.text} px-1 py-0.5 text-[10px] leading-tight`}
              title={w.title}
            >
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onScheduledClick?.(w)}
                  className="min-w-0 flex-1 truncate text-left hover:underline"
                >
                  {w.title && w.title !== "Entrenamiento"
                    ? w.title
                    : activityTypeLabel(w.activity_type)}
                  {fmtDuration(w.duration_seconds) && (
                    <span className="ml-0.5 font-normal opacity-80">
                      {fmtDuration(w.duration_seconds)}
                    </span>
                  )}
                </button>
                {editableTss && w.workout_id && <TssBadge workout={w} />}
              </div>
            </div>
          );
        })}

      {/* TrainingPeaks (planificados y completados) */}
      {tpWorkouts.slice(0, 2).map((w) => (
        <button
          key={w.id}
          type="button"
          onClick={() => onTpClick?.(w)}
          title={w.title ?? "TrainingPeaks"}
          className="w-full truncate rounded-sm border border-violet-200 bg-violet-100 px-1 py-0.5 text-left text-[10px] leading-tight text-violet-900 hover:brightness-95 transition-[filter]"
        >
          <span className="mr-0.5 rounded bg-violet-600 px-0.5 text-[8px] font-bold text-white">
            TP
          </span>
          {w.workout_type === "completed" ? "✓ " : ""}
          {w.title?.trim() || w.sport || "Entrenamiento"}
          {fmtDuration(w.duration_seconds) && (
            <span className="ml-0.5 font-normal opacity-80">
              {fmtDuration(w.duration_seconds)}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// ── Inline planned-TSS editor ─────────────────────────────────────────────────

function TssBadge({ workout }: { workout: ScheduledWorkout }) {
  const setTss = useSetPlannedTss();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  function startEditing() {
    setDraft(workout.planned_tss != null ? String(Math.round(workout.planned_tss)) : "");
    setEditing(true);
  }

  function commit() {
    const trimmed = draft.trim();
    const next = trimmed === "" ? null : Number(trimmed);
    setEditing(false);
    if (next !== null && (!Number.isFinite(next) || next < 0)) return;
    if (next === (workout.planned_tss ?? null)) return;
    if (!workout.workout_id) return;
    setTss.mutate({
      workoutId: workout.workout_id,
      plannedTss: next,
      name: workout.title,
    });
  }

  if (editing) {
    return (
      <input
        autoFocus
        type="number"
        min={0}
        step={1}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-11 shrink-0 rounded-sm border border-current/30 bg-background/80 px-0.5 text-[9px] tabular-nums outline-none"
        aria-label="TSS planificado"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        startEditing();
      }}
      className="shrink-0 rounded-sm bg-background/70 px-1 text-[9px] font-semibold tabular-nums hover:bg-background"
      title="TSS planificado — clic para editar"
    >
      {setTss.isPending
        ? "…"
        : workout.planned_tss != null
          ? `${Math.round(workout.planned_tss)}`
          : "+TSS"}
    </button>
  );
}

// ── TrainingPeaks workout dialog ─────────────────────────────────────────────

function formatDetailValue(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function TrainingPeaksWorkoutDialog({
  workout,
  onClose,
}: {
  workout: TrainingPeaksWorkout;
  onClose: () => void;
}) {
  const zones = workout.zones;
  const structure = workout.structure;
  const dateLabel = new Date(`${workout.date}T00:00:00`).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del entrenamiento de TrainingPeaks"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <span className="mb-1 inline-flex items-center rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              TP · {workout.workout_type === "planned" ? "Planificado" : "Completado"}
            </span>
            <h3 className="text-lg font-semibold leading-tight">
              {workout.title?.trim() || "Entrenamiento"}
            </h3>
            <p className="text-sm capitalize text-muted-foreground">
              {dateLabel}
              {workout.start_time ? ` · ${workout.start_time}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-2 text-sm">
          <div className="rounded border border-border/60 bg-muted/30 px-2 py-1.5">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Deporte</p>
            <p>{workout.sport || "—"}</p>
          </div>
          <div className="rounded border border-border/60 bg-muted/30 px-2 py-1.5">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Duración</p>
            <p>{fmtDuration(workout.duration_seconds) || "—"}</p>
          </div>
          <div className="rounded border border-border/60 bg-muted/30 px-2 py-1.5">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">TSS</p>
            <p className="font-semibold tabular-nums">
              {workout.tss != null ? Math.round(workout.tss) : "—"}
            </p>
          </div>
        </div>

        <div className="mb-4">
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Zonas
          </h4>
          {zones && Object.keys(zones).length > 0 ? (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm">
              {Object.entries(zones).map(([key, value]) => (
                <li key={key} className="flex justify-between gap-2 border-b border-border/40 py-0.5">
                  <span className="text-muted-foreground">{key}</span>
                  <span className="tabular-nums">{formatDetailValue(value)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Sin datos de zonas.</p>
          )}
        </div>

        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Estructura por series
          </h4>
          {structure && Object.keys(structure).length > 0 ? (
            <pre className="max-h-56 overflow-auto rounded border border-border/60 bg-muted/30 p-2 text-xs">
              {JSON.stringify(structure, null, 2)}
            </pre>
          ) : (
            <p className="text-sm text-muted-foreground">Sin estructura detallada.</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main widget ───────────────────────────────────────────────────────────────

interface CalendarioWidgetProps {
  isSyncing?: boolean;
  /** Calendario de planificación: muestra pasado + futuro y permite editar. */
  planningMode?: boolean;
  onScheduledClick?: (workout: ScheduledWorkout) => void;
  /** Soltar una plantilla de la biblioteca en un día. */
  onTemplateDrop?: (templateId: number, dateIso: string) => void;
}

export default function CalendarioWidget({
  isSyncing = false,
  planningMode = false,
  onScheduledClick,
  onTemplateDrop,
}: CalendarioWidgetProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const today = new Date();
  const todayIso = toIso(today);

  const [viewDate, setViewDate] = useState<Date>(() => {
    const dateParam = searchParams.get("date");
    if (dateParam) {
      const d = new Date(dateParam + "T00:00:00");
      if (!isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), 1);
    }
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [weeksToShow, setWeeksToShow] = useState(6);
  const [tpSelected, setTpSelected] = useState<TrainingPeaksWorkout | null>(null);

  const { weeks, startDate, endDate } = useMemo(
    () => buildCalendarGrid(viewDate, weeksToShow),
    [viewDate, weeksToShow],
  );

  const startIso = toIso(startDate);
  // endDate is exclusive (first day AFTER the last visible day)
  const lastVisible = new Date(endDate.getTime() - 86400000);
  const endIso = toIso(lastVisible);

  const athleteId = useTrainingAthleteId();
  // Fetch activities for the visible range
  const { data: activitiesResp } = useTrainingActivities(athleteId, 1, 300, {
    startDate: startIso,
    endDate: endIso,
  });
  const activities = activitiesResp?.data ?? [];

  // Fetch scheduled workouts: compute days from today to end of visible range
  const daysAhead = Math.max(7, Math.ceil((endDate.getTime() - today.getTime()) / 86400000));
  const { data: scheduled = [] } = useScheduledWorkouts(daysAhead, athleteId);
  const scopedScheduled = scheduled;

  // TrainingPeaks: solo se consulta si el usuario tiene la integración conectada.
  const { data: tpStatus } = useTrainingPeaksStatus(athleteId);
  const { data: tpWorkouts = [] } = useTrainingPeaksCalendar(
    startIso,
    endIso,
    athleteId,
    !!tpStatus?.connected,
  );

  // Build lookup maps: date string → items
  const activityMap = useMemo(() => {
    const map = new Map<string, ActivityRecord[]>();
    for (const a of activities) {
      if (!map.has(a.date)) map.set(a.date, []);
      map.get(a.date)!.push(a);
    }
    return map;
  }, [activities]);

  const scheduledMap = useMemo(() => {
    const map = new Map<string, ScheduledWorkout[]>();
    for (const w of scopedScheduled) {
      if (!map.has(w.date)) map.set(w.date, []);
      map.get(w.date)!.push(w);
    }
    return map;
  }, [scopedScheduled]);

  const tpMap = useMemo(() => {
    const map = new Map<string, TrainingPeaksWorkout[]>();
    for (const w of tpWorkouts) {
      if (!map.has(w.date)) map.set(w.date, []);
      map.get(w.date)!.push(w);
    }
    return map;
  }, [tpWorkouts]);

  // Compute per-week totals for the summary column
  const weeklySummaries = useMemo(() => {
    return weeks.map((week) => {
      let totalKm = 0;
      let totalSecs = 0;
      let totalTss = 0;
      let plannedTss = 0;
      for (const date of week) {
        const iso = toIso(date);
        const acts = activityMap.get(iso) ?? [];
        for (const a of acts) {
          totalKm += (a.distance_meters ?? 0) / 1000;
          totalSecs += a.moving_time_seconds ?? 0;
          totalTss += a.training_load ?? 0;
        }
        for (const w of scheduledMap.get(iso) ?? []) {
          plannedTss += w.planned_tss ?? 0;
        }
        for (const w of tpMap.get(iso) ?? []) {
          if (w.workout_type === "planned") plannedTss += w.tss ?? 0;
        }
      }
      return { totalKm, totalSecs, totalTss, plannedTss };
    });
  }, [weeks, activityMap, scheduledMap, tpMap]);

  const currentMonthPrefix = `${viewDate.getFullYear()}-${String(viewDate.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = viewDate.toLocaleDateString("es-ES", { month: "long", year: "numeric" });

  function prevMonth() {
    setViewDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  }
  function nextMonth() {
    setViewDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  }
  function goToToday() {
    setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
  }

  const isCurrentMonth =
    viewDate.getFullYear() === today.getFullYear() &&
    viewDate.getMonth() === today.getMonth();

  return (
    <Card className="w-full max-w-none">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Month navigation */}
          <div className="flex items-center gap-1">
            <button
              onClick={prevMonth}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <CardTitle className="min-w-[160px] text-center capitalize text-base">
              {monthLabel}
            </CardTitle>
            <button
              onClick={nextMonth}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {!isCurrentMonth && (
              <button
                onClick={goToToday}
                className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent transition-colors"
              >
                Hoy
              </button>
            )}
            <SyncBadge isSyncing={isSyncing} />
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Semanas:</span>
              <select
                value={weeksToShow}
                onChange={(e) => setWeeksToShow(Number(e.target.value))}
                className="rounded border border-input bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {WEEKS_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {/* Day-of-week headers + "Sem" column */}
        <div className="mb-1 grid grid-cols-[repeat(7,1fr)_72px] gap-1">
          {DAY_NAMES.map((d) => (
            <div
              key={d}
              className="py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {d}
            </div>
          ))}
          <div className="py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Sem
          </div>
        </div>

        {/* Calendar grid — 7 day cells + 1 weekly summary */}
        <div className="space-y-1">
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-cols-[repeat(7,1fr)_72px] gap-1">
              {week.map((date, di) => {
                const iso = toIso(date);
                return (
                  <DayCell
                    key={di}
                    date={date}
                    isCurrentMonth={iso.startsWith(currentMonthPrefix)}
                    isToday={iso === todayIso}
                    activities={activityMap.get(iso) ?? []}
                    scheduled={scheduledMap.get(iso) ?? []}
                    tpWorkouts={tpMap.get(iso) ?? []}
                    onActivityClick={(id) => navigate(`/training/${id}`)}
                    onScheduledClick={onScheduledClick}
                    onTpClick={setTpSelected}
                    showScheduledAlongside={planningMode}
                    editableTss={planningMode}
                    onTemplateDrop={onTemplateDrop}
                  />
                );
              })}
              <WeekSummaryCell {...weeklySummaries[wi]} />
            </div>
          ))}
        </div>

        {/* Legend */}
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {(() => {
            const seen = new Set<string>();
            const items = [...activities, ...scheduled];
            return items.flatMap((item) => {
              const t = 'activity_type' in item ? item.activity_type : undefined;
              if (!t || seen.has(t)) return [];
              seen.add(t);
              const c = activityTypeColor(t);
              return (
                <span key={t} className="flex items-center gap-1">
                  <span className={`inline-block w-2.5 h-2.5 rounded-sm ${c.dot}`} />
                  {activityTypeLabel(t)}
                </span>
              );
            });
          })()}
          {tpWorkouts.length > 0 && (
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-violet-500" />
              TrainingPeaks
            </span>
          )}
        </div>
      </CardContent>

      {tpSelected && (
        <TrainingPeaksWorkoutDialog workout={tpSelected} onClose={() => setTpSelected(null)} />
      )}
    </Card>
  );
}
