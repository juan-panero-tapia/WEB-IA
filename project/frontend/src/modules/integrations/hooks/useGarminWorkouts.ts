import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { GarminWorkoutOut, ScheduleWorkoutIn, WorkoutIn } from "../types";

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
