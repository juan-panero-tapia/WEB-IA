import type { TrainingZone } from "./types";

export const POWER_ZONE_LABELS = ["Z1 Recuperación", "Z2 Base", "Z3 Tempo", "Z4 Umbral", "Z5 VO2max"];
export const POWER_ZONE_PCT = [0.55, 0.75, 0.9, 1.05, 1.25];
export const HR_ZONE_LABELS = ["Z1 Recuperación", "Z2 Aeróbico", "Z3 Tempo", "Z4 Umbral", "Z5 VO2max"];
export const HR_ZONE_PCT = [0.6, 0.7, 0.8, 0.9, 1.0];

export function buildPowerZones(ftp: number): TrainingZone[] {
  let prev = 0;
  return POWER_ZONE_PCT.map((pct, i) => {
    const to = i === POWER_ZONE_PCT.length - 1 ? null : Math.round(ftp * pct);
    const zone = { zone: i + 1, from_value: prev, to_value: to };
    prev = to != null ? to + 1 : prev;
    return zone;
  });
}

export function buildHrZones(maxHr: number): TrainingZone[] {
  let prev = 0;
  return HR_ZONE_PCT.map((pct, i) => {
    const to = i === HR_ZONE_PCT.length - 1 ? null : Math.round(maxHr * pct);
    const zone = { zone: i + 1, from_value: prev, to_value: to };
    prev = to != null ? to + 1 : prev;
    return zone;
  });
}
