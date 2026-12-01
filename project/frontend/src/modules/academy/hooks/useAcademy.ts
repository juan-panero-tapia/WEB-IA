import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  AcademyCategory,
  Article,
  ArticleIn,
  ArticleListResponse,
  ArticleSummary,
  ArticleUpdateIn,
  InstagramPost,
  InstagramPostImportIn,
  InstagramPostIn,
  InstagramPostListResponse,
  InstagramPostSummary,
  InstagramPostUpdateIn,
  WebLinkIn,
  WebLink,
  WebLinkListResponse,
  WebLinkSummary,
  WebLinkUpdateIn,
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

export function useWebLinks(opts: {
  status?: string;
  category_id?: number | null;
  search?: string;
  page?: number;
  per_page?: number;
} = {}) {
  const { status, category_id, search, page = 1, per_page = 20 } = opts;
  return useQuery({
    queryKey: ["academy-web-links", { status, category_id, search, page, per_page }],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("per_page", String(per_page));
      if (status) params.set("status", status);
      if (category_id != null) params.set("category_id", String(category_id));
      if (search) params.set("search", search);
      const { data } = await api.get<WebLinkListResponse>(`${BASE}/web-links?${params}`);
      return data;
    },
    staleTime: 60 * 1000,
  });
}

export function useCreateWebLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: WebLinkIn) => {
      const { data } = await api.post<{ data: WebLinkSummary }>(`${BASE}/web-links`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-web-links"] }),
  });
}

export function useWebLink(id: number | null) {
  return useQuery({
    queryKey: ["academy-web-link", id],
    queryFn: async () => {
      const { data } = await api.get<{ data: WebLink }>(`${BASE}/web-links/${id}`);
      return data.data;
    },
    enabled: id != null,
    staleTime: 60 * 1000,
  });
}

export function useUpdateWebLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: { id: number } & WebLinkUpdateIn) => {
      const { data } = await api.put<{ data: WebLinkSummary }>(`${BASE}/web-links/${id}`, body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["academy-web-links"] });
    },
  });
}

export function usePublishWebLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: WebLinkSummary }>(`${BASE}/web-links/${id}/publish`);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["academy-web-links"] });
    },
  });
}

export function useUnpublishWebLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: WebLinkSummary }>(`${BASE}/web-links/${id}/unpublish`);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["academy-web-links"] });
    },
  });
}

export function useDeleteWebLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`${BASE}/web-links/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["academy-web-links"] }),
  });
}

export function useRefreshWebLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<{ data: WebLink }>(`${BASE}/web-links/${id}/refresh`);
      return data.data;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["academy-web-links"] });
      qc.invalidateQueries({ queryKey: ["academy-web-link", id] });
    },
  });
}

export async function ingestAcademyWebLink(body: {
  title?: string;
  url: string;
  category_id?: number | null;
  tags?: string[];
  notes?: string | null;
  auto_publish?: boolean;
}, apiKey: string) {
  const { data } = await api.post<{ data: WebLink }>(
    `${BASE}/web-links/ingest`,
    body,
    { headers: { "X-Academy-Api-Key": apiKey } },
  );
  return data.data;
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
