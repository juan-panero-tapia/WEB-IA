/**
 * WorkoutLibraryPanel — biblioteca de sesiones a la izquierda del calendario.
 *
 * Cada tarjeta es arrastrable (HTML5 drag & drop) y también tiene un botón
 * "Programar" con selector de fecha como alternativa accesible.
 */
import { useMemo, useState } from "react";
import { CalendarPlus, Clock, Loader2, Search, Zap } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { useWorkoutTemplates } from "@/modules/integrations/hooks/useWorkoutTemplates";
import type { WorkoutCategoryKey, WorkoutTemplate } from "@/modules/integrations/types";

export const DRAG_MIME = "application/x-workout-template";

type CategoryMeta = {
  key: WorkoutCategoryKey;
  label: string;
  short: string;
  chip: string;
  dot: string;
};

export const CATEGORIES: CategoryMeta[] = [
  {
    key: "recovery",
    label: "Recuperación",
    short: "Z1",
    chip: "bg-sky-50 text-sky-700 border-sky-200",
    dot: "bg-sky-500",
  },
  {
    key: "endurance",
    label: "Fondo",
    short: "Z2",
    chip: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  {
    key: "tempo",
    label: "Tempo",
    short: "Z3",
    chip: "bg-lime-50 text-lime-700 border-lime-200",
    dot: "bg-lime-500",
  },
  {
    key: "sweet_spot",
    label: "Sweet Spot",
    short: "SST",
    chip: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
  },
  {
    key: "threshold",
    label: "Umbral",
    short: "FTP",
    chip: "bg-orange-50 text-orange-700 border-orange-200",
    dot: "bg-orange-500",
  },
  {
    key: "vo2max",
    label: "VO2max",
    short: "VO2",
    chip: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-500",
  },
  {
    key: "anaerobic",
    label: "Anaeróbico",
    short: "Z6",
    chip: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200",
    dot: "bg-fuchsia-500",
  },
  {
    key: "sprints",
    label: "Sprints",
    short: "Sprint",
    chip: "bg-yellow-50 text-yellow-800 border-yellow-200",
    dot: "bg-yellow-500",
  },
  {
    key: "strength",
    label: "Fuerza",
    short: "Fuerza",
    chip: "bg-stone-100 text-stone-700 border-stone-300",
    dot: "bg-stone-500",
  },
  {
    key: "race_sim",
    label: "Simulación CX",
    short: "CX",
    chip: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dot: "bg-indigo-500",
  },
  {
    key: "test",
    label: "Test",
    short: "Test",
    chip: "bg-violet-50 text-violet-700 border-violet-200",
    dot: "bg-violet-500",
  },
];

export const CATEGORY_ORDER = CATEGORIES.map((c) => c.key);

export function categoryMeta(key: string): CategoryMeta {
  return CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[0];
}

function fmtDuration(seconds: number | null | undefined): string {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m`;
  return `${m}m`;
}

/** "3×15' SST": el bloque de trabajo más relevante de la sesión. */
function structureSummary(template: WorkoutTemplate): string {
  const blocks = template.structure?.intervals ?? [];
  const meta = categoryMeta(template.category);
  if (blocks.length === 0) return meta.short;
  const main = blocks.reduce((best, block) => {
    const load =
      (block.repetitions || 1) * (block.work?.duration_seconds ?? 0);
    const bestLoad =
      (best.repetitions || 1) * (best.work?.duration_seconds ?? 0);
    return load > bestLoad ? block : best;
  }, blocks[0]);
  const reps = main.repetitions || 1;
  const minutes = Math.max(1, Math.round((main.work?.duration_seconds ?? 0) / 60));
  return `${reps > 1 ? `${reps}×` : ""}${minutes}' ${meta.short}`;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

interface WorkoutLibraryPanelProps {
  onPrescribe: (templateId: number, date: string) => Promise<void>;
}

export default function WorkoutLibraryPanel({ onPrescribe }: WorkoutLibraryPanelProps) {
  const { data: templates = [], isLoading, isError } = useWorkoutTemplates();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<WorkoutCategoryKey | "all">("all");
  const [scheduleFor, setScheduleFor] = useState<number | null>(null);
  const [dateDraft, setDateDraft] = useState(todayIso());
  const [pendingId, setPendingId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return templates
      .filter((t) => category === "all" || t.category === category)
      .filter((t) => !term || t.name.toLowerCase().includes(term));
  }, [templates, category, search]);

  const groups = useMemo(() => {
    const map = new Map<WorkoutCategoryKey, WorkoutTemplate[]>();
    for (const t of filtered) {
      if (!map.has(t.category)) map.set(t.category, []);
      map.get(t.category)!.push(t);
    }
    return CATEGORY_ORDER.filter((key) => map.has(key)).map((key) => ({
      meta: categoryMeta(key),
      items: map.get(key)!,
    }));
  }, [filtered]);

  const availableCategories = useMemo(
    () => new Set(templates.map((t) => t.category)),
    [templates]
  );

  async function prescribe(template: WorkoutTemplate) {
    if (!dateDraft) return;
    setPendingId(template.id);
    try {
      await onPrescribe(template.id, dateDraft);
      setScheduleFor(null);
    } catch {
      // El aviso de error lo muestra la página.
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 rounded-xl border bg-card/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Biblioteca</h2>
        <span className="text-[11px] text-muted-foreground">{filtered.length} sesiones</span>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar sesión…"
          className="h-8 pl-7 text-xs"
          aria-label="Buscar en la biblioteca"
        />
      </div>

      {/* Filtro por categoría */}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
            category === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border text-muted-foreground hover:bg-accent"
          }`}
        >
          Todas
        </button>
        {CATEGORIES.filter((c) => availableCategories.has(c.key)).map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setCategory(category === c.key ? "all" : c.key)}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
              category === c.key ? c.chip : "border-border text-muted-foreground hover:bg-accent"
            }`}
            title={c.label}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
            {c.label}
          </button>
        ))}
      </div>

      <div className="-mr-2 max-h-[70vh] flex-1 space-y-3 overflow-y-auto pr-2 lg:max-h-[calc(100vh-19rem)]">
        {isLoading && (
          <p className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando biblioteca…
          </p>
        )}
        {isError && (
          <p className="rounded border border-destructive/30 bg-destructive/5 px-2 py-3 text-xs text-destructive">
            No se pudo cargar la biblioteca.
          </p>
        )}
        {!isLoading && !isError && filtered.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Sin sesiones para este filtro.
          </p>
        )}

        {groups.map((group) => (
          <section key={group.meta.key} className="space-y-1.5">
            <div className="flex items-center gap-1.5 px-0.5">
              <span className={`h-1.5 w-1.5 rounded-full ${group.meta.dot}`} />
              <h3 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {group.meta.label}
              </h3>
              <span className="text-[10px] text-muted-foreground/70">{group.items.length}</span>
            </div>

            {group.items.map((template) => {
              const meta = categoryMeta(template.category);
              const busy = pendingId === template.id;
              return (
                <article
                  key={template.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_MIME, String(template.id));
                    e.dataTransfer.setData("text/plain", String(template.id));
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  className="group cursor-grab space-y-1.5 rounded-lg border bg-card p-2 shadow-sm transition-colors hover:border-primary/40 active:cursor-grabbing"
                  title={template.description ?? "Arrastra al calendario o pulsa Programar"}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <p className="text-xs font-medium leading-tight">{template.name}</p>
                    <span
                      className={`shrink-0 rounded border px-1 py-0.5 text-[9px] font-semibold leading-none ${meta.chip}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="h-3 w-3" />
                      {fmtDuration(template.duration_seconds)}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5 font-medium text-foreground/75">
                      <Zap className="h-3 w-3" />
                      {template.planned_tss != null ? Math.round(template.planned_tss) : "—"} TSS
                    </span>
                    <span className="ml-auto rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground/70">
                      {structureSummary(template)}
                    </span>
                  </div>

                  {scheduleFor === template.id ? (
                    <div className="flex items-center gap-1">
                      <Input
                        type="date"
                        value={dateDraft}
                        onChange={(e) => setDateDraft(e.target.value)}
                        className="h-7 flex-1 px-1 text-[11px]"
                        aria-label={`Fecha para ${template.name}`}
                      />
                      <Button
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => prescribe(template)}
                        disabled={busy || !dateDraft}
                      >
                        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : "OK"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-1.5 text-[11px]"
                        onClick={() => setScheduleFor(null)}
                        disabled={busy}
                      >
                        ×
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setScheduleFor(template.id);
                        setDateDraft(todayIso());
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-primary hover:underline"
                    >
                      <CalendarPlus className="h-3 w-3" />
                      Programar
                    </button>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>

      <p className="text-[10px] leading-snug text-muted-foreground">
        Arrastra una sesión a un día o pulsa <strong>Programar</strong>. Se crea en
        Garmin con sus series, su TSS y se añade al calendario.
      </p>
    </div>
  );
}
