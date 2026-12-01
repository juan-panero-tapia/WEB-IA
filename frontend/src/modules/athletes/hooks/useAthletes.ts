import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  AthleteListResponse,
  AthleteProfile,
  AthleteRole,
  CreateAthleteBody,
  FullProfile,
  UpdateAthleteBody,
  UpdateTrainingMetricsBody,
  UserPermission,
} from "../types";

export function useAthletes(search: string, page: number, perPage = 20) {
  return useQuery({
    queryKey: ["athletes", { search, page, perPage }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      params.set("page", String(page));
      params.set("per_page", String(perPage));
      const { data } = await api.get<AthleteListResponse>(`/athletes?${params}`);
      return data;
    },
  });
}

export function useAthlete(userId: number | null) {
  return useQuery({
    queryKey: ["athlete", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: AthleteProfile }>(`/athletes/${userId}`);
      return data.data;
    },
    enabled: userId !== null,
  });
}

export function useAthleteFullProfile(userId: number | null) {
  return useQuery({
    queryKey: ["athlete-full-profile", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: FullProfile }>(
        `/athletes/${userId}/full-profile`
      );
      return data.data;
    },
    enabled: userId !== null,
  });
}

export function useMyProfile() {
  return useQuery({
    queryKey: ["my-profile"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AthleteProfile }>("/athletes/me");
      return data.data;
    },
  });
}

export function useUpdateMyProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateAthleteBody) => {
      const { data } = await api.patch<{ data: AthleteProfile }>("/athletes/me", body);
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
    },
  });
}

export function useAthletePermissions(userId: number | null) {
  return useQuery({
    queryKey: ["athlete-permissions", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: UserPermission }>(`/athletes/${userId}/permissions`);
      return data.data;
    },
    enabled: userId !== null,
  });
}

export function useCreateAthlete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateAthleteBody) => {
      const { data } = await api.post<{ data: AthleteProfile }>("/athletes", body);
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
    },
  });
}

export function useUpdateAthlete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, body }: { userId: number; body: UpdateAthleteBody }) => {
      const { data } = await api.patch<{ data: AthleteProfile }>(`/athletes/${userId}`, body);
      return data.data;
    },
    onSuccess: (_, { userId }) => {
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
      queryClient.invalidateQueries({ queryKey: ["athlete", userId] });
      queryClient.invalidateQueries({ queryKey: ["athlete-full-profile", userId] });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
    },
  });
}

export function useUpdateTrainingMetrics() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, body }: { userId: number; body: UpdateTrainingMetricsBody }) => {
      const { data } = await api.patch<{ data: AthleteProfile }>(`/athletes/${userId}/training-metrics`, body);
      return data.data;
    },
    onSuccess: (_, { userId }) => {
      queryClient.invalidateQueries({ queryKey: ["athlete", userId] });
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      queryClient.invalidateQueries({ queryKey: ["coach-my-athletes"] });
    },
  });
}

export function useUpdateAthleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, role }: { userId: number; role: AthleteRole }) => {
      const { data } = await api.post<{ data: AthleteProfile }>(`/athletes/${userId}/role`, { role });
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
      queryClient.invalidateQueries({ queryKey: ["athlete"] });
      queryClient.invalidateQueries({ queryKey: ["coaches"] });
      queryClient.invalidateQueries({ queryKey: ["coach-athletes"] });
    },
  });
}

export function useSetAthleteActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, isActive }: { userId: number; isActive: boolean }) => {
      const endpoint = isActive ? "activate" : "deactivate";
      await api.post(`/athletes/${userId}/${endpoint}`);
    },
    onSuccess: (_, { userId }) => {
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
      queryClient.invalidateQueries({ queryKey: ["athlete", userId] });
    },
  });
}

export function useSetPermissions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userId,
      features,
    }: {
      userId: number;
      features: Record<string, boolean>;
    }) => {
      const { data } = await api.patch<{ data: UserPermission }>(
        `/athletes/${userId}/permissions`,
        { features }
      );
      return data.data;
    },
    onSuccess: (_, { userId }) => {
      queryClient.invalidateQueries({ queryKey: ["athlete-permissions", userId] });
    },
  });
}
export function useDeleteAthlete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: number) => {
      await api.delete(`/athletes/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
    },
  });
}

export function useApproveAthlete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: number) => {
      await api.post(`/athletes/${userId}/approve`);
    },
    onSuccess: (_, userId) => {
      queryClient.invalidateQueries({ queryKey: ["athletes"] });
      queryClient.invalidateQueries({ queryKey: ["athlete", userId] });
    },
  });
}

export function useResetAthletePassword() {
  return useMutation({
    mutationFn: async ({
      userId,
      newPassword,
      confirmPassword,
    }: {
      userId: number;
      newPassword: string;
      confirmPassword: string;
    }) => {
      await api.post(`/athletes/${userId}/reset-password`, {
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async ({
      currentPassword,
      newPassword,
      confirmPassword,
    }: {
      currentPassword: string;
      newPassword: string;
      confirmPassword: string;
    }) => {
      await api.post("/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
    },
  });
}
