import { useState } from "react";
import {
  useAdminDeleteActivity,
  useDeleteActivity,
  useTrainingActivities,
} from "@/modules/integrations/hooks/useIntegrations";
import ActivityList from "@/modules/training/components/ActivityList";
import { type DateRange, rangeToStartDate } from "@/modules/training/components/DateRangeFilter";
import { useTrainingAthleteId, useTrainingReadOnly } from "@/modules/training/athleteContext";
import { useAuthStore } from "@/shared/auth.store";

const DEFAULT_PER_PAGE = 20;

/**
 * Lista de actividades como widget configurable de Entrenamiento.
 * Usa el atleta del contexto (vista admin) o los datos propios.
 */
export default function TrainingActivitiesWidget() {
  const athleteId = useTrainingAthleteId();
  const readOnly = useTrainingReadOnly();
  const role = useAuthStore((s) => s.user?.role);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const [range, setRange] = useState<DateRange>("90d");

  const startDate = rangeToStartDate(range);
  const { data, isLoading } = useTrainingActivities(athleteId, page, perPage, { startDate });

  const ownDelete = useDeleteActivity();
  const adminDelete = useAdminDeleteActivity(athleteId ?? 0);
  const deleteActivity = (id: number) =>
    athleteId ? adminDelete.mutateAsync(id) : ownDelete.mutateAsync(id);

  return (
    <ActivityList
      activities={data?.data ?? []}
      total={data?.meta.total ?? 0}
      isLoading={isLoading}
      page={page}
      perPage={perPage}
      onPageChange={setPage}
      athleteUserId={athleteId}
      range={range}
      onRangeChange={(value) => {
        setRange(value);
        setPage(1);
      }}
      perPageOptions={[15, 25, 50, 100]}
      onPerPageChange={setPerPage}
      onDeleteActivity={readOnly || (athleteId && role === "coach") ? undefined : deleteActivity}
    />
  );
}
