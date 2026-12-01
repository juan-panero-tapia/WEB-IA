import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronUp, FileDown, FileUp, Loader2, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useExportTrainingActivities, useTrainingSummary } from "@/modules/integrations/hooks/useIntegrations";
import { type DateRange, rangeToStartDate, rangeToWeeks } from "../components/DateRangeFilter";
import { Button } from "@/shared/components/ui/button";
import { useTrainingOverviewReport, useAthleteTrainingOverviewReport } from "@/modules/reports/hooks/useReports";
import TrainingImportDialog from "@/modules/athletes/components/TrainingImportDialog";
import { useAuthStore } from "@/shared/auth.store";
import { useTrainingConfig } from "../useTrainingConfig";
import { TrainingAthleteContext, TrainingReadOnlyContext } from "../athleteContext";
import { useActiveAthleteId, useActiveAthleteReadOnly } from "@/shared/activeAthlete";
import { WIDGET_REGISTRY, WIDGET_SECTIONS, getWidgetDef } from "@/modules/dashboard/widgetRegistry";
import type { WidgetSize } from "../useTrainingConfig";

interface Props {
  userId?: number | null;  // null / undefined = own data; number = admin/coach viewing athlete
  athleteName?: string;
  readOnly?: boolean;      // coach view: hide import/export write actions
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

export default function TrainingPage({ userId = null, athleteName, readOnly = false }: Props) {
  const activeAthleteId = useActiveAthleteId();
  const activeReadOnly = useActiveAthleteReadOnly();
  const scopeId = userId ?? activeAthleteId;
  const scopeReadOnly = readOnly || activeReadOnly;
  const user = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [editMode, setEditMode] = useState(() => searchParams.get("edit") === "1");
  const [range] = useState<DateRange>("90d");
  const [importOpen, setImportOpen] = useState(false);

  const weeks = rangeToWeeks(range);
  const days = weeks * 7;
  const startDate = rangeToStartDate(range);

  const { config, addWidget, removeWidget, toggleSize, moveWidget, resetConfig } =
    useTrainingConfig(user?.id ?? 0);
  useTrainingSummary(scopeId, weeks);

  const ownReport      = useTrainingOverviewReport(days);
  const athleteReport  = useAthleteTrainingOverviewReport(scopeId ?? 0, days);
  const { download: downloadPdf, isLoading: pdfLoading } = scopeId ? athleteReport : ownReport;
  const exportMutation = useExportTrainingActivities(scopeId);

  const activeIds = new Set(config.widgets.map((w) => w.id));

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

  const downloadExport = () => {
    exportMutation.mutate({
      startDate: startDate ?? "2000-01-01",
      endDate: todayIso(),
    });
  };

  return (
    <TrainingReadOnlyContext.Provider value={scopeReadOnly}>
    <TrainingAthleteContext.Provider value={scopeId ?? null}>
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

            <div className="flex flex-wrap gap-2">
              {!scopeReadOnly && (
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <FileUp className="mr-1.5 h-4 w-4" />
                  Importar actividades
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={downloadPdf} disabled={pdfLoading}>
                {pdfLoading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileDown className="mr-1.5 h-4 w-4" />}
                Descargar PDF
              </Button>
              {!scopeReadOnly && (
              <div className="flex flex-col items-end gap-0.5">
                <Button variant="outline" size="sm" onClick={downloadExport} disabled={exportMutation.isPending}>
                  {exportMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileDown className="mr-1.5 h-4 w-4" />}
                  Exportar TCX ZIP
                </Button>
                {exportMutation.isError && (
                  <span className="text-[11px] text-destructive">
                    {(exportMutation.error as { response?: { status?: number } })?.response?.status === 404
                      ? "Sin actividades en el rango seleccionado"
                      : "Error al exportar. Intenta de nuevo."}
                  </span>
                )}
              </div>
              )}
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

      {/* Edit mode banner */}
      {editMode && !scopeReadOnly && (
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
            editMode={editMode && !scopeReadOnly}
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
      {editMode && !scopeReadOnly && (
        <AddWidgetPanel
          activeIds={activeIds}
          onAdd={(id, size) => addWidget(id, size)}
        />
      )}

      {!scopeReadOnly && <TrainingImportDialog open={importOpen} onClose={() => setImportOpen(false)} />}
    </div>
    </TrainingAthleteContext.Provider>
    </TrainingReadOnlyContext.Provider>
  );
}
