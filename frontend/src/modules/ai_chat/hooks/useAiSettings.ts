import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  AiProviderKey,
  AiKeyIn,
  AiKeyUpdate,
  MyAiAccess,
  AiGrant,
} from "@/modules/ai_chat/types";

// ── Athlete: own keys ─────────────────────────────────────────────────────────

export function useMyAiKeys() {
  return useQuery({
    queryKey: ["ai-settings-my-keys"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AiProviderKey[] }>("/ai-settings/my-keys");
      return data.data;
    },
  });
}

export function useCreateMyAiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: AiKeyIn) => {
      const { data } = await api.post<{ data: AiProviderKey }>("/ai-settings/my-keys", body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-my-keys"] });
    },
  });
}

export function useUpdateMyAiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: AiKeyUpdate & { id: number }) => {
      const { data } = await api.patch<{ data: AiProviderKey }>(
        `/ai-settings/my-keys/${id}`,
        body
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-my-keys"] });
    },
  });
}

export function useDeleteMyAiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/ai-settings/my-keys/${id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-my-keys"] });
    },
  });
}

// ── Athlete: granted platform access ──────────────────────────────────────────

export function useMyAiAccess() {
  return useQuery({
    queryKey: ["ai-settings-my-access"],
    queryFn: async () => {
      const { data } = await api.get<{ data: MyAiAccess[] }>("/ai-settings/my-access");
      return data.data;
    },
  });
}

// ── Admin: platform keys ───────────────────────────────────────────────────────

export function usePlatformAiKeys() {
  return useQuery({
    queryKey: ["ai-settings-platform-keys"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AiProviderKey[] }>("/ai-settings/platform-keys");
      return data.data;
    },
  });
}

export function useCreatePlatformAiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: AiKeyIn) => {
      const { data } = await api.post<{ data: AiProviderKey }>(
        "/ai-settings/platform-keys",
        body
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-platform-keys"] });
    },
  });
}

export function useUpdatePlatformAiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: AiKeyUpdate & { id: number }) => {
      const { data } = await api.patch<{ data: AiProviderKey }>(
        `/ai-settings/platform-keys/${id}`,
        body
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-platform-keys"] });
    },
  });
}

export function useDeletePlatformAiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/ai-settings/platform-keys/${id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-platform-keys"] });
      qc.invalidateQueries({ queryKey: ["ai-settings-grants"] });
    },
  });
}

// ── Admin: grants ─────────────────────────────────────────────────────────────

export function useAiGrants() {
  return useQuery({
    queryKey: ["ai-settings-grants"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AiGrant[] }>("/ai-settings/grants");
      return data.data;
    },
  });
}

export function useCreateAiGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { athlete_user_id: number; key_id: number }) => {
      const { data } = await api.post<{ data: AiGrant }>("/ai-settings/grants", body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-grants"] });
    },
  });
}

export function useRevokeAiGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (grantId: number) => {
      await api.delete(`/ai-settings/grants/${grantId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-settings-grants"] });
    },
  });
}
