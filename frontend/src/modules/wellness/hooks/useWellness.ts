import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  PerformanceFactor,
  PerformanceFactorListResponse,
  TrainingComment,
  TrainingCommentListResponse,
  UserWellnessConfig,
  WellnessConfig,
  WellnessEntry,
  WellnessListResponse,
  WeightEntry,
  WeightListResponse,
} from "../types";

const BASE = "/wellness";

// ── Wellness config (global) ──────────────────────────────────────────────────

export function useWellnessConfig() {
  return useQuery({
    queryKey: ["wellness-config"],
    queryFn: async () => {
      const { data } = await api.get<{ data: WellnessConfig }>(`${BASE}/config`);
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateWellnessConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (fields: WellnessConfig["fields"]) => {
      const { data } = await api.put<{ data: WellnessConfig }>(`${BASE}/config`, { fields });
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wellness-config"] }),
  });
}

// ── User wellness config (personal override) ──────────────────────────────────

export function useMyWellnessConfig() {
  return useQuery({
    queryKey: ["my-survey-config"],
    queryFn: async () => {
      const { data } = await api.get<{ data: UserWellnessConfig | null }>(`${BASE}/my-config`);
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateMyWellnessConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (fields: WellnessConfig["fields"]) => {
      const { data } = await api.put<{ data: UserWellnessConfig }>(`${BASE}/my-config`, { fields });
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-survey-config"] }),
  });
}

export function useDeleteMyWellnessConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.delete(`${BASE}/my-config`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-survey-config"] }),
  });
}

// ── Weight entries ─────────────────────────────────────────────────────────────

export function useMyWeight(page = 1, perPage = 30) {
  return useQuery({
    queryKey: ["my-weight", { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<WeightListResponse>(
        `${BASE}/weight?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    staleTime: 60 * 1000,
  });
}

export function useLogWeight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      date: string;
      weight_kg: number;
      notes?: string | null;
      muscle_mass_kg?: number | null;
      water_percentage?: number | null;
      bone_mass_kg?: number | null;
      body_fat_percentage?: number | null;
      visceral_fat?: number | null;
      bmi?: number | null;
    }) => {
      const { data } = await api.post<{ data: WeightEntry }>(`${BASE}/weight`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-weight"], refetchType: "active" }),
  });
}

export function useDeleteWeight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (date: string) => {
      await api.delete(`${BASE}/weight/${date}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-weight"], refetchType: "active" }),
  });
}

// ── Wellness entries (survey responses) ───────────────────────────────────────

export function useTodayWellness() {
  return useQuery({
    queryKey: ["wellness-today"],
    queryFn: async () => {
      const { data } = await api.get<{ data: WellnessEntry | null }>(`${BASE}/entries/today`);
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useMyWellness(page = 1, perPage = 30, enabled = true) {
  return useQuery({
    queryKey: ["my-wellness", { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<WellnessListResponse>(
        `${BASE}/entries?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    staleTime: 60 * 1000,
    enabled,
  });
}

export function useSubmitWellness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      date: string;
      values: Record<string, number | boolean | string>;
      notes?: string | null;
    }) => {
      const { data } = await api.post<{ data: WellnessEntry }>(`${BASE}/entries`, body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wellness-today"] });
      qc.invalidateQueries({ queryKey: ["my-wellness"] });
    },
  });
}

export function useDeleteWellness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (date: string) => {
      await api.delete(`${BASE}/entries/${date}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wellness-today"] });
      qc.invalidateQueries({ queryKey: ["my-wellness"] });
    },
  });
}

// ── Admin per-athlete ──────────────────────────────────────────────────────────

export function useAthleteWeight(userId: number, page = 1, perPage = 30, enabled = true) {
  return useQuery({
    queryKey: ["athlete-weight", userId, { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<WeightListResponse>(
        `${BASE}/${userId}/weight?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    enabled: enabled && !!userId,
  });
}

export function useAthleteWellness(userId: number, page = 1, perPage = 30, enabled = true) {
  return useQuery({
    queryKey: ["athlete-wellness", userId, { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<WellnessListResponse>(
        `${BASE}/${userId}/entries?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    enabled: enabled && !!userId,
  });
}

// ── Training comments ──────────────────────────────────────────────────────────

export function useMyTrainingComments(page = 1, perPage = 10, enabled = true) {
  return useQuery({
    queryKey: ["my-training-comments", { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<TrainingCommentListResponse>(
        `${BASE}/training-comments?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    staleTime: 60 * 1000,
    enabled,
  });
}

export function useCreateTrainingComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { activity_id: number | null; comment: string; sensation: string }) => {
      const { data } = await api.post<{ data: TrainingComment }>(`${BASE}/training-comments`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-training-comments"] }),
  });
}

export function useDeleteTrainingComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/training-comments/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-training-comments"] }),
  });
}

export function useAthleteTrainingComments(userId: number, page = 1, perPage = 10, enabled = true) {
  return useQuery({
    queryKey: ["athlete-training-comments", userId, { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<TrainingCommentListResponse>(
        `${BASE}/${userId}/training-comments?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    enabled: enabled && !!userId,
  });
}

// ── Performance factors ────────────────────────────────────────────────────────

export function useMyPerformanceFactors(page = 1, perPage = 10, enabled = true) {
  return useQuery({
    queryKey: ["my-performance-factors", { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<PerformanceFactorListResponse>(
        `${BASE}/performance-factors?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    staleTime: 60 * 1000,
    enabled,
  });
}

export function useCreatePerformanceFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      date: string; title: string; category: string; impact: string; notes?: string | null;
    }) => {
      const { data } = await api.post<{ data: PerformanceFactor }>(`${BASE}/performance-factors`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-performance-factors"] }),
  });
}

export function useDeletePerformanceFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/performance-factors/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-performance-factors"] }),
  });
}

export function useAthletePerformanceFactors(userId: number, page = 1, perPage = 10, enabled = true) {
  return useQuery({
    queryKey: ["athlete-performance-factors", userId, { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<PerformanceFactorListResponse>(
        `${BASE}/${userId}/performance-factors?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    enabled: enabled && !!userId,
  });
}
