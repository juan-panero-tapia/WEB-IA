import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { ServiceType } from "../types";
import { api } from "@/shared/api";
import type {
  ActivityImportJobDetail,
  ActivityImportJobResponse,
  ActivityListResponse,
  CredentialStatus,
  ForecastRow,
  GarminCredentialIn,
  InstagramCredentialIn,
  IntervalsCredentialIn,
  ScheduledWorkout,
  SyncConfig,
  SyncConfigUpdate,
  SyncJob,
  TriggerSyncIn,
  WeeklyTrainingSummary,
  YearlyProgressRow,
} from "../types";

const BASE = "/integrations";

// ── Own credentials ────────────────────────────────────────────────────────────

export function useMyCredentials() {
  return useQuery({
    queryKey: ["integration-credentials"],
    queryFn: async () => {
      const { data } = await api.get<{ data: CredentialStatus[] }>(`${BASE}/credentials`);
      return data.data;
    },
  });
}

export function useDisconnectCredential() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (service: ServiceType) => {
      await api.delete(`${BASE}/credentials/${service}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-credentials"] }),
  });
}

export function useAdminDisconnectCredential(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (service: ServiceType) => {
      await api.delete(`${BASE}/${userId}/credentials/${service}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-credentials", userId] }),
  });
}

export function useSaveGarminCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: GarminCredentialIn) => {
      const { data } = await api.put<{ data: CredentialStatus }>(
        `${BASE}/credentials/garmin`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-credentials"] }),
  });
}

export function useSaveIntervalsCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: IntervalsCredentialIn) => {
      const { data } = await api.put<{ data: CredentialStatus }>(
        `${BASE}/credentials/intervals_icu`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-credentials"] }),
  });
}

export function useSaveInstagramCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: InstagramCredentialIn) => {
      const { data } = await api.put<{ data: CredentialStatus }>(
        `${BASE}/credentials/instagram`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-credentials"] }),
  });
}

export function useVerifyCredential(service: "garmin" | "intervals_icu" | "instagram") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ data: CredentialStatus }>(
        `${BASE}/credentials/${service}/verify`
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-credentials"] }),
  });
}

// ── Garmin MFA ─────────────────────────────────────────────────────────────────

/** Response shape returned by /credentials/garmin/verify when MFA is needed. */
export interface GarminMfaChallenge {
  mfa_required: true;
  session_id: string;
}

/**
 * Verify Garmin credentials.  Unlike the generic useVerifyCredential, this hook
 * returns a union so callers can detect MFA challenges:
 *
 *   const result = await verifyGarmin.mutateAsync();
 *   if ('mfa_required' in result) { show OTP dialog with result.session_id }
 */
export function useVerifyGarmin() {
  const qc = useQueryClient();
  return useMutation<CredentialStatus | GarminMfaChallenge>({
    mutationFn: async () => {
      const resp = await api.post(`${BASE}/credentials/garmin/verify`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const body = resp.data as any;
      if (body?.mfa_required === true) {
        return { mfa_required: true as const, session_id: body.session_id as string };
      }
      return body.data as CredentialStatus;
    },
    onSuccess: (result) => {
      if (!("mfa_required" in result)) {
        qc.invalidateQueries({ queryKey: ["integration-credentials"] });
      }
    },
  });
}

/** Submit the OTP code for a pending Garmin MFA session (own user). */
export function useCompleteGarminMfa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ session_id, code }: { session_id: string; code: string }) => {
      const { data } = await api.post<{ data: CredentialStatus }>(
        `${BASE}/credentials/garmin/mfa`,
        { session_id, code }
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-credentials"] }),
  });
}

/** Submit the OTP code for a pending Garmin MFA session (admin path). */
export function useAdminCompleteGarminMfa(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ session_id, code }: { session_id: string; code: string }) => {
      const { data } = await api.post<{ data: CredentialStatus }>(
        `${BASE}/${userId}/credentials/garmin/mfa`,
        { session_id, code }
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-credentials", userId] }),
  });
}

// ── Sync config ────────────────────────────────────────────────────────────────

