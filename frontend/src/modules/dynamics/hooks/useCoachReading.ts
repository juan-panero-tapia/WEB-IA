import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { CoachReading } from "../types";

function scope(userId?: number | null) {
  return userId ? `/dynamics/${userId}` : "/dynamics";
}

export function useCoachReading(
  userId: number | null | undefined,
  activityId: number | null | undefined,
  refreshToken = 0,
) {
  return useQuery({
    queryKey: ["coach-reading", userId ?? "me", activityId, refreshToken],
    queryFn: async () => {
      const suffix = refreshToken > 0 ? "?refresh=true" : "";
      const { data } = await api.get<{ data: CoachReading }>(
        `${scope(userId)}/activity/${activityId}/coach${suffix}`,
      );
      return data.data;
    },
    staleTime: 30 * 60 * 1000,
    retry: 1,
    enabled: !!activityId,
  });
}
