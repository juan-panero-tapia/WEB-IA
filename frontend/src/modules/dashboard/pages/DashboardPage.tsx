import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Pencil, Plus, RefreshCw, RotateCcw, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import {
  useMyCredentials,
  useMySyncConfig,
  useMySyncJobs,
  useTriggerSync,
} from "@/modules/integrations/hooks/useIntegrations";
import { useAuthStore } from "@/shared/auth.store";
import { useActiveAthleteId } from "@/shared/activeAthlete";
import { Button } from "@/shared/components/ui/button";
import { useDashboardConfig } from "../useDashboardConfig";
import { WIDGET_REGISTRY, WIDGET_SECTIONS, getWidgetDef } from "../widgetRegistry";
import type { WidgetSize } from "../useDashboardConfig";


function formatLastUpdated(ts: string | null) {
  if (!ts) return "Sin actualizaciones todavía";
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts));
}

// ── Edit mode widget card ──────────────────────────────────────────────────────

interface DashboardWidgetProps {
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

function DashboardWidget({
  id,
  size,
  editMode,
  isFirst,
  isLast,
  onRemove,
  onMoveUp,
  onMoveDown,
  onToggleSize,
}: DashboardWidgetProps) {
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
        <p className="text-sm text-muted-foreground">Ya tienes todos los widgets disponibles en el dashboard.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-border p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Plus className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">Añadir widgets</p>
      </div>
<div className="space-y-4 bg-gradient-to-br from-red-200 to-red-400 dark:from-red-700 dark:to-red-900">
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

// ── Main dashboard page ────────────────────────────────────────────────────────

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editMode, setEditMode] = useState(() => searchParams.get("edit") === "1");
  const [syncError, setSyncError] = useState("");
  const [syncMessage, setSyncMessage] = useState("");
  const hadRunningJobRef = useRef(false);

  const { config, addWidget, removeWidget, toggleSize, moveWidget, resetConfig } =
    useDashboardConfig(user?.id ?? 0);
  const { data: syncConfig } = useMySyncConfig();
  const { data: syncJobs } = useMySyncJobs();
  const { data: credentials } = useMyCredentials();
  const triggerSync = useTriggerSync();