export function useMySyncConfig() {
  return useQuery({
    queryKey: ["sync-config"],
    queryFn: async () => {
      const { data } = await api.get<{ data: SyncConfig }>(`${BASE}/sync-config`);
      return data.data;
    },
  });
}

export function useUpdateSyncConfig(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: SyncConfigUpdate) => {
      const { data } = await api.patch<{ data: SyncConfig }>(
        `${BASE}/${userId}/sync-config`,
        body
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sync-config"] });
      qc.invalidateQueries({ queryKey: ["admin-sync-config", userId] });
    },
  });
}

export function useAdminSyncConfig(userId: number) {
  return useQuery({
    queryKey: ["admin-sync-config", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: SyncConfig }>(`${BASE}/${userId}/sync-config`);
      return data.data;
    },
  });
}

// ── Sync trigger ───────────────────────────────────────────────────────────────

export function useTriggerSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: TriggerSyncIn) => {
      const { data } = await api.post<{ data: SyncJob }>(`${BASE}/sync`, body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sync-jobs"] });
      qc.invalidateQueries({ queryKey: ["sync-config"] });
    },
  });
}

/**
 * Hook to sync training data from Garmin + Intervals with a custom lookback.
 * Returns mutation + isSyncing state based on active sync jobs.
 * Automatically invalidates training queries when the sync job completes.
 */
export function useSyncTraining(lookbackDays = 180) {
  const qc = useQueryClient();
  const trigger = useTriggerSync();

  // Poll sync jobs to track active syncs
  const { data: syncJobs } = useMySyncJobs();
  const isSyncing = syncJobs?.some(
    (j) => j.status === "pending" || j.status === "running"
  ) ?? false;

  // Track previous syncing state to detect completion
  const wasSyncingRef = useRef(false);

  useEffect(() => {
    if (wasSyncingRef.current && !isSyncing && syncJobs && syncJobs.length > 0) {
      // Sync just finished — refresh all training data
      qc.invalidateQueries({ queryKey: ["training-activities"] });
      qc.invalidateQueries({ queryKey: ["training-summary"] });
      qc.invalidateQueries({ queryKey: ["form-timeline"] });
      qc.invalidateQueries({ queryKey: ["form-summary"] });
      qc.invalidateQueries({ queryKey: ["my-activities"] });
    }
    wasSyncingRef.current = isSyncing;
  }, [isSyncing, syncJobs, qc]);

  const sync = useCallback(() => {
    trigger.mutate({
      services: ["garmin", "intervals_icu"],
      lookback_days: lookbackDays,
    });
  }, [trigger, lookbackDays]);

  return { sync, isSyncing: isSyncing || trigger.isPending, lastJob: syncJobs?.[0] ?? null };
}

export function useTriggerAthleteSync(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: TriggerSyncIn) => {
      const { data } = await api.post<{ data: SyncJob }>(`${BASE}/${userId}/sync`, body);
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sync-jobs", userId] });
    },
  });
}

export function useTriggerAthleteDirectSync(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: TriggerSyncIn) => {
      const { data } = await api.post<{ data: SyncJob }>(`${BASE}/${userId}/sync-direct`, body, {
        timeout: 10 * 60 * 1000, // 10 minutes — sync can be slow
      });
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sync-jobs", userId] });
      qc.invalidateQueries({ queryKey: ["admin-sync-config", userId] });
      // Invalidate all data that sync populates
      qc.invalidateQueries({ queryKey: ["training-activities"] });
      qc.invalidateQueries({ queryKey: ["training-summary"] });
      qc.invalidateQueries({ queryKey: ["form-timeline"] });
      qc.invalidateQueries({ queryKey: ["form-summary"] });
      qc.invalidateQueries({ queryKey: ["sleep-timeline"] });
      qc.invalidateQueries({ queryKey: ["sleep-summary"] });
      qc.invalidateQueries({ queryKey: ["athlete-weight", userId] });
      qc.invalidateQueries({ queryKey: ["power-curve"] });
      qc.invalidateQueries({ queryKey: ["athlete-power-curve", userId] });
    },
  });
}

export function useSyncAll() {
  return useMutation({
    mutationFn: async (body: TriggerSyncIn) => {
      const { data } = await api.post<{ data: unknown[] }>(`${BASE}/sync-all`, body);
      return data.data;
    },
  });
}

