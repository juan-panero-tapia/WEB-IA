import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";

export interface AthleteDocument {
  id: number;
  user_id: number;
  category: string;
  title: string;
  filename: string;
  mime: string;
  size_bytes: number;
  sha256: string | null;
  document_date: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AthleteDocumentsResponse {
  items: AthleteDocument[];
  categories: string[];
  total: number;
}

const BASE = "/athlete-documents";

export function useMyDocuments(search?: string, category?: string) {
  return useQuery({
    queryKey: ["athlete-documents", search ?? "", category ?? ""],
    queryFn: async () => {
      const { data } = await api.get<{ data: AthleteDocumentsResponse }>(BASE, {
        params: { ...(search ? { search } : {}), ...(category ? { category } : {}) },
      });
      return data.data;
    },
    staleTime: 30 * 1000,
  });
}

/** Documentos de otro atleta (admin o entrenador asignado). */
export function useUserDocuments(userId: number) {
  return useQuery({
    queryKey: ["athlete-documents", "user", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: AthleteDocumentsResponse }>(`${BASE}/user/${userId}`);
      return data.data;
    },
    enabled: Boolean(userId),
    staleTime: 30 * 1000,
  });
}

export function useUploadMyDocuments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      category,
      files,
      documentDate,
    }: {
      category: string;
      files: File[];
      documentDate?: string;
    }) => {
      const form = new FormData();
      form.append("category", category.trim() || "General");
      if (documentDate) form.append("document_date", documentDate);
      files.forEach((file) => form.append("files", file));
      const { data } = await api.post<{ data: { created: number; updated: number; skipped: string[] } }>(
        `${BASE}/upload`,
        form,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-documents"] }),
  });
}

export function useAthleteDocumentLink() {
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.get<{ data: { url: string } }>(`${BASE}/${id}/link`);
      return data.data.url;
    },
  });
}

export function useDeleteMyDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-documents"] }),
  });
}
