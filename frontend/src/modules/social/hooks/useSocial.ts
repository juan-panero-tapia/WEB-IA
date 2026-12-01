import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { SocialPost, SocialPostInput, SocialPostUpdateInput } from "../types";

const BASE = "/social";
const KEY = ["social-posts"];

export function useSocialPosts(status?: string) {
  return useQuery({
    queryKey: [...KEY, status ?? "all"],
    queryFn: async () => {
      const { data } = await api.get<{ data: SocialPost[] }>(`${BASE}/posts`, {
        params: status ? { status } : undefined,
      });
      return data.data;
    },
    refetchInterval: 60_000,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
}

export function useCreateSocialPost() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (body: SocialPostInput) => {
      const { data } = await api.post<{ data: SocialPost }>(`${BASE}/posts`, body);
      return data.data;
    },
    onSuccess: invalidate,
  });
}

export function useUpdateSocialPost() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...body }: SocialPostUpdateInput & { id: number }) => {
      const { data } = await api.patch<{ data: SocialPost }>(`${BASE}/posts/${id}`, body);
      return data.data;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteSocialPost() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/posts/${id}`);
    },
    onSuccess: invalidate,
  });
}

export function usePublishSocialPost() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: SocialPost }>(`${BASE}/posts/${id}/publish`);
      return data.data;
    },
    onSuccess: invalidate,
  });
}

export function socialErrorText(error: unknown, fallback = "Error inesperado"): string {
  const err = error as {
    response?: { data?: { detail?: unknown } };
    message?: string;
  };
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (item as { msg?: string })?.msg)
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length) return messages.join(" · ");
  }
  return err?.message || fallback;
}
