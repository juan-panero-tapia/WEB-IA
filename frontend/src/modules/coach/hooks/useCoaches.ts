import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  Coach,
  CoachAthlete,
  CoachAthleteListResponse,
  CoachListResponse,
  CreateCoachBody,
} from "../types";

export function useMyCoachAthletes(enabled = true) {
  return useQuery({
    queryKey: ["coach-my-athletes"],
    queryFn: async () => {
      const { data } = await api.get<CoachAthleteListResponse>("/coaches/me/athletes");
      return data.data;
    },
    enabled,
  });
}

export function useCoaches() {
  return useQuery({
    queryKey: ["coaches"],
    queryFn: async () => {
      const { data } = await api.get<CoachListResponse>("/coaches");
      return data.data;
    },
  });
}

export function useCoachAthletes(coachId: number | null) {
  return useQuery({
    queryKey: ["coach-athletes", coachId],
    queryFn: async () => {
      const { data } = await api.get<CoachAthleteListResponse>(`/coaches/${coachId}/athletes`);
      return data.data;
    },
    enabled: coachId != null,
  });
}

export function useCreateCoach() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateCoachBody) => {
      const { data } = await api.post<{ data: Coach }>("/coaches", body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coaches"] }),
  });
}

export function useSetCoachAthletes(coachId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (athleteIds: number[]) => {
      const { data } = await api.put<{ data: CoachAthlete[] }>(`/coaches/${coachId}/athletes`, {
        athlete_ids: athleteIds,
      });
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["coach-athletes", coachId] });
      qc.invalidateQueries({ queryKey: ["coaches"] });
    },
  });
}
