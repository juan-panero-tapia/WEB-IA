import { api } from "@/shared/api";

export interface RoutePoint {
  distance_m: number;
  elevation_m: number;
}

export interface RouteData {
  name: string | null;
  points: RoutePoint[];
  total_distance_m: number;
  total_ascent_m: number;
  total_descent_m: number;
  min_elevation_m: number;
  max_elevation_m: number;
}

export interface SimParams {
  cp_w: number;
  w_prime_j: number;
  mass_kg: number;
  cda: number;
  crr: number;
  laps: number;
  aggressiveness: number;
  auto_balance: boolean;
  mode: "tt" | "cx";
  tau_s: number;
  recovery_model: "skiba" | "linear";
  bike_mass_kg: number;
  drivetrain_eff: number;
  temp_c: number;
  pressure_hpa: number;
  altitude_m: number;
  wind_speed_kmh: number;
  wind_from_deg: number;
  target_time_s: number | null;
}

export interface PlanPoint {
  distance_m: number;
  elevation_m: number;
  gradient_pct: number;
  power_w: number;
  speed_kmh: number;
  time_s: number;
  w_balance_kj: number;
}

export interface Climb {
  start_m: number;
  end_m: number;
  length_m: number;
  avg_gradient_pct: number;
  avg_power_w: number;
}

export interface PlanResult {
  points: PlanPoint[];
  required_avg_power_w: number | null;
  total_distance_m: number;
  total_time_s: number;
  avg_power_w: number;
  normalized_power_w: number;
  w_used_kj: number;
  w_end_kj: number;
  aggressiveness: number;
  laps: number;
  climbs: Climb[];
  warnings: string[];
}

export async function getAccess(): Promise<{ allowed: boolean; user_id: number }> {
  const { data } = await api.get("/race-sim/access");
  return data.data;
}

export async function uploadRoute(file: File): Promise<RouteData> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post("/race-sim/route", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.data as RouteData;
}

export async function planRace(points: RoutePoint[], params: SimParams): Promise<PlanResult> {
  const { data } = await api.post("/race-sim/plan", { points, params });
  return data.data as PlanResult;
}


export interface IntervalBlock {
  reps: number;
  work_s: number;
  power_pct: number;
  recovery_s: number;
  recovery_pct: number;
}

export interface IntervalPoint {
  time_s: number;
  power_w: number;
  w_balance_kj: number;
  phase: "work" | "recovery";
}

export interface BlockSummary {
  index: number;
  reps: number;
  work_s: number;
  power_w: number;
  recovery_s: number;
  recovery_w: number;
  cost_kj: number;
  min_balance_kj: number;
}

export interface IntervalResult {
  points: IntervalPoint[];
  blocks: BlockSummary[];
  total_time_s: number;
  total_work_kj: number;
  min_balance_kj: number;
  feasible: boolean;
  warnings: string[];
}

export async function planIntervals(
  cp_w: number,
  w_prime_j: number,
  tau_s: number,
  blocks: IntervalBlock[],
): Promise<IntervalResult> {
  const { data } = await api.post("/race-sim/intervals", { cp_w, w_prime_j, tau_s, blocks });
  return data.data as IntervalResult;
}
