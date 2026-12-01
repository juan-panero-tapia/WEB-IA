import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { useRunningDynamics } from "@/modules/dynamics/hooks/useDynamics";
import { Metric, fmtDate, fmtNum, fmtPace } from "@/modules/dynamics/components/DynamicsUi";

export default function RunningDynamicsWidget() {
  const athleteId = useTrainingAthleteId();
  const { data, isLoading } = useRunningDynamics(athleteId, { days: 365 });
  const summary = data?.summary;
  const runs = (data?.runs ?? []).slice(0, 6);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Dinámica de carrera</CardTitle>
        <p className="text-xs text-muted-foreground">
          Oscilación vertical, contacto con el suelo, ratio vertical, zancada y cadencia de tus carreras.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Cargando dinámica de carrera…</p>
        ) : !summary || summary.runs === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            Sin datos de dinámica de carrera. Se muestran en cuanto haya actividades de running con
            métricas de Garmin (oscilación, contacto, ratio, zancada o cadencia).
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <Metric label="Oscilación vertical" value={fmtNum(summary.vertical_oscillation_mm, 1, " mm")} />
              <Metric label="Contacto con el suelo" value={fmtNum(summary.ground_contact_time_ms, 0, " ms")} />
              <Metric label="Ratio vertical" value={fmtNum(summary.vertical_ratio_pct, 1, " %")} />
              <Metric label="Zancada" value={fmtNum(summary.step_length_mm, 0, " mm")} />
              <Metric label="Cadencia" value={fmtNum(summary.cadence_spm, 1, " spm")} />
              <Metric
                label="Carreras"
                value={summary.runs_in_period}
                hint={`${summary.races} carreras · ${summary.runs} totales`}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">Sesión</th>
                    <th className="py-1.5 pr-3 font-medium">Ritmo</th>
                    <th className="py-1.5 pr-3 font-medium">Oscil.</th>
                    <th className="py-1.5 pr-3 font-medium">Contacto</th>
                    <th className="py-1.5 pr-3 font-medium">Ratio</th>
                    <th className="py-1.5 font-medium">Cadencia</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.activity_id} className="border-b last:border-0">
                      <td className="py-1.5 pr-3">
                        <span className="text-muted-foreground">{fmtDate(run.date)}</span>
                        {run.is_race ? (
                          <span className="ml-1.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            carrera
                          </span>
                        ) : null}
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums">{fmtPace(run.avg_pace_seconds_per_km)}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{fmtNum(run.vertical_oscillation_mm, 1)}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{fmtNum(run.ground_contact_time_ms, 0)}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{fmtNum(run.vertical_ratio_pct, 1)}</td>
                      <td className="py-1.5 tabular-nums">{fmtNum(run.cadence_spm, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
