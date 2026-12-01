import { useState } from "react";
import { Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { useRecordBoard } from "@/modules/dynamics/hooks/useDynamics";
import { fmtDate } from "@/modules/dynamics/components/DynamicsUi";
import type { Discipline, RecordBoardRow } from "@/modules/dynamics/types";

const DISCIPLINES: Array<{ value: Discipline; label: string }> = [
  { value: "cycling", label: "Ciclismo" },
  { value: "running", label: "Running" },
  { value: "walking", label: "Caminar" },
  { value: "swimming", label: "Natación" },
];

function BoardTable({ rows, periodLabel }: { rows: RecordBoardRow[]; periodLabel: string }) {
  const visible = rows.filter((row) => row.all_time || row.period);
  if (visible.length === 0) {
    return <p className="text-xs text-muted-foreground">Sin marcas registradas en esta disciplina.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">Ventana</th>
            <th className="py-1.5 pr-3 font-medium">Récord absoluto</th>
            <th className="py-1.5 pr-3 font-medium">{periodLabel}</th>
            <th className="py-1.5 font-medium">Fecha</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={`${row.type}-${row.key}`} className="border-b last:border-0">
              <td className="py-1.5 pr-3 font-medium">{row.label}</td>
              <td className="py-1.5 pr-3 tabular-nums">{row.all_time?.display ?? "—"}</td>
              <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">
                {row.period?.display ?? "—"}
              </td>
              <td className="py-1.5 text-xs text-muted-foreground">
                {row.all_time ? fmtDate(row.all_time.date) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RecordsWidget() {
  const athleteId = useTrainingAthleteId();
  const [discipline, setDiscipline] = useState<Discipline>("cycling");
  const [days, setDays] = useState(365);
  const { data, isLoading } = useRecordBoard(athleteId, discipline, days);
  const supportsDistance = discipline === "running" || discipline === "walking";

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Récords y mejores marcas</CardTitle>
            <p className="text-xs text-muted-foreground">
              Mejor potencia y mejor tiempo por ventana, comparando el récord absoluto con el periodo.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {DISCIPLINES.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setDiscipline(item.value)}
                className={`rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                  discipline === item.value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 flex gap-1">
          {[
            { value: 365, label: "Último año" },
            { value: 3650, label: "Histórico" },
          ].map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setDays(item.value)}
              className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                days === item.value
                  ? "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Calculando récords…</p>
        ) : (
          <>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Mejor potencia
              </p>
              <BoardTable rows={data?.power ?? []} periodLabel={days === 365 ? "Último año" : "Histórico"} />
            </div>
            {supportsDistance ? (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Mejor tiempo por distancia
                </p>
                <BoardTable rows={data?.distance ?? []} periodLabel={days === 365 ? "Último año" : "Histórico"} />
              </div>
            ) : null}
            {data?.recent_records?.length ? (
              <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  <Trophy className="h-3.5 w-3.5" /> Récords recientes
                </p>
                <ul className="mt-1.5 space-y-1 text-sm">
                  {data.recent_records.slice(0, 6).map((record, index) => (
                    <li key={`${record.activity_id}-${record.type}-${record.label}-${index}`}>
                      <span className="font-medium">{record.label}</span>{" "}
                      {record.type === "distance"
                        ? `${Math.floor(record.value / 60)}:${String(Math.round(record.value % 60)).padStart(2, "0")}`
                        : `${Math.round(record.value)} ${record.unit}`}{" "}
                      <span className="text-muted-foreground">· {fmtDate(record.date)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
