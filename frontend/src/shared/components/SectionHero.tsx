import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

interface SectionHeroProps {
  badge?: string;
  title: string;
  description: ReactNode;
  chips?: string[];
  actions?: ReactNode;
  className?: string;
}

export default function SectionHero({ badge, title, description, chips = [], actions, className }: SectionHeroProps) {
  return (
    <div className={cn("relative overflow-hidden rounded-[1.75rem] border border-border bg-[radial-gradient(circle_at_top_left,_rgba(34,211,238,0.12),_transparent_28%),radial-gradient(circle_at_88%_18%,_rgba(245,158,11,0.12),_transparent_22%)] p-5 md:p-6", className)}>
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
      <div className="relative space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-3">
            {badge && <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-700 dark:text-cyan-300">{badge}</span>}
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>
            </div>
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        {chips.length > 0 && <div className="flex flex-wrap gap-2 text-xs">{chips.map((chip) => <span key={chip} className="rounded-full border border-border bg-background/70 px-3 py-1.5 font-medium">{chip}</span>)}</div>}
      </div>
    </div>
  );
}
