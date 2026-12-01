export type Discipline = "cycling" | "running" | "swimming" | "walking" | "other";

export interface EvaluationRecord {
  type: "power" | "distance";
  key: string;
  label: string;
  value: number;
  previous: number;
  unit: "W" | "s";
  delta: number;
}

export interface EvaluationItem {
  activity_id: number;
  date: string;
  name: string | null;
  activity_type: string | null;
  discipline: Discipline;
  distance_meters: number | null;
  moving_time_seconds: number | null;
  avg_power_watts: number | null;
  normalized_power_watts: number | null;
  training_load: number | null;
  score: number | null;
  percentile: number | null;
  label: string | null;
  rank: number | null;
  rank_of: number | null;
  has_records: boolean;
  records: EvaluationRecord[];
  best_power: Record<string, number>;
  best_distance: Record<string, number>;
}

export interface BestPowerMark {
  type: "power";
  key: string;
  label: string;
  value: number;
  unit: "W";
  activity_id: number;
  date: string;
  name: string | null;
}

export interface DynamicsSummary {
  period_days: number;
  totals: {
    activities: number;
    distance_km: number;
    hours: number;
    tss: number;
    kilojoules: number;
  };
  by_discipline: Record<string, number>;
  recent_evaluations: EvaluationItem[];
  recent_records: Array<{
    activity_id: number;
    date: string;
    name: string | null;
    type: string;
    label: string;
    value: number;
    previous: number;
    unit: string;
    delta: number;
  }>;
  best_power: BestPowerMark[];
}

export interface ScoreCard {
  all_time: {
    value: number;
    display: string;
    activity_id: number;
    date: string;
    name: string | null;
  } | null;
  period: {
    value: number;
    display: string;
    activity_id: number;
    date: string;
    name: string | null;
  } | null;
}

export interface RecordBoardRow extends ScoreCard {
  type: "power" | "distance";
  key: string;
  label: string;
  unit: "W" | "s";
}

export interface RecordBoard {
  discipline: Discipline;
  period_days: number;
  power: RecordBoardRow[];
  distance: RecordBoardRow[];
  recent_records: Array<{
    activity_id: number;
    date: string;
    name: string | null;
    type: string;
    label: string;
    value: number;
    previous: number;
    unit: string;
    delta: number;
  }>;
}

export interface ContextRow {
  label: string;
  key: string;
  value: number | null;
  value_display?: string | null;
  best: number | null;
  best_display?: string | null;
  median: number | string | null;
  percentile: number | null;
  delta: number | null;
  rank?: number | null;
  rank_of?: number | null;
  vs_median_pct?: number | null;
  unit: "W" | "s";
}

export interface ActivityEvaluationReport {
  activity: {
    id: number;
    date: string;
    name: string | null;
    activity_type: string | null;
    distance_meters: number | null;
    moving_time_seconds: number | null;
  };
  discipline: Discipline;
  score: number | null;
  percentile: number | null;
  label: string | null;
  rank: number | null;
  rank_of: number | null;
  period_days: number | null;
  period_activities: number;
  records: EvaluationRecord[];
  has_records: boolean;
  power: ContextRow[];
  distance: ContextRow[];
  context: {
    np_percentile: number | null;
    tss_percentile: number | null;
    peer_count: number;
    peer_np_median: number | null;
    peer_tss_median: number | null;
  };
}

export interface PedalingActivity {
  activity_id: number;
  date: string;
  name: string | null;
  left_smoothness: number | null;
  right_smoothness: number | null;
  smoothness: number | null;
  left_torque: number | null;
  right_torque: number | null;
  torque: number | null;
  balance_left: number | null;
  balance_right: number | null;
  efficiency: number | null;
  cadence: number | null;
  avg_watts: number | null;
}

export interface PedalingDynamics {
  summary: {
    smoothness: number | null;
    left_smoothness: number | null;
    right_smoothness: number | null;
    torque: number | null;
    left_torque: number | null;
    right_torque: number | null;
    balance_left: number | null;
    efficiency: number | null;
    sessions: number;
  };
  trend: PedalingActivity[];
  scatter: Array<{ cadence: number; smoothness: number }>;
  detail: (PedalingActivity & {
    series: Array<{
      time: number | null;
      left_smoothness: number | null;
      right_smoothness: number | null;
      left_torque: number | null;
      right_torque: number | null;
      balance_left: number | null;
      cadence: number | null;
    }>;
  }) | null;
}

export interface RunningActivity {
  activity_id: number;
  date: string;
  name: string | null;
  activity_type: string | null;
  distance_meters: number | null;
  moving_time_seconds: number | null;
  avg_pace_seconds_per_km: number | null;
  is_race: boolean;
  in_period: boolean;
  vertical_oscillation_mm: number | null;
  ground_contact_time_ms: number | null;
  vertical_ratio_pct: number | null;
  step_length_mm: number | null;
  stride_length_mm: number | null;
  cadence_spm: number | null;
  avg_heart_rate: number | null;
  grade_adjusted_pace: number | null;
}

export interface RunningDynamics {
  summary: {
    runs: number;
    runs_in_period: number;
    vertical_oscillation_mm: number | null;
    ground_contact_time_ms: number | null;
    vertical_ratio_pct: number | null;
    step_length_mm: number | null;
    cadence_spm: number | null;
    races: number;
  };
  runs: RunningActivity[];
  races: RunningActivity[];
  detail: {
    activity_id: number;
    date: string | null;
    name: string | null;
    vertical_oscillation_mm: number | null;
    ground_contact_time_ms: number | null;
    vertical_ratio_pct: number | null;
    step_length_mm: number | null;
    cadence_spm: number | null;
    series: Array<{
      index: number;
      time: number | null;
      vertical_oscillation: number | null;
      ground_contact_time: number | null;
      vertical_ratio: number | null;
      step_length: number | null;
      cadence: number | null;
    }>;
  } | null;
}

export type CoachVerdict = "sin cambios" | "ajustar carga" | "descanso" | "progresar";

export interface CoachReading {
  activity_id: number;
  date: string | null;
  activity_name: string | null;
  headline: string;
  bullets: string[];
  verdict: CoachVerdict | string;
  badge: string;
  record: boolean;
  ai: boolean;
  generated_at: string | null;
}

