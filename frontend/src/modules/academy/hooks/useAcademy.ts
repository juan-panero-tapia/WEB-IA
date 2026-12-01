import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  AcademyCategory,
  AcademyDocument,
  Article,
  ArticleIn,
  ArticleListResponse,
  ArticleSummary,
  AcademyDocumentsResponse,
  ArticleUpdateIn,
    InstagramPost,
    InstagramPostImportIn,
    InstagramPostIn,
    InstagramPostListResponse,
    InstagramPostSummary,
  InstagramPostUpdateIn,
} from "../types";

const BASE = "/academy";

// ── Categories ────────────────────────────────────────────────────────────────

export function useCategories() {
  return useQuery({
    queryKey: ["academy-categories"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AcademyCategory[] }>(`${BASE}/categories`);
      return data.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      name: string; slug: string; parent_id: number | null;
      description: string | null; order: number;
    }) => {
      const { data } = await api.post<{ data: AcademyCategory }>(`${BASE}/categories`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-categories"] }),
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: {
      id: number; name: string; slug: string; parent_id: number | null;
      description: string | null; order: number;
    }) => {
      const { data } = await api.put<{ data: AcademyCategory }>(`${BASE}/categories/${id}`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-categories"] }),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/categories/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-categories"] }),
  });
}

// ── Articles ──────────────────────────────────────────────────────────────────

export function useArticles(opts: {
  status?: string;
  category_id?: number | null;
  search?: string;
  page?: number;
  per_page?: number;
} = {}) {
  const { status, category_id, search, page = 1, per_page = 20 } = opts;
  return useQuery({
    queryKey: ["academy-articles", { status, category_id, search, page, per_page }],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("per_page", String(per_page));
      if (status) params.set("status", status);
      if (category_id != null) params.set("category_id", String(category_id));
      if (search) params.set("search", search);
      const { data } = await api.get<ArticleListResponse>(`${BASE}/articles?${params}`);
      return data;
    },
    staleTime: 60 * 1000,
  });
}

export function useArticle(id: number | null) {
  return useQuery({
    queryKey: ["academy-article", id],
    queryFn: async () => {
      const { data } = await api.get<{ data: Article }>(`${BASE}/articles/${id}`);
      return data.data;
    },
    enabled: id != null,
    staleTime: 60 * 1000,
  });
}

export function useCreateArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: ArticleIn) => {
      const { data } = await api.post<{ data: ArticleSummary }>(`${BASE}/articles`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-articles"] }),
  });
}

export function useUpdateArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: { id: number } & ArticleUpdateIn) => {
      const { data } = await api.put<{ data: Article }>(`${BASE}/articles/${id}`, body);
      return data.data;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["academy-articles"] });
      qc.invalidateQueries({ queryKey: ["academy-article", vars.id] });
    },
  });
}

export function usePublishArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: Article }>(`${BASE}/articles/${id}/publish`);
      return data.data;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["academy-articles"] });
      qc.invalidateQueries({ queryKey: ["academy-article", id] });
    },
  });
}

export function useUnpublishArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: Article }>(`${BASE}/articles/${id}/unpublish`);
      return data.data;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["academy-articles"] });
      qc.invalidateQueries({ queryKey: ["academy-article", id] });
    },
  });
}

export function useDeleteArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/articles/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-articles"] }),
  });
}

export function useInstagramPosts(opts: {
  status?: string;
  category_id?: number | null;
  search?: string;
  page?: number;
  per_page?: number;
} = {}) {
  const { status, category_id, search, page = 1, per_page = 20 } = opts;
  return useQuery({
    queryKey: ["academy-instagram-posts", { status, category_id, search, page, per_page }],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("per_page", String(per_page));
      if (status) params.set("status", status);
      if (category_id != null) params.set("category_id", String(category_id));
      if (search) params.set("search", search);
      const { data } = await api.get<InstagramPostListResponse>(`${BASE}/instagram-posts?${params}`);
      return data;
    },
    staleTime: 60 * 1000,
  });
}

export function useInstagramPost(id: number | null) {
  return useQuery({
    queryKey: ["academy-instagram-post", id],
    queryFn: async () => {
      const { data } = await api.get<{ data: InstagramPost }>(`${BASE}/instagram-posts/${id}`);
      return data.data;
    },
    enabled: id != null,
    staleTime: 60 * 1000,
  });
}

export function useCreateInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: InstagramPostIn) => {
      const { data } = await api.post<{ data: InstagramPost }>(`${BASE}/instagram-posts`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] }),
  });
}

export function useImportInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: InstagramPostImportIn) => {
      const { data } = await api.post<{ data: InstagramPost }>(`${BASE}/instagram-posts/import`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] }),
  });
}

export function useUploadImportInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const { data } = await api.post<{ data: InstagramPost }>(
        `${BASE}/instagram-posts/upload-import`,
        formData,
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] }),
  });
}

export function useUpdateInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: { id: number } & InstagramPostUpdateIn) => {
      const { data } = await api.put<{ data: InstagramPost }>(`${BASE}/instagram-posts/${id}`, body);
      return data.data;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] });
      qc.invalidateQueries({ queryKey: ["academy-instagram-post", vars.id] });
    },
  });
}

export function usePublishInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: InstagramPostSummary }>(`${BASE}/instagram-posts/${id}/publish`);
      return data.data;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] });
      qc.invalidateQueries({ queryKey: ["academy-instagram-post", id] });
    },
  });
}

export function useUnpublishInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: InstagramPostSummary }>(`${BASE}/instagram-posts/${id}/unpublish`);
      return data.data;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] });
      qc.invalidateQueries({ queryKey: ["academy-instagram-post", id] });
    },
  });
}

export function useDeleteInstagramPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/instagram-posts/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-instagram-posts"] }),
  });
}


// ── Documents ────────────────────────────────────────────────────────────────

export function useDocuments(search?: string, course?: string) {
  return useQuery({
    queryKey: ["academy-documents", search ?? "", course ?? ""],
    queryFn: async () => {
      const { data } = await api.get<{ data: AcademyDocumentsResponse }>(`${BASE}/documents`, {
        params: { ...(search ? { search } : {}), ...(course ? { course } : {}) },
      });
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useDocumentDetail(id: number | null) {
  return useQuery({
    queryKey: ["academy-document", id],
    queryFn: async () => {
      const { data } = await api.get<{ data: AcademyDocument }>(`${BASE}/documents/${id}`);
      return data.data;
    },
    enabled: id != null,
    staleTime: 60 * 1000,
  });
}

export function useDocumentLink() {
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.get<{ data: { url: string } }>(`${BASE}/documents/${id}/link`);
      return data.data.url;
    },
  });
}

export function useUploadDocuments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ course, files }: { course: string; files: File[] }) => {
      const form = new FormData();
      form.append("course", course.trim());
      files.forEach((file) => form.append("files", file));
      const { data } = await api.post<{
        data: { created: number; updated: number; skipped: string[]; course: string };
      }>(`${BASE}/documents/upload`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-documents"] }),
  });
}

export function useReindexDocuments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ data: { created: number; updated: number; total: number } }>(
        `${BASE}/documents/reindex`,
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-documents"] }),
  });
}

export function useMoveDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, course }: { id: number; course: string }) => {
      const { data } = await api.patch<{ data: { moved: boolean; id: number; course: string; filename: string } }>(
        `${BASE}/documents/${id}`,
        { course },
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-documents"] }),
  });
}

export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete<{ data: { deleted: boolean; id: number } }>(
        `${BASE}/documents/${id}`,
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-documents"] }),
  });
}
