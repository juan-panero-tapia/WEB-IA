import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type { CpetAnalysis, StressTest, StressTestDetail, StressTestListResponse, StressTestUpdate } from "../types";

const BASE = "/stress-tests";

export function useMyStressTests(page = 1, perPage = 20) {
  return useQuery({
    queryKey: ["stress-tests", { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<StressTestListResponse>(`${BASE}?page=${page}&per_page=${perPage}`);
      return data;
    },
    staleTime: 30 * 1000,
  });
}

export function useStressTestDetail(testId: number) {
  return useQuery({
    queryKey: ["stress-test", testId],
    queryFn: async () => {
      const { data } = await api.get<{ data: StressTestDetail }>(`${BASE}/${testId}`);
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useUploadStressTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const { data } = await api.post<{ data: StressTest }>(`${BASE}/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stress-tests"] }),
  });
}

export function useUpdateStressTest(testId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: StressTestUpdate) => {
      const { data } = await api.patch<{ data: StressTest }>(`${BASE}/${testId}`, body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stress-tests"] });
      qc.invalidateQueries({ queryKey: ["stress-test", testId] });
    },
  });
}

export function useDeleteStressTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (testId: number) => {
      await api.delete(`${BASE}/${testId}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stress-tests"] }),
  });
}

export function useAthleteStressTests(userId: number, page = 1, perPage = 20) {
  return useQuery({
    queryKey: ["athlete-stress-tests", userId, { page, perPage }],
    queryFn: async () => {
      const { data } = await api.get<StressTestListResponse>(
        `${BASE}/athlete/${userId}?page=${page}&per_page=${perPage}`
      );
      return data;
    },
    staleTime: 30 * 1000,
  });
}

export function useAthleteStressTestDetail(userId: number, testId: number) {
  return useQuery({
    queryKey: ["athlete-stress-test", userId, testId],
    queryFn: async () => {
      const { data } = await api.get<{ data: StressTestDetail }>(`${BASE}/athlete/${userId}/${testId}`);
      return data.data;
    },
    staleTime: 60 * 1000,
  });
}

export function useAnalyzeCpet(testId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pesoKg: number | null) => {
      const { data } = await api.post<{ data: Omit<CpetAnalysis, "smooth_data"> }>(
        `${BASE}/${testId}/analyze`,
        { peso_kg: pesoKg }
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stress-test", testId] });
      qc.invalidateQueries({ queryKey: ["stress-tests"] });
    },
  });
}

export function useDownloadCpetReport(testId: number) {
  return useMutation({
    mutationFn: async () => {
      const resp = await api.get(`${BASE}/${testId}/report`, { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([resp.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `cpet-report-${testId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
  });
}
