import { useState } from "react";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import ActivityList from "@/modules/training/components/ActivityList";

const PER_PAGE = 15;

export default function ActivitiesModule() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useTrainingActivities(null, page, PER_PAGE);
  const activities = data?.data ?? [];
  const total = data?.meta.total ?? 0;

  return (
    <ActivityList
      activities={activities}
      total={total}
      isLoading={isLoading}
      page={page}
      perPage={PER_PAGE}
      onPageChange={setPage}
      athleteUserId={null}
    />
  );
}
