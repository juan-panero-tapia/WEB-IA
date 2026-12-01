import { useMemo, useState } from "react";
import {
  useAdminDeleteActivity,
  useDeleteActivity,
  useTrainingActivities,
  useYearlyProgress,
} from "@/modules/integrations/hooks/useIntegrations";
import ActivityList from "@/modules/training/components/ActivityList";
import { type DateRange, rangeToStartDate } from "@/modules/training/components/DateRangeFilter";
import { useTrainingAthleteId, useTrainingReadOnly } from "@/modules/training/athleteContext";

function monthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

function monthLabel(ym: string): string {
  const [year, month] = ym.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
  });
}

function monthBounds(ym: string): { startDate: string; endDate: string } {
  const [year, month] = ym.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(lastDay).padStart(2, "0")}`,
  };
}

export default function ActivitiesModule() {
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [range, setRange] = useState<DateRange>("all");
  const athleteId = useTrainingAthleteId();
  const readOnly = useTrainingReadOnly();
  const ownDelete = useDeleteActivity();
  const adminDelete = useAdminDeleteActivity(athleteId ?? 0);

  // Con "Todas" se pagina por mes; en el resto de rangos, por número de actividades.
  // La paginación mensual usa el histórico propio, así que en vista de atleta se
  // usa paginación normal.
  const monthly = range === "all" && !athleteId;

  // Meses con actividad: se derivan del histórico diario (consulta cacheada).
  const { data: yearly, isLoading: isLoadingMonths } = useYearlyProgress();
  const months = useMemo(() => {
    const keys = new Set<string>();
    for (const row of yearly ?? []) {
      const day = new Date(Date.UTC(row.year, 0, row.day));
      keys.add(monthKey(day.getUTCFullYear(), day.getUTCMonth()));
    }
    return Array.from(keys).sort().reverse();
  }, [yearly]);

  const monthIndex = Math.min(Math.max(1, page), Math.max(months.length, 1));
  const currentMonth = monthly ? months[monthIndex - 1] : undefined;
  const bounds = currentMonth ? monthBounds(currentMonth) : undefined;

  const listQuery = useTrainingActivities(athleteId, monthly ? 1 : page, monthly ? 500 : perPage, {
    startDate: monthly ? bounds?.startDate : rangeToStartDate(range),
    endDate: monthly ? bounds?.endDate : undefined,
    enabled: !monthly || !!bounds,
  });

  const activities = listQuery.data?.data ?? [];
  const total = listQuery.data?.meta.total ?? 0;
  const isLoading = listQuery.isLoading || (monthly && isLoadingMonths);

  return (
    <ActivityList
      activities={activities}
      total={total}
      isLoading={isLoading}
      page={monthly ? monthIndex : page}
      perPage={monthly ? Math.max(activities.length, 1) : perPage}
      onPageChange={setPage}
      athleteUserId={athleteId}
      range={range}
      onRangeChange={(value) => {
        setRange(value);
        setPage(1);
      }}
      perPageOptions={[15, 25, 50, 100]}
      onPerPageChange={monthly ? undefined : setPerPage}
      totalPagesOverride={monthly ? months.length : undefined}
      pageInfo={monthly && currentMonth ? monthLabel(currentMonth) : undefined}
      showPerPage={!monthly}
      onDeleteActivity={
        readOnly
          ? undefined
          : (id) => (athleteId ? adminDelete.mutateAsync(id) : ownDelete.mutateAsync(id))
      }
    />
  );
}
