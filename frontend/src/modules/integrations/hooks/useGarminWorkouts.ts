import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { GarminWorkoutOut, ScheduleWorkoutIn, WorkoutDetail, WorkoutIn } from "../types";

const BASE = "/integrations";
const QKEY = "garmin-workouts";

// ── List ───────────────────────────────────────────────────────────────────────

export function useGarminWorkouts(start = 0, limit = 50) {
  return useQuery({
    queryKey: [QKEY, { start, limit }],
    queryFn: async () => {
      const { data } = await api.get<{ data: GarminWorkoutOut[] }>(
        `${BASE}/garmin-workouts?start=${start}&limit=${limit}`
      );
      return data.data ?? [];
    },
    staleTime: 2 * 60 * 1000,
  });
}

// ── Create ─────────────────────────────────────────────────────────────────────

export function useCreateGarminWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: WorkoutIn) => {
      const { data } = await api.post<{ data: GarminWorkoutOut }>(
        `${BASE}/garmin-workouts`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [QKEY] }),
  });
}

export function useUpdateGarminWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ workoutId, body }: { workoutId: string; body: WorkoutIn }) => {
      const { data } = await api.put<{ data: GarminWorkoutOut }>(
        `${BASE}/garmin-workouts/${workoutId}`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [QKEY] }),
  });
}

// ── Delete ─────────────────────────────────────────────────────────────────────

export function useDeleteGarminWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (workoutId: string) => {
      await api.delete(`${BASE}/garmin-workouts/${workoutId}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [QKEY] }),
  });
}

// ── Schedule ───────────────────────────────────────────────────────────────────

export function useScheduleGarminWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: ScheduleWorkoutIn) => {
      const { data } = await api.post<{ data: unknown }>(
        `${BASE}/garmin-workouts/schedule`,
        body
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled-workouts"] });
    },
  });
}

// ── Calendario único: detalle y TSS planificado ───────────────────────────────

function athleteQuery(athleteId?: number | null) {
  return athleteId ? `?athlete_id=${athleteId}` : "";
}

export function useWorkoutDetail(workoutId: string | null, athleteId?: number | null) {
  return useQuery({
    queryKey: ["garmin-workout-detail", workoutId, athleteId ?? null],
    enabled: !!workoutId,
    queryFn: async () => {
      const { data } = await api.get<{ data: WorkoutDetail }>(
        `${BASE}/garmin-workouts/${workoutId}${athleteQuery(athleteId)}`
      );
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useSetPlannedTss() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      workoutId,
      plannedTss,
      name,
      athleteId,
    }: {
      workoutId: string;
      plannedTss: number | null;
      name?: string;
      athleteId?: number | null;
    }) => {
      const { data } = await api.patch<{ data: GarminWorkoutOut }>(
        `${BASE}/garmin-workouts/${workoutId}${athleteQuery(athleteId)}`,
        { planned_tss: plannedTss, name }
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled-workouts"] });
      qc.invalidateQueries({ queryKey: ["garmin-workouts"] });
      qc.invalidateQueries({ queryKey: ["form-forecast"] });
    },
  });
}
