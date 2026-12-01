import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useScopedPowerCurve, useScopedSpeedCurve } from "@/modules/form/hooks/useForm";
import type { PowerCurvePoint } from "@/modules/form/types";
import { fitCriticalPower, type FitResult, type Trial } from "./api";

/**
 * Estima CP y W' a partir de los mejores esfuerzos reales de las actividades.
 *
 * Se usan duraciones dentro del rango identificable del modelo (2-20 min):
 * 3, 5, 12 y 20 min, con 8 y 15 min como respaldo si alguna no existe.
 */

export const CP_TRIAL_SECONDS = [180, 300, 720, 1200];
const CP_FALLBACK_SECONDS = [180, 300, 480, 600, 900, 1200];

export interface CpTrial extends Trial {
  date: string | null;
  durationSeconds: number;
}

function pickDurations(points: PowerCurvePoint[]): PowerCurvePoint[] {
  const valid = points
    .filter((p) => p.watts != null && p.duration_seconds >= 120 && p.duration_seconds <= 1200)
    .sort((a, b) => a.duration_seconds - b.duration_seconds);

  const preferred = CP_TRIAL_SECONDS.map((secs) => valid.find((p) => p.duration_seconds === secs)).filter(
    (p): p is PowerCurvePoint => Boolean(p),
  );
  if (preferred.length >= 2) return preferred.slice(0, 4);

  const fallback = CP_FALLBACK_SECONDS.map((secs) => valid.find((p) => p.duration_seconds === secs)).filter(
    (p): p is PowerCurvePoint => Boolean(p),
  );
  if (fallback.length >= 2) return fallback.slice(0, 4);

  return valid.slice(0, 4);
}

export function buildTrialsFromCurve(points: PowerCurvePoint[]): CpTrial[] {
  return pickDurations(points).map((p) => ({
    duration_min: p.duration_seconds / 60,
    power_w: Math.round(p.watts ?? 0),
    date: p.date,
    durationSeconds: p.duration_seconds,
  }));
}

export async function fitTrials(trials: CpTrial[], model: "2p" | "3p"): Promise<FitResult> {
  return fitCriticalPower(
    trials.map((t) => ({ duration_min: t.duration_min, power_w: t.power_w })),
    model,
  );
}

/** Curva de potencia (mejores esfuerzos) de los últimos `days` días. */
export function usePowerCurveForCp(
  days: number,
  athleteId?: number | null,
  extra?: { discipline?: "road" | "mtb" | "gravel" | "indoor" | "all"; powerMeter?: string },
) {
  return useScopedPowerCurve(athleteId ?? null, { days, ...extra });
}

/** CP/W' calculados sin intervención del usuario (para el widget del dashboard). */
export function useCriticalPowerEstimate(days: number, model: "2p" | "3p", athleteId?: number | null) {
  const curve = useScopedPowerCurve(athleteId ?? null, { days });

  const trials = useMemo(() => buildTrialsFromCurve(curve.data ?? []), [curve.data]);
  const minTrials = model === "2p" ? 2 : 3;
  const canFit = trials.length >= minTrials;
  const signature = trials.map((t) => `${t.durationSeconds}:${t.power_w}`).join("|");

  const fit = useQuery<FitResult>({
    queryKey: ["critical-power-fit", days, model, signature],
    queryFn: () => fitTrials(trials, model),
    enabled: canFit,
    staleTime: 5 * 60 * 1000,
  });

  return { curve, trials, fit, canFit, minTrials, signature };
}


/* ---------- Carrera: velocidad crítica (CS) y D' ---------- */

/** Curva de velocidad (carrera) de los últimos `days` días. */
export function useSpeedCurveForCs(days: number, athleteId?: number | null, sport: "running" | "swimming" = "running") {
  return useScopedSpeedCurve(athleteId ?? null, { days, sport });
}

export interface CsPoint {
  durationSeconds: number;
  durationMin: number;
  speedMps: number;
  distanceM: number;
  label: string;
}

export interface CsResult {
  cs_mps: number;
  cs_kmh: number;
  d_prime_m: number;
  r2: number | null;
  points: CsPoint[];
  predictions: { label: string; seconds: number }[];
}

const CS_DURATIONS_RUN = [180, 300, 720, 1200];
const CS_DURATIONS_SWIM = [120, 300, 600, 1200];

export function buildCsPoints(
  curve: { duration_seconds: number; label: string; mps: number | null; distance_m: number | null }[],
  sport: "running" | "swimming" = "running",
): CsPoint[] {
  const durations = sport === "swimming" ? CS_DURATIONS_SWIM : CS_DURATIONS_RUN;
  return durations.map((secs) => {
    const p = curve.find((c) => c.duration_seconds === secs && c.mps != null);
    if (!p || p.mps == null) return null;
    return {
      durationSeconds: secs,
      durationMin: secs / 60,
      speedMps: p.mps,
      distanceM: p.distance_m ?? p.mps * secs,
      label: p.label,
    };
  }).filter((p): p is CsPoint => Boolean(p));
}

export function fitCs(points: CsPoint[], sport: "running" | "swimming" = "running"): CsResult | null {
  if (points.length < 2) return null;
  const xs = points.map((p) => p.durationSeconds);
  const ys = points.map((p) => p.distanceM);
  const n = xs.length;
  const xb = xs.reduce((a, b) => a + b, 0) / n;
  const yb = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i += 1) {
    sxy += (xs[i] - xb) * (ys[i] - yb);
    sxx += (xs[i] - xb) ** 2;
  }
  if (sxx === 0) return null;
  const cs = sxy / sxx;
  const dPrime = yb - cs * xb;
  let ssr = 0;
  let sst = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = cs * xs[i] + dPrime;
    ssr += (ys[i] - pred) ** 2;
    sst += (ys[i] - yb) ** 2;
  }
  const r2 = n > 2 && sst > 0 ? 1 - ssr / sst : null;
  const races = sport === "swimming"
    ? [
        { label: "400 m", meters: 400 },
        { label: "1.500 m", meters: 1500 },
        { label: "3.800 m", meters: 3800 },
      ]
    : [
        { label: "5 km", meters: 5000 },
        { label: "10 km", meters: 10000 },
        { label: "Media maratón", meters: 21097 },
      ];
  return {
    cs_mps: cs,
    cs_kmh: cs * 3.6,
    d_prime_m: dPrime,
    r2,
    points,
    predictions: races.map((r) => ({ label: r.label, seconds: (r.meters - dPrime) / cs })),
  };
}
