import { Palette } from "lucide-react";
import { useLocation } from "react-router-dom";

const DESIGN_UPDATED_AT = "2026-09-21T11:16:00";

const PAGE_MATCHERS: { label: string; patterns: RegExp[] }[] = [
  { label: "Dashboard", patterns: [/^\/dashboard(?:\/|$)/, /^\/athletes\/\d+\/overview(?:\/|$)/] },
  { label: "Entrenamiento", patterns: [/^\/training(?:\/|$)/, /^\/athletes\/\d+\/training(?:\/|$)/] },
  { label: "Peso", patterns: [/^\/weight(?:\/|$)/] },
  { label: "Sueno", patterns: [/^\/sleep(?:\/|$)/, /^\/athletes\/\d+\/sleep(?:\/|$)/] },
  { label: "Calendario", patterns: [/^\/calendario(?:\/|$)/] },
  { label: "Series Garmin", patterns: [/^\/workouts(?:\/|$)/] },
  { label: "Seguimiento diario", patterns: [/^\/wellness(?:\/|$)/] },
  { label: "Variables externas", patterns: [/^\/analysis(?:\/|$)/] },
  { label: "Tests de esfuerzo", patterns: [/^\/stress-tests(?:\/|$)/] },
  { label: "Informes", patterns: [/^\/reports(?:\/|$)/] },
  { label: "Fuerza", patterns: [/^\/strength(?:\/|$)/] },
  { label: "Academia", patterns: [/^\/academy(?:\/|$)/] },
  { label: "Atletas", patterns: [/^\/athletes(?:\/|$)/] },
  { label: "Claves de IA", patterns: [/^\/ai-keys(?:\/|$)/] },
  { label: "Mi perfil", patterns: [/^\/profile(?:\/|$)/] },
];

function formatDesignDate(isoDate: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoDate));
}

export default function PageDesignUpdateFooter() {
  const { pathname } = useLocation();
  const page = PAGE_MATCHERS.find((entry) => entry.patterns.some((pattern) => pattern.test(pathname)));

  if (!page) return null;

  return (
    <div className="mb-6 rounded-[1.5rem] border border-border/70 bg-background/75 px-4 py-3 shadow-sm backdrop-blur sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-500/20 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300">
            <Palette className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-medium tracking-tight">{page.label}</p>
            <p className="text-xs text-muted-foreground">
              Ultimo rediseno: {formatDesignDate(DESIGN_UPDATED_AT)}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center rounded-full border border-border bg-background/80 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          Rediseno
        </span>
      </div>
    </div>
  );
}
