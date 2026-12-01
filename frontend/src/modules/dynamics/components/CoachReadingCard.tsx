import { useState } from "react";
import { ArrowRight, Loader2, RefreshCw, Sparkles, Trophy } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { useCoachReading } from "../hooks/useCoachReading";

const VERDICT_LABELS: Record<string, string> = {
  "sin cambios": "sin cambios",
  "ajustar carga": "ajustar carga",
  descanso: "toca descanso",
  progresar: "a por más",
};

function formatSessionDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const text = date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface Props {
  activityId: number | null | undefined;
  userId?: number | null;
  compact?: boolean;
  className?: string;
}

export default function CoachReadingCard({ activityId, userId, compact = false, className }: Props) {
  const [refreshToken, setRefreshToken] = useState(0);
  const { data, isLoading, isError } = useCoachReading(userId, activityId, refreshToken);

  if (!activityId) return null;

  if (isLoading) {
    return (
      <div className={cn("rounded-2xl border border-border bg-card p-5 shadow-sm", className)}>
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-400">
          <Sparkles className="h-3.5 w-3.5" />
          Lectura del coach
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          El coach está leyendo tu sesión…
        </div>
      </div>
    );
  }

  if (isError || !data) return null;

  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card shadow-sm",
        compact ? "p-4" : "p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-400">
            <Sparkles className="h-3.5 w-3.5" />
            Lectura del coach
          </div>
          {formatSessionDate(data.date) ? (
            <p className="mt-1 text-[11px] font-medium text-muted-foreground">{formatSessionDate(data.date)}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setRefreshToken((value) => value + 1)}
          title="Generar de nuevo la lectura"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className={cn("mt-3 font-semibold leading-snug text-foreground", compact ? "text-base" : "text-lg")}>
        {data.headline}
      </p>

      <ul className={cn("mt-3 space-y-1.5", compact && "text-sm")}>
        {(data.bullets ?? []).map((bullet, index) => (
          <li key={`${index}-${bullet}`} className="flex gap-2 text-sm text-muted-foreground">
            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber-500" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
        <ArrowRight className="h-3.5 w-3.5" />
        {VERDICT_LABELS[data.verdict] ?? data.verdict}
      </div>

      {data.badge ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2.5">
          <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p className="text-sm font-medium leading-snug text-foreground">{data.badge}</p>
        </div>
      ) : null}

      <p className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground/70">
        {data.ai ? "Generado con IA" : "Resumen automático"}
      </p>
    </div>
  );
}
