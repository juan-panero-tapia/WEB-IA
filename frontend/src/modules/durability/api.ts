import { api } from "@/shared/api";

export interface DurabilityBlock {
  start_s: number;
  end_s: number;
  power_w: number;
  np_w: number;
  hr_bpm: number;
  ef: number;
  decoupling_pct: number;
}

export interface Window {
  start_s: number;
  end_s: number;
}

export interface DurabilityComparison {
  a_start_s: number;
  a_end_s: number;
  b_start_s: number;
  b_end_s: number;
  a_ef: number;
  b_ef: number;
  a_np_w: number;
  a_hr_bpm: number;
  b_np_w: number;
  b_hr_bpm: number;
  decoupling_pct: number;
}

export interface DurabilityResult {
  activity_id: number;
  name: string | null;
  date: string;
  duration_s: number;
  block_seconds: number;
  blocks: DurabilityBlock[];
  overall_ef: number;
  overall_decoupling_pct: number;
  verdict: string;
  warnings: string[];
  comparison: DurabilityComparison | null;
}

export interface DurabilityActivity {
  id: number;
  date: string;
  name: string | null;
  activity_type: string | null;
  duration_min: number;
}

export async function getDurabilityAccess(): Promise<{ allowed: boolean; user_id: number }> {
  const { data } = await api.get("/durability/access");
  return data.data;
}

export async function getDurabilityActivities(): Promise<DurabilityActivity[]> {
  const { data } = await api.get("/durability/activities");
  return data.data;
}

export async function analyzeDurability(
  activityId: number,
  blockSeconds: number,
  warmupS: number,
  cooldownS: number,
  options?: { split_s?: number; window_a?: Window; window_b?: Window },
): Promise<DurabilityResult> {
  const { data } = await api.post("/durability/analyze", {
    activity_id: activityId,
    block_seconds: blockSeconds,
    warmup_s: warmupS,
    cooldown_s: cooldownS,
    split_s: options?.split_s ?? null,
    window_a: options?.window_a ?? null,
    window_b: options?.window_b ?? null,
  });
  return data.data;
}