// ── Sync jobs ──────────────────────────────────────────────────────────────────

export function useMySyncJobs() {
  return useQuery({
    queryKey: ["sync-jobs"],
    queryFn: async () => {
      const { data } = await api.get<{ data: SyncJob[] }>(`${BASE}/sync-jobs`);
      return data.data;
    },
    refetchInterval: (query) => {
      const jobs = query.state.data;
      if (jobs?.some((j) => j.status === "pending" || j.status === "running")) return 2000;
      return false;
    },
  });
}

export function useAthleteSyncJobs(userId: number) {
  return useQuery({
    queryKey: ["sync-jobs", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: SyncJob[] }>(`${BASE}/${userId}/sync-jobs`);
      return data.data;
    },
    refetchInterval: (query) => {
      const jobs = query.state.data;
      if (jobs?.some((j) => j.status === "pending" || j.status === "running")) return 2000;
      return false;
    },
  });
}

export function useCancelSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: number) => {
      const { data } = await api.post<{ data: SyncJob }>(`${BASE}/sync-jobs/${jobId}/cancel`);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sync-jobs"] }),
  });
}

export function useAdminCancelSync(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: number) => {
      const { data } = await api.post<{ data: SyncJob }>(`${BASE}/${userId}/sync-jobs/${jobId}/cancel`);
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sync-jobs", userId] }),
  });
}

// ── Data ───────────────────────────────────────────────────────────────────────

export function useMyActivities(page = 1, perPage = 20, opts?: { startDate?: string; endDate?: string; source?: string }) {
  return useQuery({
    queryKey: ["my-activities", { page, perPage, ...opts }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
      if (opts?.startDate) params.set("start_date", opts.startDate);
      if (opts?.endDate) params.set("end_date", opts.endDate);
      if (opts?.source) params.set("source", opts.source);
      const { data } = await api.get<ActivityListResponse>(`${BASE}/activities?${params}`);
      return data;
    },
  });
}

export function useActivityDetail(activityId: number | null) {
  return useQuery({
    queryKey: ["activity-detail", activityId],
    queryFn: async () => {
      const { data } = await api.get<{ data: import("../types").ActivityDetail }>(`${BASE}/activities/${activityId}`);
      return data.data;
    },
    enabled: activityId != null,
  });
}

export function useActivityStream(activityId: number | null) {
  return useQuery({
    queryKey: ["activity-stream", activityId],
    queryFn: async () => {
      const { data } = await api.get<{ data: import("../types").ActivityStream | null }>(
        `${BASE}/activities/${activityId}/stream`
      );
      return data.data;
    },
    enabled: activityId != null,
  });
}

export function useAdminActivityDetail(userId: number, activityId: number, enabled = true) {
  return useQuery({
    queryKey: ["admin-activity-detail", userId, activityId],
    queryFn: async () => {
      const { data } = await api.get<{ data: import("../types").ActivityDetail }>(
        `${BASE}/${userId}/activities/${activityId}`
      );
      return data.data;
    },
    enabled: enabled && !!userId && !!activityId,
  });
}

export function useAdminActivityStream(userId: number, activityId: number, enabled = true) {
  return useQuery({
    queryKey: ["admin-activity-stream", userId, activityId],
    queryFn: async () => {
      const { data } = await api.get<{ data: import("../types").ActivityStream | null }>(
        `${BASE}/${userId}/activities/${activityId}/stream`
      );
      return data.data;
    },
    enabled: enabled && !!userId && !!activityId,
  });
}

export function useAdminDeleteActivity(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (activityId: number) => {
      await api.delete(`${BASE}/${userId}/activities/${activityId}`);
    },
    onSuccess: (_data, activityId) => {
      qc.invalidateQueries({ queryKey: ["training-activities"] });
      qc.invalidateQueries({ queryKey: ["training-summary"] });
      qc.invalidateQueries({ queryKey: ["yearly-progress"] });
      qc.invalidateQueries({ queryKey: ["admin-activity-detail", userId, activityId] });
    },
  });
}

