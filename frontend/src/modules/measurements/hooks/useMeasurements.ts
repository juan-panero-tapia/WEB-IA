import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  MeasurementDefinition,
  MeasurementEntry,
  MeasurementEntryListResponse,
} from "../types";

const BASE = "/measurements";

// ── Definitions ────────────────────────────────────────────────────────────────

export function useMyDefinitions() {
  return useQuery({
    queryKey: ["my-measurement-definitions"],
    queryFn: async () => {
      const { data } = await api.get<{ data: MeasurementDefinition[] }>(`${BASE}/definitions`);
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useCreateDefinition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      name: string;
      description?: string | null;
      color?: string | null;
      fields: { key: string; label: string; unit: string; sort_order: number }[];
    }) => {
      const { data } = await api.post<{ data: MeasurementDefinition }>(`${BASE}/definitions`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-measurement-definitions"] }),
  });
}

export function useUpdateDefinition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      defId,
      ...body
    }: {
      defId: number;
      name?: string;
      description?: string | null;
      color?: string | null;
      fields?: { key: string; label: string; unit: string; sort_order: number }[];
    }) => {
      const { data } = await api.patch<{ data: MeasurementDefinition }>(
        `${BASE}/definitions/${defId}`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-measurement-definitions"] }),
  });
}

export function useDeleteDefinition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (defId: number) => {
      await api.delete(`${BASE}/definitions/${defId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-measurement-definitions"] });
      qc.invalidateQueries({ queryKey: ["my-measurement-entries"] });
    },
  });
}

// ── Entries ────────────────────────────────────────────────────────────────────

export function useMyEntries(definitionId?: number | null, days?: number) {
  return useQuery({
    queryKey: ["my-measurement-entries", { definitionId, days }],
    queryFn: async () => {
      const params = new URLSearchParams({ per_page: "100" });
      if (definitionId) params.set("definition_id", String(definitionId));
      if (days) params.set("days", String(days));
      const { data } = await api.get<MeasurementEntryListResponse>(
        `${BASE}/entries?${params}`
      );
      return data;
    },
    staleTime: 30 * 1000,
    enabled: definitionId != null,
  });
}

export function useCreateEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      definition_id: number;
      measured_at?: string | null;
      notes?: string | null;
      values: Record<string, number | null>;
    }) => {
      const { data } = await api.post<{ data: MeasurementEntry }>(`${BASE}/entries`, body);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-measurement-entries"] }),
  });
}

export function useDeleteEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (entryId: number) => {
      await api.delete(`${BASE}/entries/${entryId}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-measurement-entries"] }),
  });
}
