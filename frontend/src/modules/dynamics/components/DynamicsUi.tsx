import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

export function fmtNum(value: number | null | undefined, digits = 0, suffix = ""): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}${suffix}`;
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function fmtPace(secondsPerKm: number | null | undefined): string {
  if (secondsPerKm == null || !Number.isFinite(secondsPerKm)) return "—";
  return `${fmtDuration(secondsPerKm)}/km`;
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric" }).format(
    new Date(`${value}T00:00:00`),
  );
}

export function scoreColor(percentile: number | null | undefined): string {
  if (percentile == null) return "text-muted-foreground";
  if (percentile >= 90) return "text-emerald-600 dark:text-emerald-400";
  if (percentile >= 75) return "text-cyan-600 dark:text-cyan-400";
  if (percentile >= 50) return "text-blue-600 dark:text-blue-400";
  if (percentile >= 25) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

export function scoreBackground(percentile: number | null | undefined): string {
  if (percentile == null) return "bg-muted";
  if (percentile >= 90) return "bg-emerald-500/10 border-emerald-500/30";
  if (percentile >= 75) return "bg-cyan-500/10 border-cyan-500/30";
  if (percentile >= 50) return "bg-blue-500/10 border-blue-500/30";
  if (percentile >= 25) return "bg-amber-500/10 border-amber-500/30";
  return "bg-rose-500/10 border-rose-500/30";
}

export function Metric({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-lg border bg-background/60 p-3", className)}>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums leading-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function periodLabel(days: number | null | undefined, short = false): string {
  if (days == null) return short ? "histórico" : "todo el historial";
  return short ? `${days} d` : `los últimos ${days} días`;
}

/** Posición "TOP N" a partir del percentil (P80 -> TOP 20). */
export function topPercent(percentile: number | null | undefined): number | null {
  if (percentile == null || !Number.isFinite(percentile)) return null;
  return Math.max(1, Math.round(100 - percentile));
}

export function PercentilePill({
  percentile,
  periodDays,
}: {
  percentile: number | null | undefined;
  periodDays?: number | null;
}) {
  if (percentile == null) return null;
  const rounded = Math.round(percentile);
  const top = topPercent(percentile);
  const isTop = percentile >= 80 && top != null;
  const period = periodLabel(periodDays);
  return (
    <span
      title={
        `Ranking ${percentile.toFixed(1).replace(".", ",")}: superas al ${percentile.toFixed(1).replace(".", ",")} % ` +
        `de tus sesiones (${period})` +
        (isTop ? ` · TOP ${top}` : "")
      }
      className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", scoreBackground(percentile), scoreColor(percentile))}
    >
      {isTop ? `TOP ${top}` : `P${rounded}`}
    </span>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-4 text-sm text-muted-foreground">{children}</p>;
}
