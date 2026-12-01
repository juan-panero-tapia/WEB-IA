import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { PrescribedWorkout, WorkoutTemplate } from "../types";

const BASE = "/workout-templates";

/** Biblioteca: globales + propias, con filtro de categoría y búsqueda. */
export function useWorkoutTemplates(category?: string | null, search?: string) {
  return useQuery({
    queryKey: ["workout-templates", { category: category ?? null, search: search ?? "" }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (category) params.set("category", category);
      if (search?.trim()) params.set("search", search.trim());
      const qs = params.toString();
      const { data } = await api.get<{ data: WorkoutTemplate[] }>(
        `${BASE}${qs ? `?${qs}` : ""}`
      );
      return data.data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });
}

/** Crea el workout en Garmin, le pone TSS y lo programa en la fecha. */
export function usePrescribeWorkoutTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      templateId,
      date,
      athleteId,
    }: {
      templateId: number;
      date: string;
      athleteId?: number | null;
    }) => {
      const { data } = await api.post<{ data: PrescribedWorkout }>(
        `${BASE}/${templateId}/prescribe`,
        { date, athlete_id: athleteId ?? null }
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
