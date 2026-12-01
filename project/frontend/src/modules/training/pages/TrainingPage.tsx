import { Suspense, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronUp, FileUp, Loader2, Pencil, Plus, RefreshCw, RotateCcw, X } from "lucide-react";
import { useTrainingActivities, useSyncTraining, useMySyncConfig } from "@/modules/integrations/hooks/useIntegrations";
import ActivityList, { type ActivityRange, activityRangeStartDate } from "../components/ActivityList";
import HistoricalVolumeWidget from "@/modules/dashboard/widgets/HistoricalVolumeWidget";
import { Button } from "@/shared/components/ui/button";
import { useAuthStore } from "@/shared/auth.store";
import TrainingImportDialog from "@/modules/athletes/components/TrainingImportDialog";
import { useTrainingConfig } from "../useTrainingConfig";
import { WIDGET_REGISTRY, WIDGET_SECTIONS, getWidgetDef } from "@/modules/dashboard/widgetRegistry";
import type { WidgetSize } from "../useTrainingConfig";

interface Props {
  userId?: number | null;  // null / undefined = own data; number = admin viewing athlete
  athleteName?: string;
}

const PER_PAGE = 20;

function formatLastUpdated(ts: string | null) {
  if (!ts) return "Sin actualizaciones todavía";
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }).format(new Date(ts));
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// ── Edit mode widget card ──────────────────────────────────────────────────────

interface TrainingWidgetProps {
  id: string;
  size: WidgetSize;
  editMode: boolean;
  isFirst: boolean;
  isLast: boolean;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onToggleSize: () => void;
}

