import type { ActivityRecord } from "@/modules/integrations/types";

export function getIF(a: ActivityRecord): number | null {
  if (a.intensity_factor != null) return a.intensity_factor;
  if (a.raw_data?.icu_intensity != null) return Number(a.raw_data.icu_intensity) / 100;
  return null;
}

// Z1 slate · Z2 sky · Z3 emerald · Z4 amber · Z5 rose  (cool → warm)
const ZONE_CLASSES = [
  "bg-slate-500/10  text-slate-500  dark:text-slate-400  border-slate-500/20",
  "bg-sky-500/10    text-sky-600    dark:text-sky-400    border-sky-500/20",
  "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  "bg-amber-500/10  text-amber-600  dark:text-amber-400  border-amber-500/20",
  "bg-rose-500/10   text-rose-600   dark:text-rose-400   border-rose-500/20",
] as const;

export const IF_ZONE_LABELS = [
  "Z1 Recuperación",
  "Z2 Base aeróbica",
  "Z3 Tempo",
  "Z4 Umbral",
  "Z5 VO₂max+",
] as const;

export function ifZoneIndex(IF: number): number {
  if (IF < 0.55) return 0;
  if (IF < 0.75) return 1;
  if (IF < 0.90) return 2;
  if (IF < 1.05) return 3;
  return 4;
}

export function IFBadge({ value }: { value: number | null }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  const idx = ifZoneIndex(value);
  return (
    <span className={`inline-flex items-center justify-center rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums border whitespace-nowrap ${ZONE_CLASSES[idx]}`}>
      {value.toFixed(2)}
    </span>
  );
}
