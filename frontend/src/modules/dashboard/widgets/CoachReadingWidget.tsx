import { Sparkles } from "lucide-react";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import CoachReadingCard from "@/modules/dynamics/components/CoachReadingCard";

export default function CoachReadingWidget() {
  const athleteId = useTrainingAthleteId();
  const { data, isLoading } = useTrainingActivities(athleteId, 1, 5);
  const latest = data?.data?.[0];

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-400">
          <Sparkles className="h-3.5 w-3.5" />
          Lectura del coach
        </div>
        <p className="mt-3 text-sm text-muted-foreground">Buscando tu última sesión…</p>
      </div>
    );
  }

  if (!latest) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-400">
          <Sparkles className="h-3.5 w-3.5" />
          Lectura del coach
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Importa una actividad para recibir la lectura del coach y ver tus récords.
        </p>
      </div>
    );
  }

  return <CoachReadingCard activityId={latest.id} userId={athleteId} compact />;
}
