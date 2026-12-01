import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useScheduledWorkouts, useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import type { ScheduledWorkout, ActivityRecord } from "@/modules/integrations/types";
import {
  getSportCategory,
  activityTypeLabel,
  SPORT_BADGE_COLORS,
} from "@/modules/training/components/activityColors";

// ── Helpers ───────────────────────────────────────────────────────────────────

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

function toMonthInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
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
}: {
  totalKm: number;
  totalSecs: number;
  totalTss: number;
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
        "min-h-[72px] rounded-lg border px-1.5 py-1 flex flex-col justify-center items-end gap-0.5",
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
      {totalTss >= 1 && (
        <span className="text-[10px] tabular-nums text-muted-foreground">
          {Math.round(totalTss)} TSS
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
  onActivityClick: (id: number) => void;
  onScheduledClick: (workout: ScheduledWorkout) => void;
}

function DayCell({
  date,
  isCurrentMonth,
  isToday,
  activities,
  scheduled,
  onActivityClick,
  onScheduledClick,
}: DayCellProps) {
  const showScheduled = activities.length === 0 && scheduled.length > 0;

  return (
    <div
      className={[
        "rounded-lg border p-1.5 min-h-[72px] flex flex-col gap-0.5",
        isToday
          ? "border-primary bg-primary/5 dark:bg-primary/10"
          : "border-border bg-card",
        !isCurrentMonth ? "opacity-40" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Date number */}
      <span
        className={[
          "text-[11px] font-semibold leading-none self-end",
          isToday ? "text-primary" : "text-foreground/70",
        ].join(" ")}
      >
        {date.getDate()}
      </span>

      {/* Completed activities — clickable */}
      {activities.slice(0, 2).map((a, i) => (
        <button
          key={i}
          onClick={() => onActivityClick(a.id)}
          className={`w-full text-left truncate rounded-sm px-1 py-0.5 text-[10px] leading-tight transition-colors ${SPORT_BADGE_COLORS[getSportCategory(a.activity_type)]}`}
          title={a.name ?? activityTypeLabel(a.activity_type)}
        >
          {activityTypeLabel(a.activity_type)}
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
        </button>
      ))}
      {activities.length > 2 && (
        <span className="text-[9px] text-muted-foreground pl-0.5">
          +{activities.length - 2} más
        </span>
      )}

      {/* Scheduled (only when no completed activity that day) */}
      {showScheduled &&
        scheduled.slice(0, 2).map((w, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onScheduledClick(w)}
            className="w-full text-left truncate rounded-sm bg-amber-100 px-1 py-0.5 text-[10px] leading-tight text-amber-800 transition-colors hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-300 dark:hover:bg-amber-900/70"
            title={`${w.title} — ver detalle`}
          >
            {activityTypeLabel(w.activity_type)}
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

// ── Main widget ───────────────────────────────────────────────────────────────

interface CalendarioWidgetProps {
  isSyncing?: boolean;
}

export default function CalendarioWidget({ isSyncing = false }: CalendarioWidgetProps) {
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
  const [selectedScheduled, setSelectedScheduled] = useState<ScheduledWorkout | null>(null);

  const { weeks, startDate, endDate } = useMemo(
    () => buildCalendarGrid(viewDate, weeksToShow),
    [viewDate, weeksToShow],
  );

  const startIso = toIso(startDate);
  // endDate is exclusive (first day AFTER the last visible day)
  const lastVisible = new Date(endDate.getTime() - 86400000);
  const endIso = toIso(lastVisible);

  // Fetch activities for the visible range
  const { data: activitiesResp } = useTrainingActivities(null, 1, 300, {
    startDate: startIso,
    endDate: endIso,
  });
  const activities = activitiesResp?.data ?? [];

  // Fetch scheduled workouts: compute days from today to end of visible range
  const daysAhead = Math.max(7, Math.ceil((endDate.getTime() - today.getTime()) / 86400000));
  const { data: scheduled = [] } = useScheduledWorkouts(daysAhead);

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
    for (const w of scheduled) {
      if (!map.has(w.date)) map.set(w.date, []);
      map.get(w.date)!.push(w);
    }
    return map;
  }, [scheduled]);

  // Compute per-week totals for the summary column
  const weeklySummaries = useMemo(() => {
    return weeks.map((week) => {
      let totalKm = 0;
      let totalSecs = 0;
      let totalTss = 0;
      for (const date of week) {
        const iso = toIso(date);
        const acts = activityMap.get(iso) ?? [];
        for (const a of acts) {
          totalKm += (a.distance_meters ?? 0) / 1000;
          totalSecs += a.moving_time_seconds ?? 0;
          totalTss += a.training_load ?? 0;
        }
      }
      return { totalKm, totalSecs, totalTss };
    });
  }, [weeks, activityMap]);

  const currentMonthPrefix = `${viewDate.getFullYear()}-${String(viewDate.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = viewDate.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const monthInputValue = toMonthInputValue(viewDate);

  function prevMonth() {
    setViewDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  }
  function nextMonth() {
    setViewDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  }
  function handleMonthInputChange(value: string) {
    const [yearStr, monthStr] = value.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return;
    setViewDate(new Date(year, month - 1, 1));
  }
  function goToToday() {
    setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
  }

  const isCurrentMonth =
    viewDate.getFullYear() === today.getFullYear() &&
    viewDate.getMonth() === today.getMonth();

  return (
    <Card className="w-full">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Month navigation */}
          <div className="flex flex-wrap items-center gap-2">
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
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Ir a:</span>
              <input
                type="month"
                value={monthInputValue}
                onChange={(e) => handleMonthInputChange(e.target.value)}
                aria-label="Seleccionar mes y año"
                className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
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
                    onActivityClick={(id) => navigate(`/training/${id}`)}
                    onScheduledClick={setSelectedScheduled}
                  />
                );
              })}
              <WeekSummaryCell {...weeklySummaries[wi]} />
            </div>
          ))}
        </div>

        {/* Legend */}
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-blue-200 dark:bg-blue-900/60" />
            Ciclismo
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-green-200 dark:bg-green-900/60" />
            Carrera
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-purple-200 dark:bg-purple-900/60" />
            Fuerza
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-cyan-200 dark:bg-cyan-900/60" />
            Natación
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-orange-200 dark:bg-orange-900/60" />
            Otros
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-amber-200 dark:bg-amber-900/60" />
            Programado (Garmin)
          </div>
        </div>
      </CardContent>

      {selectedScheduled && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setSelectedScheduled(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-card p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                  Entrenamiento programado
                </p>
                <h3 className="text-base font-semibold">{selectedScheduled.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedScheduled(null)}
                className="text-muted-foreground hover:text-foreground text-sm"
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div>
                <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Fecha</dt>
                <dd className="font-medium">
                  {new Date(selectedScheduled.date + "T00:00:00").toLocaleDateString("es-ES", {
                    weekday: "long", day: "numeric", month: "long", year: "numeric",
                  })}
                </dd>
              </div>
              {selectedScheduled.activity_type && (
                <div>
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Tipo</dt>
                  <dd className="font-medium">{activityTypeLabel(selectedScheduled.activity_type)}</dd>
                </div>
              )}
              {selectedScheduled.duration_seconds ? (
                <div>
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Duración</dt>
                  <dd className="font-medium">{fmtDuration(selectedScheduled.duration_seconds)}</dd>
                </div>
              ) : null}
              {selectedScheduled.distance_meters ? (
                <div>
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Distancia</dt>
                  <dd className="font-medium">{fmtDist(selectedScheduled.distance_meters)}</dd>
                </div>
              ) : null}
              {selectedScheduled.workout_id && (
                <div>
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">ID Garmin</dt>
                  <dd className="font-medium tabular-nums">{selectedScheduled.workout_id}</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 flex justify-end gap-2">
              {selectedScheduled.workout_id && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedScheduled(null);
                    navigate("/workouts");
                  }}
                  className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent transition-colors"
                >
                  Abrir creador Garmin
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedScheduled(null)}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
