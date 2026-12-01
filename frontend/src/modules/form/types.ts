export interface FormPoint {
  date: string;
  source: string;
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  hrv: number | null;
  resting_hr: number | null;
  synced_at: string;
}

export interface PowerCurvePoint {
  duration_seconds: number;
  label: string;
  watts: number | null;
  date: string | null;
}

export interface PowerCurveQuery {
  days?: number;
  offsetDays?: number;
  activityId?: number;
  sport?: "cycling" | "running" | "swimming" | "all";
  discipline?: "road" | "mtb" | "gravel" | "indoor" | "all";
  powerMeter?: string;
}

export interface PowerMeter {
  power_meter: string;
  activities: number;
}

export interface SpeedCurvePoint {
  duration_seconds: number;
  label: string;
  mps: number | null;
  kmh: number | null;
  distance_m: number | null;
  date: string | null;
}

export interface FormSummary {
  date: string | null;
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  hrv: number | null;
  resting_hr: number | null;
  hrv_rolling7: number | null;
  rhr_rolling7: number | null;
}
