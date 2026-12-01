import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { FormPoint, FormSummary, PowerCurvePoint, PowerCurveQuery } from "../types";

const BASE = "/form";

export function useFormSummary() {
  return useQuery({
    queryKey: ["form-summary"],
    queryFn: async () => {
      const { data } = await api.get<{ data: FormSummary }>(`${BASE}/summary`);
      return data.data;
    },
    staleTime: 2 * 60 * 1000,
  });
}

export function useFormTimeline(days?: number) {
  return useQuery({
    queryKey: ["form-timeline", { days }],
    queryFn: async () => {
      const url = days != null ? `${BASE}/timeline?days=${days}` : `${BASE}/timeline`;
      const { data } = await api.get<{ data: FormPoint[] }>(url);
      return data.data;
    },
    staleTime: 2 * 60 * 1000,
  });
}

export function useAthleteFormSummary(userId: number) {
  return useQuery({
    queryKey: ["athlete-form-summary", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: FormSummary }>(`${BASE}/${userId}/summary`);
      return data.data;
    },
  });
}

export function useAthleteFormTimeline(userId: number, days?: number) {
  return useQuery({
    queryKey: ["athlete-form-timeline", userId, { days }],
    queryFn: async () => {
      const url = days != null
        ? `${BASE}/${userId}/timeline?days=${days}`
        : `${BASE}/${userId}/timeline`;
      const { data } = await api.get<{ data: FormPoint[] }>(url);
      return data.data;
    },
  });
}

function buildPowerCurveUrl(basePath: string, query?: PowerCurveQuery) {
  const params = new URLSearchParams();
  if (query?.days != null) params.set("days", String(query.days));
  if (query?.offsetDays != null) params.set("offset_days", String(query.offsetDays));
  if (query?.activityId != null) params.set("activity_id", String(query.activityId));
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

interface PowerCurveHookOptions {
  enabled?: boolean;
}

export function usePowerCurve(query?: PowerCurveQuery, options?: PowerCurveHookOptions) {
  return useQuery({
    queryKey: ["power-curve", query ?? {}],
    queryFn: async () => {
      const { data } = await api.get<{ data: PowerCurvePoint[] }>(buildPowerCurveUrl(`${BASE}/power-curve`, query));
      return data.data;
    },
    staleTime: 10 * 60 * 1000,
    enabled: options?.enabled ?? true,
  });
}

export function useAthletePowerCurve(userId: number, query?: PowerCurveQuery, options?: PowerCurveHookOptions) {
  return useQuery({
    queryKey: ["athlete-power-curve", userId, query ?? {}],
    queryFn: async () => {
      const { data } = await api.get<{ data: PowerCurvePoint[] }>(buildPowerCurveUrl(`${BASE}/${userId}/power-curve`, query));
      return data.data;
    },
    enabled: (options?.enabled ?? true) && userId > 0,
  });
}

export function useScopedPowerCurve(userId: number | null | undefined, query?: PowerCurveQuery, options?: PowerCurveHookOptions) {
  const own = usePowerCurve(query, { enabled: !userId && (options?.enabled ?? true) });
  const athlete = useAthletePowerCurve(userId ?? 0, query, { enabled: !!userId && (options?.enabled ?? true) });
  return userId ? athlete : own;
}
