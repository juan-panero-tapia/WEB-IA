export type VerificationStatus = "unchecked" | "ok" | "error";
export type SyncStatus = "pending" | "running" | "completed" | "failed" | "cancelled";
export type ServiceType = "garmin" | "intervals_icu" | "garmin_file" | "instagram";

export interface CredentialStatus {
  service: ServiceType;
  is_configured: boolean;
  verification_status: VerificationStatus;
  verification_message: string | null;
  last_verified_at: string | null;
}

export interface SyncConfig {
  user_id: number;
  max_syncs_per_hour: number;
  cooldown_seconds: number;
  intervals_sync_from: string | null;
  garmin_sync_from: string | null;
  last_intervals_sync_at: string | null;
  last_garmin_sync_at: string | null;
}

export interface SyncConfigUpdate {
  max_syncs_per_hour?: number;
  cooldown_seconds?: number;
  intervals_sync_from?: string | null;
  garmin_sync_from?: string | null;
}

export interface SyncJob {
  id: number;
  user_id: number;
  triggered_by: number | null;
  service: string | null;
  status: SyncStatus;
  started_at: string | null;
  completed_at: string | null;
  records_synced: number;
  error_message: string | null;
  created_at: string;
}

export interface ActivityRecord {
  id: number;
  source: string;
  sources: string[];
  external_id: string;
  date: string;
  name: string | null;
  activity_type: string | null;
  moving_time_seconds: number | null;
  distance_meters: number | null;
  avg_power_watts: number | null;
  normalized_power_watts: number | null;
  avg_heart_rate: number | null;
  training_load: number | null;
  intensity_factor: number | null;
  efficiency_factor: number | null;
  kilojoules: number | null;
  synced_at: string;
  raw_data?: Record<string, any> | null;
}

export interface ActivityDetail extends ActivityRecord {
  source_external_ids: Record<string, string> | null;
  raw_data: Record<string, unknown> | null;
  created_at: string;
}

export interface ActivityStream {
  activity_id: number;
  channels: {
    time?: number[];
    watts?: number[];
    heartrate?: number[];
    cadence?: number[];
    altitude?: number[];
    distance?: number[];
    velocity_smooth?: number[];
    [key: string]: number[] | undefined;
  };
  sample_count: number;
  fetched_at: string;
}

