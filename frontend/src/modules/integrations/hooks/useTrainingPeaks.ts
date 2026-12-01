import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";

const BASE = "/integrations/trainingpeaks";

export interface TrainingPeaksStatus {
  /** La app tiene TP_CLIENT_ID/TP_CLIENT_SECRET en el servidor. */
  configured: boolean;
  /** El usuario ha autorizado TrainingPeaks (hay tokens). */
  connected: boolean;
  expires_at: string | null;
  last_sync: string | null;
}

export type TrainingPeaksWorkoutType = "planned" | "completed";

export interface TrainingPeaksWorkout {
  id: number;
  date: string;
  /** Hora de inicio "HH:MM" si TrainingPeaks la envía. */
  start_time?: string | null;
  title: string | null;
  sport: string | null;
  duration_seconds: number | null;
  tss: number | null;
  zones: Record<string, unknown> | null;
  structure: Record<string, unknown> | null;
  workout_type: TrainingPeaksWorkoutType;
}

export interface TrainingPeaksSyncResult {
  planned: number;
  completed: number;
  updated: number;
}

function athleteParam(athleteId?: number | null) {
  return athleteId ? `?athlete_id=${athleteId}` : "";
}

export function useTrainingPeaksStatus(athleteId?: number | null) {
  return useQuery({
    queryKey: ["tp-status", athleteId ?? null],
    queryFn: async () => {
      const { data } = await api.get<{ data: TrainingPeaksStatus }>(
        `${BASE}${athleteParam(athleteId)}`
      );
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useTrainingPeaksAuthorize() {
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.get<{ data: { url: string } }>(`${BASE}/authorize`);
      return data.data.url;
    },
  });
}

export function useTrainingPeaksSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      daysBack = 30,
      daysAhead = 30,
      athleteId,
    }: { daysBack?: number; daysAhead?: number; athleteId?: number | null } = {}) => {
      const { data } = await api.post<{ data: TrainingPeaksSyncResult }>(
        `${BASE}/sync${athleteParam(athleteId)}`,
        { days_back: daysBack, days_ahead: daysAhead }
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tp-status"] });
      qc.invalidateQueries({ queryKey: ["tp-calendar"] });
    },
  });
}

export function useTrainingPeaksCalendar(
  start: string,
  end: string,
  athleteId?: number | null,
  enabled = true
) {
  return useQuery({
    queryKey: ["tp-calendar", start, end, athleteId ?? null],
    queryFn: async () => {
      const params = new URLSearchParams({ start, end });
      if (athleteId) params.set("athlete_id", String(athleteId));
      const { data } = await api.get<{ data: TrainingPeaksWorkout[] }>(
        `${BASE}/calendar?${params}`
      );
      return data.data ?? [];
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useTrainingPeaksDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (athleteId?: number | null) => {
      await api.delete(`${BASE}${athleteParam(athleteId)}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tp-status"] });
      qc.invalidateQueries({ queryKey: ["tp-calendar"] });
    },
  });
}
