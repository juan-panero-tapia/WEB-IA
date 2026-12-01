import { Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { useActivityEvaluation } from "@/modules/dynamics/hooks/useDynamics";
import { PercentilePill, fmtDate, fmtDuration, fmtNum, periodLabel, topPercent } from "@/modules/dynamics/components/DynamicsUi";
import type { ContextRow, EvaluationRecord } from "@/modules/dynamics/types";

function recordText(record: EvaluationRecord): string {
  const value = record.value;
  if (record.type === "distance") {
    return `${record.label}: ${fmtDuration(value)} (antes ${fmtDuration(record.previous)})`;
  }
  return `${fmtNum(value, 1, " W")} en ${record.label} (antes ${fmtNum(record.previous, 1, " W")})`;
}

function ContextTable({
  rows,
  distance,
  periodDays,
}: {
  rows: ContextRow[];
  distance?: boolean;
  periodDays?: number | null;
}) {
  const visible = rows.filter((row) => row.value != null);
  if (visible.length === 0) {
    return <p className="text-xs text-muted-foreground">Sin datos suficientes para este bloque.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">Ventana</th>
            <th className="py-1.5 pr-3 font-medium">Sesión</th>
            <th className="py-1.5 pr-3 font-medium">Mejor ({periodLabel(periodDays, true)})</th>
            <th className="py-1.5 pr-3 font-medium">Mediana</th>
            <th className="py-1.5 font-medium">Posición</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={row.key} className="border-b last:border-0">
              <td className="py-1.5 pr-3 font-medium">{row.label}</td>
              <td className="py-1.5 pr-3 tabular-nums">
                {distance
                  ? fmtDuration(row.value)
                  : fmtNum(row.value, 1, " W")}
              </td>
              <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">
                {distance ? fmtDuration(row.best) : fmtNum(row.best, 1, " W")}
              </td>
              <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">
                {distance ? fmtDuration(typeof row.median === "number" ? row.median : null) : fmtNum(typeof row.median === "number" ? row.median : null, 1)}
              </td>
              <td className="py-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <PercentilePill percentile={row.percentile} periodDays={periodDays} />
                  {row.rank != null && row.rank_of != null ? (
                    <span className="text-[11px] text-muted-foreground">
                      #{row.rank} de {row.rank_of}
                    </span>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ActivityEvaluationWidget() {
  const athleteId = useTrainingAthleteId();
  const { data: activities, isLoading: activitiesLoading } = useTrainingActivities(athleteId, 1, 5);
  const latest = activities?.data?.[0];
  const { data: report, isLoading } = useActivityEvaluation(athleteId, latest?.id);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Evaluación de la última actividad</CardTitle>
        <p className="text-xs text-muted-foreground">
          Comparación con tus sesiones de la misma disciplina (90 días, 360 días o histórico):
          récords, mejores potencias y puesto en el ranking. El ranking indica el % de tus
          sesiones que quedan por debajo.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {activitiesLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Buscando tu última actividad…</p>
        ) : !latest ? (
          <p className="py-4 text-sm text-muted-foreground">Sin actividades para evaluar.</p>
        ) : isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Calculando evaluación relativa…</p>
        ) : !report ? (
          <p className="py-4 text-sm text-muted-foreground">
            No hay datos suficientes para evaluar esta actividad.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-2.5">
              <div>
                <p className="text-sm font-semibold">{report.activity.name ?? "Actividad"}</p>
                <p className="text-xs text-muted-foreground">
                  {fmtDate(report.activity.date)} · {periodLabel(report.period_days)} ·{" "}
                  {report.period_activities} sesiones
                </p>
              </div>
              <div className="flex items-center gap-2">
                {report.percentile != null && report.percentile >= 80 ? (
                  <span className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    TOP {topPercent(report.percentile)}
                  </span>
                ) : (
                  <>
                    <span className="text-2xl font-bold tabular-nums">{fmtNum(report.percentile, 0)}</span>
                    <span className="text-xs text-muted-foreground">ranking</span>
                  </>
                )}
                {report.label ? (
                  <span className="text-[11px] font-medium text-muted-foreground">{report.label}</span>
                ) : null}
                {report.rank != null && report.rank_of != null ? (
                  <span className="text-xs text-muted-foreground">
                    #{report.rank} de {report.rank_of}
                  </span>
                ) : null}
              </div>
            </div>

            {report.records?.length ? (
              <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  <Trophy className="h-3.5 w-3.5" /> Récords de la sesión
                </p>
                <ul className="mt-1.5 space-y-1 text-sm">
                  {report.records.slice(0, 6).map((record) => (
                    <li key={`${record.type}-${record.key}`}>{recordText(record)}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Sin récords nuevos en esta sesión.</p>
            )}

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Mejores potencias
              </p>
              <ContextTable rows={report.power} periodDays={report.period_days} />
            </div>

            {report.distance?.length ? (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Mejores tiempos por distancia
                </p>
                <ContextTable rows={report.distance} distance periodDays={report.period_days} />
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
