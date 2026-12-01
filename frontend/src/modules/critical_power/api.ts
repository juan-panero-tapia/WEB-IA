import { api } from "@/shared/api";

export type Trial = { duration_min: number; power_w: number };

export type Prediction = {
  duration_s: number;
  duration_label: string;
  power_w: number;
};

export type FitResult = {
  model: "2p" | "3p";
  cp_w: number;
  w_prime_j: number;
  w_prime_kj: number;
  p_max_w: number | null;
  r2: number | null;
  n_trials: number;
  predictions: Prediction[];
  warnings: string[];
  cp_per_kg?: number | null;
};

export type ProtocolGuide = {
  valid_range_s: number[];
  models: { id: string; name: string; params: string[]; best_for: string; min_trials: number; recommended_trials: string; valid_range: string; notes: string }[];
  pairs: { rank: number; times: string; verdict: string; reason: string }[];
  references: string[];
};

export async function fitCriticalPower(trials: Trial[], model: "2p" | "3p"): Promise<FitResult> {
  const { data } = await api.post("/critical-power/fit", {
    model,
    trials: trials.map((t) => ({ duration_s: t.duration_min * 60, power_w: t.power_w })),
  });
  return data.data as FitResult;
}

export async function getProtocolGuide(): Promise<ProtocolGuide> {
  const { data } = await api.get("/critical-power/protocols");
  return data.data as ProtocolGuide;
}
