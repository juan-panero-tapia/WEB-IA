import { useMemo, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import { useMySyncJobs, useTriggerSync, useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import CalendarioWidget from "@/modules/dashboard/widgets/CalendarioWidget";
import ActivityList from "@/modules/training/components/ActivityList";
import TrainingImportDialog from "@/modules/athletes/components/TrainingImportDialog";

const PER_PAGE = 20;

function startDate90dAgo(): string {
  const d = new Date();
  d.setDate(d.getDate() - 90);
  return d.toISOString().slice(0, 10);
}

export default function CalendarioPage() {
  const [page, setPage] = useState(1);
  const [importOpen, setImportOpen] = useState(false);
  // Fixed window: last 90 days. Stable across renders so memoised once.
  const startDate = useMemo(() => startDate90dAgo(), []);

  const { data: syncJobs = [] } = useMySyncJobs();
  const isSyncing = syncJobs.some((j) => j.status === "pending" || j.status === "running");
  const triggerSync = useTriggerSync();

  const { data: activitiesResp, isLoading: loadingActs } = useTrainingActivities(
    null,
    page,
    PER_PAGE,
    { startDate },
  );
  const activities = activitiesResp?.data ?? [];
  const total = activitiesResp?.meta.total ?? 0;

  function handleSync90d() {
    triggerSync.mutate({ services: ["garmin", "intervals_icu"], lookback_days: 90 });
  }

  function handleQuickSync() {
    triggerSync.mutate({ services: ["garmin", "intervals_icu"] });
  }

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Calendar Sync"
        title="Calendario y planificacion"
        description="Visualiza entrenamientos programados y sincroniza Garmin e Intervals desde una cabecera unificada."
        chips={["Calendario", "Garmin", "Intervals", "Sync"]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isSyncing && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-500" />
                Sincronizando…
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setImportOpen(true)}
              title="Importar archivos FIT, GPX o CSV de entrenamientos historicos"
            >
              Cargar entrenamientos
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSync90d}
              disabled={isSyncing || triggerSync.isPending}
              title="Descargar y sincronizar los últimos 90 días desde Garmin + Intervals"
            >
              Descargar 90d
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleQuickSync}
              disabled={isSyncing || triggerSync.isPending}
              title="Sincronizar únicamente lo nuevo desde la última actualización"
            >
              Actualizar
            </Button>
          </div>
        }
      />

      <CalendarioWidget isSyncing={isSyncing} />

      <ActivityList
        activities={activities}
        total={total}
        isLoading={loadingActs}
        page={page}
        perPage={PER_PAGE}
        onPageChange={(p) => setPage(p)}
      />

      <TrainingImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
