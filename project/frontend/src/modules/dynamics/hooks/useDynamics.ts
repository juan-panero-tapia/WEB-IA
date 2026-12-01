import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  ActivityEvaluationReport,
  Discipline,
  DynamicsSummary,
  PedalingDynamics,
  RecordBoard,
  RunningDynamics,
} from "../types";

const BASE = "/dynamics";

function scope(userId?: number | null) {
  return userId ? `${BASE}/${userId}` : BASE;
}

interface Options {
  enabled?: boolean;
}

function enabled(userId: number | null | undefined, options?: Options) {
  return (options?.enabled ?? true) && userId !== 0;
}

export function useDynamicsSummary(userId?: number | null, days = 90, options?: Options) {
  return useQuery({
    queryKey: ["dynamics-summary", userId ?? "me", days],
    queryFn: async () => {
      const { data } = await api.get<{ data: DynamicsSummary }>(
        `${scope(userId)}/summary?days=${days}`,
      );
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
    enabled: enabled(userId, options),
  });
}

export function useRecordBoard(
  userId?: number | null,
  discipline: Discipline = "cycling",
  days = 365,
  options?: Options,
) {
  return useQuery({
    queryKey: ["dynamics-records", userId ?? "me", discipline, days],
    queryFn: async () => {
      const { data } = await api.get<{ data: RecordBoard }>(
        `${scope(userId)}/records?discipline=${discipline}&days=${days}`,
      );
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
    enabled: enabled(userId, options),
  });
}

export function useActivityEvaluation(
  userId: number | null | undefined,
  activityId: number | null | undefined,
  options?: Options,
) {
  return useQuery({
    queryKey: ["dynamics-activity", userId ?? "me", activityId],
    queryFn: async () => {
      const { data } = await api.get<{ data: ActivityEvaluationReport }>(
        `${scope(userId)}/activity/${activityId}`,
      );
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
    enabled: (options?.enabled ?? true) && !!activityId,
  });
}

export function usePedaling(
  userId?: number | null,
  params?: { activityId?: number | null; days?: number },
  options?: Options,
) {
  const days = params?.days ?? 365;
  const activityId = params?.activityId ?? null;
  return useQuery({
    queryKey: ["dynamics-pedaling", userId ?? "me", activityId, days],
    queryFn: async () => {
      const search = new URLSearchParams({ days: String(days) });
      if (activityId) search.set("activity_id", String(activityId));
      const { data } = await api.get<{ data: PedalingDynamics }>(
        `${scope(userId)}/pedaling?${search.toString()}`,
      );
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
    enabled: enabled(userId, options),
  });
}

export function useRunningDynamics(
  userId?: number | null,
  params?: { activityId?: number | null; days?: number },
  options?: Options,
) {
  const days = params?.days ?? 365;
  const activityId = params?.activityId ?? null;
  return useQuery({
    queryKey: ["dynamics-running", userId ?? "me", activityId, days],
    queryFn: async () => {
      const search = new URLSearchParams({ days: String(days) });
      if (activityId) search.set("activity_id", String(activityId));
      const { data } = await api.get<{ data: RunningDynamics }>(
        `${scope(userId)}/running?${search.toString()}`,
      );
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
    enabled: enabled(userId, options),
  });
}

export function useRefreshEvaluations(userId?: number | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (activityIds?: number[]) => {
      await api.post(`${scope(userId)}/refresh`, activityIds ?? null);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dynamics-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dynamics-records"] });
      queryClient.invalidateQueries({ queryKey: ["dynamics-activity"] });
      queryClient.invalidateQueries({ queryKey: ["dynamics-pedaling"] });
      queryClient.invalidateQueries({ queryKey: ["dynamics-running"] });
    },
  });
}
