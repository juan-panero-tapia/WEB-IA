import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { SleepPoint, SleepSummary } from "../types";

const BASE = "/sleep";

export function useSleepSummary(enabled = true) {
  return useQuery({
    queryKey: ["sleep-summary"],
    queryFn: async () => {
      const { data } = await api.get<{ data: SleepSummary }>(`${BASE}/summary`);
      return data.data;
    },
    staleTime: 2 * 60 * 1000,
    enabled,
  });
}

export function useSleepTimeline(days?: number, enabled = true) {
  return useQuery({
    queryKey: ["sleep-timeline", { days }],
    queryFn: async () => {
      const url = days != null ? `${BASE}/timeline?days=${days}` : `${BASE}/timeline`;
      const { data } = await api.get<{ data: SleepPoint[] }>(url);
      return data.data;
    },
    staleTime: 2 * 60 * 1000,
    enabled,
  });
}

export function useAthleteSleepSummary(userId: number, enabled = true) {
  return useQuery({
    queryKey: ["athlete-sleep-summary", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: SleepSummary }>(`/sleep/${userId}/summary`);
      return data.data;
    },
    enabled: enabled && !!userId,
  });
}

export function useAthleteSleepTimeline(userId: number, days?: number, enabled = true) {
  return useQuery({
    queryKey: ["athlete-sleep-timeline", userId, { days }],
    queryFn: async () => {
      const url = days != null
        ? `${BASE}/${userId}/timeline?days=${days}`
        : `${BASE}/${userId}/timeline`;
      const { data } = await api.get<{ data: SleepPoint[] }>(url);
      return data.data;
    },
    enabled: enabled && !!userId,
  });
}

export function useSleepNight(dateStr: string) {
  return useQuery({
    queryKey: ["sleep-night", dateStr],
    queryFn: async () => {
      const { data } = await api.get<{ data: SleepPoint }>(`${BASE}/night/${dateStr}`);
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useAthleteSleepNight(userId: number, dateStr: string) {
  return useQuery({
    queryKey: ["athlete-sleep-night", userId, dateStr],
    queryFn: async () => {
      const { data } = await api.get<{ data: SleepPoint }>(`${BASE}/${userId}/night/${dateStr}`);
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}
