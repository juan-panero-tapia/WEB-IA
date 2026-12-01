export interface SleepPoint {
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
  hrv: number | null;
  resting_hr: number | null;
  sleep_levels?: { time: string; phase: number; phase_name: string }[];
  heart_rate_series?: { time: string; bpm: number }[];
}

export interface SleepSummary {
  date: string | null;
  total_hours: number | null;
  deep_hours: number | null;
  rem_hours: number | null;
  light_hours: number | null;
  sleep_score: number | null;
  avg_total_hours_7d: number | null;
  avg_score_7d: number | null;
  avg_spo2: number | null;
  avg_heart_rate: number | null;
  avg_respiration: number | null;
  awake_count: number | null;
  hrv: number | null;
  resting_hr: number | null;
  avg_hrv_7d: number | null;
  avg_heart_rate_7d: number | null;
}