  const activeIds = new Set(config.widgets.map((w) => w.id));
  const activeAthleteId = useActiveAthleteId();
  const hiddenForAthlete = new Set(["measurements", "year-progressions", "historical-volume", "wellness-survey"]);
  const visibleWidgets = activeAthleteId
    ? config.widgets.filter((w) => !hiddenForAthlete.has(w.id))
    : config.widgets;
  const hasRunningJob = syncJobs?.some((job) => job.status === "pending" || job.status === "running") ?? false;
  const anyConfigured = credentials?.some((cred) => cred.is_configured) ?? false;
  const syncSources = [
    { label: "Garmin", value: syncConfig?.last_garmin_sync_at ?? null },
    { label: "Intervals.icu", value: syncConfig?.last_intervals_sync_at ?? null },
  ];
  const lastUpdatedAt = useMemo(() => {
    const timestamps = [syncConfig?.last_intervals_sync_at, syncConfig?.last_garmin_sync_at]
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(value).getTime())
      .filter((value) => Number.isFinite(value));
    if (timestamps.length === 0) return null;
    return new Date(Math.max(...timestamps)).toISOString();
  }, [syncConfig?.last_garmin_sync_at, syncConfig?.last_intervals_sync_at]);

  useEffect(() => {
    const shouldEdit = searchParams.get("edit") === "1";
    setEditMode((current) => (current === shouldEdit ? current : shouldEdit));
  }, [searchParams]);

  function setDashboardEditMode(enabled: boolean) {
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
    if (confirm("¿Restablecer el dashboard a la configuración por defecto?")) {
      resetConfig();
    }
  }

  async function handleSync90d() {
    setSyncError("");
    setSyncMessage("");
    try {
      await triggerSync.mutateAsync({ services: ["garmin", "intervals_icu"], lookback_days: 90 });
      setSyncMessage("Descarga de 90 días lanzada. El dashboard se actualizará al terminar.");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setSyncError(typeof detail === "string" ? detail : "No se pudo lanzar la descarga");
    }
  }

  useEffect(() => {
    if (hasRunningJob) {
      hadRunningJobRef.current = true;
      setSyncMessage("Actualizando datos del dashboard...");
      return;
    }

    if (!hadRunningJobRef.current) return;

    hadRunningJobRef.current = false;
    setSyncMessage("Datos actualizados. Refrescando dashboard...");
    queryClient.invalidateQueries({ queryKey: ["sync-config"] });
    queryClient.invalidateQueries({ queryKey: ["sync-jobs"] });
    queryClient.invalidateQueries({ queryKey: ["integration-credentials"] });
    queryClient.invalidateQueries({ queryKey: ["my-activities"] });
    queryClient.invalidateQueries({ queryKey: ["training-summary"] });
    queryClient.invalidateQueries({ queryKey: ["form-summary"] });
    queryClient.invalidateQueries({ queryKey: ["form-timeline"] });
    queryClient.invalidateQueries({ queryKey: ["power-curve"] });
    queryClient.invalidateQueries({ queryKey: ["athlete-power-curve"] });
    queryClient.invalidateQueries({ queryKey: ["sleep-summary"] });
    queryClient.invalidateQueries({ queryKey: ["sleep-timeline"] });
    queryClient.invalidateQueries({ queryKey: ["my-weight"] });
    queryClient.invalidateQueries({ queryKey: ["wellness-today"] });
    queryClient.invalidateQueries({ queryKey: ["my-wellness"] });
    queryClient.invalidateQueries({ queryKey: ["my-training-comments"] });
    queryClient.invalidateQueries({ queryKey: ["my-performance-factors"] });
  }, [hasRunningJob, queryClient]);

  async function handleRefreshAll() {
    setSyncError("");
    setSyncMessage("");
    try {
      await triggerSync.mutateAsync({ services: null });
      setSyncMessage("Sincronización lanzada. El dashboard se actualizará al terminar.");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setSyncError(typeof detail === "string" ? detail : "No se pudo actualizar todo");
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-[1.75rem] border border-sky-200 bg-gradient-to-br from-sky-100 via-sky-200 to-blue-300 p-5 md:p-6 dark:border-sky-900/50 dark:from-sky-950 dark:via-blue-950 dark:to-slate-950">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-500/60 to-transparent" />
        <div className="relative space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="inline-flex items-center rounded-full border border-blue-600/25 bg-white/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-800 dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-200">
              Performance Intelligence Hub
            </span>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={handleSync90d}
                disabled={!anyConfigured || hasRunningJob || triggerSync.isPending}
              >
                Descargar 90d
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleRefreshAll}
                disabled={!anyConfigured || hasRunningJob || triggerSync.isPending}
                className="gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${hasRunningJob || triggerSync.isPending ? "animate-spin" : ""}`} />
                {hasRunningJob ? "Actualizando..." : triggerSync.isPending ? "Lanzando..." : "Actualizar todo"}
              </Button>
              {editMode && (
                <button
                  onClick={handleReset}
                  title="Restablecer configuración"
                  className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-300/80 hover:border-slate-400 transition-colors dark:text-slate-300 dark:border-slate-700 dark:hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restablecer
                </button>
              )}
              <Button
                size="sm"
                variant={editMode ? "default" : "outline"}
                onClick={() => setDashboardEditMode(!editMode)}
                className="gap-1.5"
              >
                <Pencil className="h-3.5 w-3.5" />
                {editMode ? "Listo" : "Personalizar widgets"}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 grow">
              <h1 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Dashboard de rendimiento y gestion con IA
              </h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-700 dark:text-slate-300">
                Bienvenido, {user?.email}. Gestiona tu rendimiento a medida con tus gráficas.
              </p>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-white/80 bg-white/70 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] whitespace-nowrap">
                Estado de sincronizacion
              </p>
              <p className="whitespace-nowrap">
                Ultima actualizacion: <span className="font-medium text-slate-900 dark:text-slate-100">{formatLastUpdated(lastUpdatedAt)}</span>
              </p>
              {syncSources.map((source) => (
                <div
                  key={source.label}
                  className="whitespace-nowrap rounded-full border border-slate-200 bg-white px-2 py-0.5 dark:border-white/10 dark:bg-white/10"
                >
                  <span className="font-medium text-slate-900 dark:text-slate-100">{source.label}</span>
                  {": "}
                  {formatLastUpdated(source.value)}
                </div>
              ))}
            </div>
          </div>

          {syncMessage && <p className="text-xs text-slate-700 dark:text-slate-300">{syncMessage}</p>}
          {syncError && <p className="text-xs text-destructive">{syncError}</p>}
          {!anyConfigured && (
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Configura Garmin o Intervals.icu para poder actualizar todos los datos.
            </p>
          )}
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
        {visibleWidgets.map((wc, idx) => (
          <DashboardWidget
            key={wc.id}
            id={wc.id}
            size={wc.size}
            editMode={editMode}
            isFirst={idx === 0}
            isLast={idx === visibleWidgets.length - 1}
            onRemove={() => removeWidget(wc.id)}
            onMoveUp={() => moveWidget(wc.id, "up")}
            onMoveDown={() => moveWidget(wc.id, "down")}
            onToggleSize={() => toggleSize(wc.id)}
          />
        ))}

        {config.widgets.length === 0 && !editMode && (
          <div className="lg:col-span-2 rounded-xl border border-dashed border-border p-12 text-center space-y-3">
            <p className="text-sm font-medium text-muted-foreground">Tu dashboard está vacío.</p>
            <Button size="sm" variant="outline" onClick={() => setDashboardEditMode(true)} className="gap-1.5">
              <Pencil className="h-3.5 w-3.5" />
              Personalizar dashboard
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
    </div>
  );
}