export function useTrainingActivities(
  userId: number | null,
  page = 1,
  perPage = 50,
  opts?: { startDate?: string; endDate?: string; enabled?: boolean },
) {
  return useQuery({
    queryKey: ["training-activities", userId, { page, perPage, ...opts }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
      if (opts?.startDate) params.set("start_date", opts.startDate);
      if (opts?.endDate) params.set("end_date", opts.endDate);
      const base = userId ? `${BASE}/${userId}` : BASE;
      const { data } = await api.get<ActivityListResponse>(`${base}/activities?${params}`);
      return data;
    },
    enabled: opts?.enabled ?? true,
  });
}

export function useYearlyProgress() {
  return useQuery({
    queryKey: ["yearly-progress"],
    queryFn: async () => {
      const { data } = await api.get<{ data: YearlyProgressRow[] }>(
        "/integrations/activities/yearly-progress"
      );
      return data.data;
    },
    staleTime: 10 * 60 * 1000,
  });
}

export function useTrainingSummary(userId: number | null, weeks = 16) {
  return useQuery({
    queryKey: ["training-summary", userId, weeks],
    queryFn: async () => {
      const base = userId ? `${BASE}/${userId}` : BASE;
      const { data } = await api.get<{ data: WeeklyTrainingSummary[] }>(
        `${base}/training-summary?weeks=${weeks}`
      );
      return data.data;
    },
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(href);
}

export function useExportTrainingActivities(userId: number | null) {
  return useMutation({
    mutationFn: async ({ startDate, endDate }: { startDate: string; endDate: string }) => {
      const params = new URLSearchParams({ start_date: startDate, end_date: endDate });
      const base = userId ? `${BASE}/${userId}` : BASE;
      const resp = await api.get(`${base}/activities/export?${params.toString()}`, { responseType: "blob" });
      const dispo = String(resp.headers["content-disposition"] || "");
      const match = dispo.match(/filename="?([^\"]+)"?/i);
      downloadBlob(new Blob([resp.data], { type: "application/zip" }), match?.[1] || `activities_${startDate}_${endDate}.zip`);
      return true;
    },
  });
}

export function useImportTrainingFiles(userId: number | null) {
  return useMutation({
    mutationFn: async (files: File[]) => {
      const form = new FormData();
      for (const file of files) form.append("files", file);
      const base = userId ? `${BASE}/${userId}` : BASE;
      const { data } = await api.post<{ data: ActivityImportJobResponse }>(
        `${base}/activities/import-files`,
        form,
        { headers: { "Content-Type": "multipart/form-data" }, timeout: 20 * 60 * 1000 },
      );
      return data.data;
    },
  });
}

export function useImportJobDetail(userId: number | null, jobId: number | null) {
  return useQuery({
    queryKey: ["import-job", userId, jobId],
    queryFn: async () => {
      const base = userId ? `${BASE}/${userId}` : BASE;
      const { data } = await api.get<{ data: ActivityImportJobDetail }>(`${base}/import-jobs/${jobId}`);
      return data.data;
    },
    enabled: jobId != null,
    refetchInterval: (query) => {
      const job = query.state.data;
      if (!job) return 1500;
      return job.status === "pending" || job.status === "running" ? 1500 : false;
    },
  });
}

export function useCancelImportJob(userId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: number) => {
      const base = userId ? `${BASE}/${userId}` : BASE;
      const { data } = await api.post<{ data: SyncJob }>(`${base}/sync-jobs/${jobId}/cancel`);
      return data.data;
    },
    onSuccess: (_, jobId) => {
      qc.invalidateQueries({ queryKey: ["import-job", userId, jobId] });
      qc.invalidateQueries({ queryKey: ["sync-jobs"] });
    },
  });
}

// useMyWellness (CTL/ATL/TSB/HRV/RHR) was renamed to useFormTimeline and moved
// to @/modules/form/hooks/useForm. useMySleep was renamed to useSleepTimeline
// and moved to @/modules/sleep/hooks/useSleep. The data shapes are compatible.

// ── Admin credentials ──────────────────────────────────────────────────────────

export function useAthleteCredentials(userId: number) {
  return useQuery({
    queryKey: ["athlete-credentials", userId],
    queryFn: async () => {
      const { data } = await api.get<{ data: CredentialStatus[] }>(
        `${BASE}/${userId}/credentials`
      );
      return data.data;
    },
  });
}

