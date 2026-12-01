import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { WeeklyTrainingSummary } from "@/modules/integrations/types";

type Metric = "tss" | "distance" | "hours";

const METRIC_OPTIONS: { key: Metric; label: string }[] = [
  { key: "tss", label: "TSS" },
  { key: "distance", label: "Distancia" },
  { key: "hours", label: "Horas" },
];

function fmtWeek(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

interface Props {
  data: WeeklyTrainingSummary[];
  isLoading: boolean;
}

export default function WeeklyLoadChart({ data, isLoading }: Props) {
  const [metric, setMetric] = useState<Metric>("tss");

  const chartData = data.map((w) => ({
    week: fmtWeek(w.week_start),
    tss: Math.round(w.total_tss),
    distance: Math.round(w.total_distance_m / 1000),
    hours: Math.round((w.total_seconds / 3600) * 10) / 10,
    count: w.activity_count,
  }));

  const metricConfig = {
    tss:      { key: "tss",      name: "TSS",        color: "#3b82f6", unit: "" },
    distance: { key: "distance", name: "Distancia",  color: "#10b981", unit: " km" },
    hours:    { key: "hours",    name: "Horas",       color: "#f59e0b", unit: " h" },
  } as const;

  const cfg = metricConfig[metric];

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Carga Semanal</CardTitle>
          <div className="flex gap-1">
            {METRIC_OPTIONS.map((o) => (
              <button
                key={o.key}
                onClick={() => setMetric(o.key)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  metric === o.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">Cargando…</div>
        ) : data.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
            Sin datos de entrenamiento en el período seleccionado.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v: number) => [`${v}${cfg.unit}`, cfg.name]}
                labelFormatter={(l) => `Semana del ${l}`}
                contentStyle={{ fontSize: 12 }}
              />
              <Bar dataKey={cfg.key} name={cfg.name} fill={cfg.color} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
