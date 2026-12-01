/**
 * Hooks for downloading PDF reports.
 * Each hook returns { download, isLoading, error }.
 * Calling download() fetches the PDF and triggers a browser download.
 *
 * Filename convention (applied to every report):
 *   {descriptive_base}_{YYYYMMDD}_{HHmm}.pdf
 *
 * The timestamp is generated at the moment the user clicks "Descargar", so
 * downloading the same report twice always produces distinct filenames and
 * neither file overwrites the other.
 *
 * Activity reports additionally embed the sanitized activity name in the base
 * so the downloaded file is immediately identifiable without opening it.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";

const BASE = "/api/v1/reports";

function nowStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function toSafeFilename(name: string): string {
  return name
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/gi, "")
    .trim().replace(/\s+/g, "_")
    .slice(0, 60) || "actividad";
}

async function fetchPdf(url: string, filename: string) {
  const token = localStorage.getItem("access_token");
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Error generando el informe (${res.status})`);
  }
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

// filenameFn is called at download time so the timestamp reflects the actual moment of download
function useReportDownload(urlFn: () => string, filenameFn: () => string) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setIsLoading(true);
    setError(null);
    try {
      await fetchPdf(urlFn(), filenameFn());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setIsLoading(false);
    }
  };

  return { download, isLoading, error };
}

// ── Public hooks ───────────────────────────────────────────────────────────────

export function useTrainingOverviewReport(days = 90) {
  return useReportDownload(
    () => `${BASE}/training/overview?days=${days}`,
    () => `training_overview_${days}d_${nowStamp()}.pdf`,
  );
}

export function useActivityDetailReport(activityId: number, activityName?: string) {
  return useReportDownload(
    () => `${BASE}/training/activity/${activityId}`,
    () => {
      const base = activityName ? toSafeFilename(activityName) : `actividad_${activityId}`;
      return `${base}_${nowStamp()}.pdf`;
    },
  );
}

export function useAthleteActivityDetailReport(userId: number, activityId: number, activityName?: string) {
  return useReportDownload(
    () => `${BASE}/training/activity/${userId}/${activityId}`,
    () => {
      const base = activityName ? toSafeFilename(activityName) : `actividad_${activityId}`;
      return `${base}_${nowStamp()}.pdf`;
    },
  );
}

export function useFitnessReport(days = 90) {
  return useReportDownload(
    () => `${BASE}/form/fitness?days=${days}`,
    () => `forma_${days}d_${nowStamp()}.pdf`,
  );
}

export function useFitnessVisualReport(days = 90) {
  return useReportDownload(
    () => `${BASE}/form/fitness-visual?days=${days}`,
    () => `forma_visual_${days}d_${nowStamp()}.pdf`,
  );
}

export function useSleepReport(days = 30) {
  return useReportDownload(
    () => `${BASE}/sleep?days=${days}`,
    () => `sueno_${days}d_${nowStamp()}.pdf`,
  );
}

export function useWellnessReport(days = 30) {
  return useReportDownload(
    () => `${BASE}/wellness?days=${days}`,
    () => `seguimiento_${days}d_${nowStamp()}.pdf`,
  );
}

// ── Admin variants ─────────────────────────────────────────────────────────────

export function useAthleteTrainingOverviewReport(userId: number, days = 90) {
  return useReportDownload(
    () => `${BASE}/training/overview/${userId}?days=${days}`,
    () => `training_overview_u${userId}_${days}d_${nowStamp()}.pdf`,
  );
}

export function useAthleteFitnessReport(userId: number, days = 90) {
  return useReportDownload(
    () => `${BASE}/form/fitness/${userId}?days=${days}`,
    () => `forma_u${userId}_${days}d_${nowStamp()}.pdf`,
  );
}

export function useAthleteFitnessVisualReport(userId: number, days = 90) {
  return useReportDownload(
    () => `${BASE}/form/fitness-visual/${userId}?days=${days}`,
    () => `forma_visual_u${userId}_${days}d_${nowStamp()}.pdf`,
  );
}

export function useAthleteSleepReport(userId: number, days = 30) {
  return useReportDownload(
    () => `${BASE}/sleep/${userId}?days=${days}`,
    () => `sueno_u${userId}_${days}d_${nowStamp()}.pdf`,
  );
}

export function useAthleteWellnessReport(userId: number, days = 30) {
  return useReportDownload(
    () => `${BASE}/wellness/${userId}?days=${days}`,
    () => `seguimiento_u${userId}_${days}d_${nowStamp()}.pdf`,
  );
}

// ── Workout analysis (date-based) ──────────────────────────────────────────────

export function useWorkoutAnalysisReport(date: string, ftp = 210) {
  return useReportDownload(
    () => `${BASE}/training/workout-analysis?date=${date}&ftp=${ftp}`,
    () => `analisis-completo-${date}_${nowStamp()}.pdf`,
  );
}

export function useAthleteWorkoutAnalysisReport(userId: number, date: string, ftp = 210) {
  return useReportDownload(
    () => `${BASE}/training/workout-analysis/${userId}?date=${date}&ftp=${ftp}`,
    () => `analisis-completo-u${userId}-${date}_${nowStamp()}.pdf`,
  );
}

// ── Comparison report (alto volumen) ──────────────────────────────────────────

export function useComparisonReport(date: string, kjMin = 1700, ftp = 210) {
  return useReportDownload(
    () => `${BASE}/training/comparison?date=${date}&kj_min=${kjMin}&ftp=${ftp}`,
    () => `comparacion-alto-volumen-${date}_${nowStamp()}.pdf`,
  );
}

export function useAthleteComparisonReport(userId: number, date: string, kjMin = 1700, ftp = 210) {
  return useReportDownload(
    () => `${BASE}/training/comparison/${userId}?date=${date}&kj_min=${kjMin}&ftp=${ftp}`,
    () => `comparacion-alto-volumen-u${userId}-${date}_${nowStamp()}.pdf`,
  );
}

export interface CuratedReportAsset {
  kind: "markdown" | "pdf" | "premium";
  filename: string;
  url: string;
  updated_at: string;
}

export interface CuratedReportItem {
  slug: string;
  title: string;
  description: string;
  summary: string[];
  files: {
    markdown: CuratedReportAsset | null;
    pdf: CuratedReportAsset | null;
    premium: CuratedReportAsset | null;
  };
}

export function useCuratedReports(userId?: number | null) {
  return useQuery({
    queryKey: ["curated-reports", userId ?? "me"],
    queryFn: async () => {
      const path = userId ? `/reports/library/${userId}` : `/reports/library`;
      const { data } = await api.get<{ data: CuratedReportItem[] }>(path);
      return data.data;
    },
  });
}

export function useDownloadCuratedReport(asset: CuratedReportAsset | null, fallbackName?: string) {
  return useReportDownload(
    () => asset?.url ?? "",
    () => fallbackName ?? asset?.filename ?? `informe_${nowStamp()}.pdf`,
  );
}