export interface ActivityListResponse {
  data: ActivityRecord[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

export interface WellnessRecord {
  date: string;
  source: string;
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  hrv: number | null;
  resting_hr: number | null;
  synced_at: string;
}

export interface SleepRecord {
  date: string;
  source: string;
  total_sleep_seconds: number | null;
  deep_sleep_seconds: number | null;
  rem_sleep_seconds: number | null;
  light_sleep_seconds: number | null;
  awake_count: number | null;
  avg_spo2: number | null;
  avg_heart_rate: number | null;
  avg_respiration: number | null;
  sleep_score: number | null;
  synced_at: string;
}

export interface WeeklyTrainingSummary {
  week_start: string;       // ISO date — Monday of the week
  total_tss: number;
  total_distance_m: number;
  total_seconds: number;
  activity_count: number;
  // Per-sport breakdown (same families as the activities list)
  tss_cycling?: number;
  tss_running?: number;
  tss_strength?: number;
  tss_swimming?: number;
  tss_other?: number;
  distance_cycling?: number;
  distance_running?: number;
  distance_strength?: number;
  distance_swimming?: number;
  distance_other?: number;
  seconds_cycling?: number;
  seconds_running?: number;
  seconds_strength?: number;
  seconds_swimming?: number;
  seconds_other?: number;
  count_cycling?: number;
  count_running?: number;
  count_strength?: number;
  count_swimming?: number;
  count_other?: number;
}

/** Daily totals per year used by the "Progresión anual" chart. */
export interface YearlyProgressRow {
  year: number;
  day: number; // day of year (1-366)
  km: number;
  hours: number;
  tss: number;
  kj: number;
  activities: number;
  z1: number;
  z2: number;
  z3: number;
  z4: number;
  z5: number;
  z6: number;
  z7: number;
}

export interface ActivityImportResult {
  files_received: number;
  processed: number;
  imported: number;
  streams_written: number;
  skipped_old: number;
  skipped_invalid: number;
  errors: string[];
}

export interface ActivityImportJobProgress {
  job_id: number;
  progress_percent: number;
  processed_items: number;
  total_items: number;
  imported: number;
  streams_written: number;
  skipped_old: number;
  skipped_invalid: number;
  current_file: string | null;
  errors: string[];
}

export interface ActivityImportJobResponse {
  job_id: number;
  status: SyncStatus;
}

export interface ActivityImportJobDetail extends SyncJob {
  progress: ActivityImportJobProgress | null;
}

export interface GarminCredentialIn {
  email: string;
  password: string;
}

export interface IntervalsCredentialIn {
  athlete_id: string;
  api_key: string;
}

export interface InstagramCredentialIn {
  email: string;
  password: string;
}

export interface TriggerSyncIn {
  services?: ServiceType[] | null;
  lookback_days?: number | null;
}

export interface ScheduledWorkout {
  date: string;
  title: string;
  item_type: string;
  workout_id: string | null;
  activity_type: string;
  duration_seconds: number | null;
  distance_meters: number | null;
  /** TSS objetivo planificado (null = sin planificar) */
  planned_tss?: number | null;
}

export type WorkoutStepKind = "warmup" | "interval" | "recovery" | "cooldown";

export interface WorkoutStep {
  kind: WorkoutStepKind;
  repetitions: number;
  duration_seconds: number | null;
  target_type: string;
  zone: number | null;
  watts_low: number | null;
  watts_high: number | null;
  label: string;
}

export interface WorkoutDetail {
  workout_id: string;
  name: string;
  sport_type: string;
  estimated_duration_seconds: number | null;
  planned_tss: number | null;
  steps: WorkoutStep[];
  steps_available: boolean;
}

export interface ForecastRow {
  date: string;
  planned_tss: number;
  actual_tss: number;
  ctl: number;
  atl: number;
  tsb: number;
}

// ── Garmin workout builder ─────────────────────────────────────────────────────

export type WorkoutTargetType = "no_target" | "power_zone" | "power_watts";
export type WorkoutDurationType = "time" | "distance" | "lap_button";

export interface WorkoutTarget {
  type: WorkoutTargetType;
  zone?: number;       // 1–7 (for power_zone)
  watts_low?: number;  // (for power_watts)
  watts_high?: number;
}

export interface WorkoutPhase {
  duration_type: WorkoutDurationType;
  duration_seconds?: number;
  duration_meters?: number;
  target: WorkoutTarget;
}

export interface IntervalBlock {
  repetitions: number;
  work: WorkoutPhase;
  recovery?: WorkoutPhase | null;
}

export interface WorkoutIn {
  name: string;
  warmup?: WorkoutPhase | null;
  intervals: IntervalBlock[];
  cooldown?: WorkoutPhase | null;
}

export interface GarminWorkoutOut {
  workout_id: string;
  name: string;
  sport_type: string;
  estimated_duration_seconds: number | null;
  owner_id: number | null;
  planned_tss?: number | null;
  raw_payload?: WorkoutIn | null;
  raw?: Record<string, unknown> | null;
}

export interface ScheduleWorkoutIn {
  workout_id: string;
  date: string; // ISO date "YYYY-MM-DD"
}

// ── Biblioteca de entrenamientos ─────────────────────────────────────────────

export type WorkoutCategoryKey =
  | "recovery"
  | "endurance"
  | "tempo"
  | "sweet_spot"
  | "threshold"
  | "vo2max"
  | "anaerobic"
  | "sprints"
  | "strength"
  | "race_sim"
  | "test";

export interface WorkoutTemplate {
  id: number;
  owner_user_id: number | null;
  name: string;
  category: WorkoutCategoryKey;
  sport_type: string;
  description: string | null;
  duration_seconds: number;
  planned_tss: number | null;
  structure: WorkoutIn;
  is_active: boolean;
}

export interface PrescribedWorkout {
  workout_id: string;
  name: string;
  sport_type: string;
  estimated_duration_seconds: number | null;
  planned_tss: number | null;
  template_id: number;
  date: string;
}