function TrainingWidget({
  id,
  size,
  editMode,
  isFirst,
  isLast,
  onRemove,
  onMoveUp,
  onMoveDown,
  onToggleSize,
}: TrainingWidgetProps) {
  const def = getWidgetDef(id);
  if (!def) return null;
  const Component = def.component;

  return (
    <div className={`relative group ${size === "full" ? "lg:col-span-2" : "lg:col-span-1"}`}>
      <Suspense
        fallback={
          <div className="flex min-h-[220px] items-center justify-center rounded-[1.5rem] border border-border/70 bg-background/80 p-6 text-sm text-muted-foreground shadow-sm backdrop-blur">
            Cargando widget...
          </div>
        }
      >
        <Component />
      </Suspense>

      {editMode && (
        <>
          {/* Dim overlay */}
          <div className="absolute inset-0 rounded-lg ring-2 ring-primary/40 bg-primary/5 pointer-events-none z-10" />

          {/* Size badge */}
          <button
            onClick={onToggleSize}
            title={size === "full" ? "Cambiar a media anchura" : "Cambiar a anchura completa"}
            className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-full bg-background border border-border shadow-sm px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:border-primary transition-colors"
          >
            {size === "full" ? (
              <>
                <span className="inline-flex w-3.5 h-2.5 border border-current rounded-sm" />
                Completo
              </>
            ) : (
              <>
                <span className="inline-flex w-2 h-2.5 border border-current rounded-sm" />
                Mitad
              </>
            )}
          </button>

          {/* Move + Remove controls */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-1">
            <button
              onClick={onMoveUp}
              disabled={isFirst}
              title="Mover arriba"
              className="p-1 rounded-md bg-background border border-border shadow-sm text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onMoveDown}
              disabled={isLast}
              title="Mover abajo"
              className="p-1 rounded-md bg-background border border-border shadow-sm text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onRemove}
              title="Eliminar del dashboard"
              className="p-1 rounded-md bg-background border border-red-200 shadow-sm text-red-400 hover:text-red-600 hover:border-red-400 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Add widget panel ───────────────────────────────────────────────────────────

function AddWidgetPanel({
  activeIds,
  onAdd,
}: {
  activeIds: Set<string>;
  onAdd: (id: string, size: WidgetSize) => void;
}) {
  const available = WIDGET_REGISTRY.filter((w) => !activeIds.has(w.id));

  if (available.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-center">
        <p className="text-sm text-muted-foreground">Ya tienes todos los widgets disponibles.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-border p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Plus className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">Añadir widgets</p>
      </div>
      <div className="space-y-4">
        {WIDGET_SECTIONS.map((section) => {
          const sectionWidgets = available.filter((w) => w.section === section.key);
          if (sectionWidgets.length === 0) return null;
          return (
            <div key={section.key}>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {section.label}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {sectionWidgets.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-tight">{w.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{w.description}</p>
                    </div>
                    <button
                      onClick={() => onAdd(w.id, w.defaultSize)}
                      className="shrink-0 flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-2.5 py-1 text-xs font-medium hover:bg-primary/90 transition-colors"
                    >
                      <Plus className="h-3 w-3" />
                      Añadir
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function TrainingPage({ userId = null, athleteName }: Props) {
  const user = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [editMode, setEditMode] = useState(() => searchParams.get("edit") === "1");
  const [range, setRange] = useState<ActivityRange>("90d");
  const [page, setPage] = useState(1);
  const [importOpen, setImportOpen] = useState(false);

  // `undefined` for "Todo": the request omits start_date and returns all history.
  const startDate = activityRangeStartDate(range);

  const { config, addWidget, removeWidget, toggleSize, moveWidget, resetConfig } =
    useTrainingConfig(user?.id ?? 0);
  // Paginated list of activities (20 per page)
  const { data: activitiesResp, isLoading: loadingActs } = useTrainingActivities(userId, page, PER_PAGE, { startDate });
  const activities = activitiesResp?.data ?? [];
  const total = activitiesResp?.meta.total ?? 0;

  const { sync, isSyncing } = useSyncTraining(180);
  const { data: syncConfig } = useMySyncConfig();

  const activeIds = new Set(config.widgets.map((w) => w.id));

  const lastUpdatedAt = (() => {
    const ts = [syncConfig?.last_intervals_sync_at, syncConfig?.last_garmin_sync_at]
      .filter((v): v is string => Boolean(v))
      .map((v) => new Date(v).getTime())
      .filter((v) => Number.isFinite(v));
    if (ts.length === 0) return null;
    return new Date(Math.max(...ts)).toISOString();
  })();

  const pageTitle = athleteName ? `Entrenamiento - ${athleteName}` : "Mi Entrenamiento";
  const introTitle = athleteName ? `Panel de gestion y analisis para ${athleteName}` : "Gestiona tu entrenamiento con mas contexto";
  const introText = athleteName
    ? "Revisa la carga del atleta, analiza el ejercicio con metricas conectadas y toma decisiones con apoyo de IA."
    : "Sincroniza Garmin e Intervals, analiza tu ejercicio por metricas y ajusta la planificacion con apoyo de IA.";

  useEffect(() => {
    const shouldEdit = searchParams.get("edit") === "1";
    setEditMode((current) => (current === shouldEdit ? current : shouldEdit));
  }, [searchParams]);

  function setTrainingEditMode(enabled: boolean) {
    setEditMode(enabled);
    const nextParams = new URLSearchParams(searchParams);
    if (enabled) {
      nextParams.set("edit", "1");
    } else {
      nextParams.delete("edit");
    }
    setSearchParams(nextParams, { replace: true });
  }

  function handleReset() {
    if (confirm("¿Restablecer los widgets a la configuración por defecto?")) {
      resetConfig();
    }
  }


  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-[1.75rem] border border-border bg-[radial-gradient(circle_at_top_left,_rgba(34,211,238,0.12),_transparent_28%),radial-gradient(circle_at_88%_18%,_rgba(245,158,11,0.12),_transparent_22%)] p-5 md:p-6">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
        <div className="relative space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-700 dark:text-cyan-300">
                AI Training Workspace
              </span>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">{introTitle}</h1>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{introText}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 ml-auto">
              <Button asChild variant="outline" size="sm">
                <Link to="/workouts">Abrir creador Garmin</Link>
              </Button>
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <FileUp className="mr-1.5 h-4 w-4" />
                Importar actividades
              </Button>
              {!userId && (
                <>
                  {editMode && (
                    <button
                      onClick={handleReset}
                      title="Restablecer configuración"
                      className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground border border-border hover:border-foreground/30 transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restablecer
                    </button>
                  )}
                  <Button
                    size="sm"
                    variant={editMode ? "default" : "outline"}
                    onClick={() => setTrainingEditMode(!editMode)}
                  >
                    <Pencil className="mr-1.5 h-4 w-4" />
                    {editMode ? "Listo" : "Personalizar widgets"}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-lg font-semibold">{pageTitle}</h2>
          <p className="text-xs text-muted-foreground">Analisis de carga, zonas, actividades y contexto de planificacion</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={sync} disabled={isSyncing} title="Descargar entrenamientos de los últimos 180 días (Garmin + Intervals)">
            {isSyncing ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <RefreshCw className="h-4 w-4 mr-1.5" />}
            {isSyncing ? "Sincronizando..." : "Actualizar"}
          </Button>
        </div>
      </div>

      {/* Edit mode banner */}
      {editMode && (
        <div className="rounded-lg bg-primary/5 border border-primary/20 px-4 py-2.5 flex items-center gap-3 text-sm">
          <Pencil className="h-4 w-4 text-primary shrink-0" />
          <span className="text-muted-foreground">
            Modo edición activo — mueve, redimensiona o elimina widgets. Añade nuevos desde el panel de abajo.
          </span>
        </div>
      )}

      {/* Widget grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {config.widgets.map((wc, idx) => (
          <TrainingWidget
            key={wc.id}
            id={wc.id}
            size={wc.size}
            editMode={editMode}
            isFirst={idx === 0}
            isLast={idx === config.widgets.length - 1}
            onRemove={() => removeWidget(wc.id)}
            onMoveUp={() => moveWidget(wc.id, "up")}
            onMoveDown={() => moveWidget(wc.id, "down")}
            onToggleSize={() => toggleSize(wc.id)}
          />
        ))}

        {config.widgets.length === 0 && !editMode && (
          <div className="lg:col-span-2 rounded-xl border border-dashed border-border p-12 text-center space-y-3">
            <p className="text-sm font-medium text-muted-foreground">No hay widgets configurados.</p>
            <Button size="sm" variant="outline" onClick={() => setTrainingEditMode(true)} className="gap-1.5">
              <Pencil className="h-3.5 w-3.5" />
              Personalizar widgets
            </Button>
          </div>
        )}
      </div>

      {/* Add widget panel — only in edit mode */}
      {editMode && (
        <AddWidgetPanel
          activeIds={activeIds}
          onAdd={(id, size) => addWidget(id, size)}
        />
      )}


      {/* La lista de actividades es un widget (recent-activities): se añade/quita desde Personalizar widgets. */}

      <TrainingImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