export function useAdminSaveGarmin(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: GarminCredentialIn) => {
      const { data } = await api.put<{ data: CredentialStatus }>(
        `${BASE}/${userId}/credentials/garmin`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-credentials", userId] }),
  });
}

export function useAdminSaveIntervals(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: IntervalsCredentialIn) => {
      const { data } = await api.put<{ data: CredentialStatus }>(
        `${BASE}/${userId}/credentials/intervals_icu`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-credentials", userId] }),
  });
}

export function useAdminSaveInstagram(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: InstagramCredentialIn) => {
      const { data } = await api.put<{ data: CredentialStatus }>(
        `${BASE}/${userId}/credentials/instagram`,
        body
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-credentials", userId] }),
  });
}

export function useAdminVerifyCredential(userId: number, service: "garmin" | "intervals_icu" | "instagram") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ data: CredentialStatus }>(
        `${BASE}/${userId}/credentials/${service}/verify`
      );
      return data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["athlete-credentials", userId] }),
  });
}

// ── Scheduled workouts (Garmin calendar) ──────────────────────────────────────

export function useScheduledWorkouts(daysAhead = 60, athleteId?: number | null) {
  return useQuery({
    queryKey: ["scheduled-workouts", daysAhead, athleteId ?? null],
    queryFn: async () => {
      const athlete = athleteId ? `&athlete_id=${athleteId}` : "";
      const { data } = await api.get<{ data: ScheduledWorkout[] }>(
        `${BASE}/scheduled-workouts?days_ahead=${daysAhead}${athlete}`
      );
      return data.data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });
}

/** Quita un entrenamiento programado del calendario (local + intento en Garmin). */
export function useDeleteScheduledWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      workoutId,
      date,
      athleteId,
    }: {
      workoutId: string;
      date: string;
      athleteId?: number | null;
    }) => {
      const athlete = athleteId ? `&athlete_id=${athleteId}` : "";
      await api.delete(
        `${BASE}/scheduled-workouts?workout_id=${encodeURIComponent(workoutId)}&date=${date}${athlete}`
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled-workouts"] });
      qc.invalidateQueries({ queryKey: ["form-forecast"] });
    },
  });
}

/** Mueve un entrenamiento programado a otra fecha. */
export function useMoveScheduledWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      workoutId,
      fromDate,
      toDate,
      athleteId,
    }: {
      workoutId: string;
      fromDate: string;
      toDate: string;
      athleteId?: number | null;
    }) => {
      const athlete = athleteId ? `?athlete_id=${athleteId}` : "";
      const { data } = await api.post<{ data: unknown }>(
        `${BASE}/scheduled-workouts/move${athlete}`,
        { workout_id: workoutId, from_date: fromDate, to_date: toDate }
      );
      return data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled-workouts"] });
      qc.invalidateQueries({ queryKey: ["form-forecast"] });
    },
  });
}

/** Previsión CTL/ATL/TSB a partir del TSS real + planificado. */
export function useFormForecast(days = 21, athleteId?: number | null) {
  return useQuery({
    queryKey: ["form-forecast", days, athleteId ?? null],
    queryFn: async () => {
      const athlete = athleteId ? `&athlete_id=${athleteId}` : "";
      const { data } = await api.get<{ data: ForecastRow[] }>(
        `${BASE}/forecast?days=${days}${athlete}`
      );
      return data.data ?? [];
    },
    staleTime: 2 * 60 * 1000,
  });
}

// ── Delete activity ────────────────────────────────────────────────────────────

export function useDeleteActivity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (activityId: number) => {
      await api.delete(`${BASE}/activities/${activityId}`);
    },
    onSuccess: (_data, activityId) => {
      qc.invalidateQueries({ queryKey: ["my-activities"] });
      qc.invalidateQueries({ queryKey: ["training-activities"] });
      qc.invalidateQueries({ queryKey: ["training-summary"] });
      qc.invalidateQueries({ queryKey: ["yearly-progress"] });
      qc.invalidateQueries({ queryKey: ["activity-detail", activityId] });
    },
  });
}
