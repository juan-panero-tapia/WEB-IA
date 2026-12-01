import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";

export interface AnnualHistoryEntry {
  year: number;
  hours: number;
  km: number;
  tss: number;
  kj: number;
  activities: number;
}

export function useAnnualHistory() {
  return useQuery({
    queryKey: ["training-annual-history"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AnnualHistoryEntry[] }>(
        "/training/history/annual"
      );
      return data.data;
    },
    staleTime: 10 * 60 * 1000, // 10 min — historical data rarely changes
  });
}
