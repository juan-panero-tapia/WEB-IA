import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { usePedaling } from "@/modules/dynamics/hooks/useDynamics";
import { Metric, fmtDate, fmtNum } from "@/modules/dynamics/components/DynamicsUi";

export default function PedalingWidget() {
  const athleteId = useTrainingAthleteId();
  const { data, isLoading } = usePedaling(athleteId, { days: 365 });
  const summary = data?.summary;
  const trend = (data?.trend ?? []).slice(0, 6);
  const balanceRight =
    summary?.balance_left != null ? Math.round((100 - summary.balance_left) * 10) / 10 : null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Dinámica de pedaleo</CardTitle>
        <p className="text-xs text-muted-foreground">
          Suavidad, torque efectivo, balance izquierda/derecha y eficiencia de los últimos 365 días.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Cargando dinámica de pedaleo…</p>
        ) : !summary || summary.sessions === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            Sin datos de pedaleo. Se necesitan streams con suavidad de pedal o torque efectivo
            (sensores de potencia con métricas avanzadas).
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <Metric
                label="Suavidad"
                value={fmtNum(summary.smoothness, 1, " %")}
                hint={`Izq ${fmtNum(summary.left_smoothness, 1)} · Der ${fmtNum(summary.right_smoothness, 1)}`}
              />
              <Metric
                label="Torque efectivo"
                value={fmtNum(summary.torque, 1, " %")}
                hint={`Izq ${fmtNum(summary.left_torque, 1)} · Der ${fmtNum(summary.right_torque, 1)}`}
              />
              <Metric
                label="Balance L/R"
                value={
                  summary.balance_left != null
                    ? `${fmtNum(summary.balance_left, 1)} / ${fmtNum(balanceRight, 1)}`
                    : "—"
                }
                hint="Porcentaje izquierda / derecha"
              />
              <Metric
                label="Eficiencia dinámica"
                value={fmtNum(summary.efficiency, 1, " %")}
                hint={`${summary.sessions} sesiones con datos`}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">Sesión</th>
                    <th className="py-1.5 pr-3 font-medium">Suavidad</th>
                    <th className="py-1.5 pr-3 font-medium">Torque</th>
                    <th className="py-1.5 pr-3 font-medium">Balance</th>
                    <th className="py-1.5 font-medium">Eficiencia</th>
                  </tr>
                </thead>
                <tbody>
                  {trend.map((row) => (
                    <tr key={row.activity_id} className="border-b last:border-0">
                      <td className="py-1.5 pr-3 text-muted-foreground">{fmtDate(row.date)}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{fmtNum(row.smoothness, 1, " %")}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{fmtNum(row.torque, 1, " %")}</td>
                      <td className="py-1.5 pr-3 tabular-nums">
                        {row.balance_left != null ? `${fmtNum(row.balance_left, 1)} / ${fmtNum(100 - row.balance_left, 1)}` : "—"}
                      </td>
                      <td className="py-1.5 tabular-nums">{fmtNum(row.efficiency, 1, " %")}</td>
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
