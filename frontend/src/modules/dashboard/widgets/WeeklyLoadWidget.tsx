import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { useTrainingSummary } from "@/modules/integrations/hooks/useIntegrations";
import { DEFAULT_TIME_RANGE_DAYS, TIME_RANGE_OPTIONS } from "@/shared/timeRanges";
import {
  SPORT_CATEGORY_KEYS,
  SPORT_CATEGORY_LABELS,
  SPORT_CHART_COLORS,
} from "@/modules/training/utils/activityTypeUtils";

type Metric = "tss" | "distance" | "hours" | "sessions";

const METRIC_OPTIONS: { key: Metric; label: string }[] = [
  { key: "tss", label: "TSS" },
  { key: "distance", label: "Distancia" },
  { key: "hours", label: "Horas" },
  { key: "sessions", label: "Sesiones" },
];

const METRIC_SOURCE = {
  tss: { total: "tss_total", prefix: "tss", unit: "", decimals: 0 },
  distance: { total: "distance_total", prefix: "distance", unit: " km", decimals: 0 },
  hours: { total: "hours_total", prefix: "hours", unit: " h", decimals: 1 },
  sessions: { total: "sessions_total", prefix: "count", unit: "", decimals: 0 },
} as const;

function fmtWeek(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

interface Props {
  compact?: boolean;
}

export default function WeeklyLoadWidget({ compact }: Props = {}) {
  const [days, setDays] = useState<number>(DEFAULT_TIME_RANGE_DAYS);
  const [metric, setMetric] = useState<Metric>("tss");

  const weeks = Math.max(1, Math.ceil(days / 7));

  const athleteId = useTrainingAthleteId();
  const { data: weeklySummary, isLoading } = useTrainingSummary(athleteId, weeks);

  const src = METRIC_SOURCE[metric];

  const chartData = (weeklySummary ?? []).map((w) => {
    const row: Record<string, number | string> = {
      week: fmtWeek(w.week_start),
      count: w.activity_count,
    };

    // Per-sport series
    for (const sport of SPORT_CATEGORY_KEYS) {
      const raw =
        metric === "tss"
          ? Number(w[`tss_${sport}`] ?? 0)
          : metric === "hours"
            ? Number(w[`seconds_${sport}`] ?? 0) / 3600
            : metric === "sessions"
              ? Number(w[`count_${sport}`] ?? 0)
              : Number(w[`distance_${sport}`] ?? 0) / 1000;
      row[`${src.prefix}_${sport}`] = round(raw, src.decimals);
    }

    // Week total (average line)
    const total =
      metric === "tss"
        ? Number(w.total_tss ?? 0)
        : metric === "hours"
          ? Number(w.total_seconds ?? 0) / 3600
          : metric === "sessions"
            ? Number(w.activity_count ?? 0)
            : Number(w.total_distance_m ?? 0) / 1000;
    row[src.total] = round(total, src.decimals);

    return row;
  });

  const averageRaw = chartData.length
    ? chartData.reduce((sum, row) => sum + Number(row[src.total] ?? 0), 0) / chartData.length
    : 0;
  const averageDisplay = `${averageRaw.toFixed(src.decimals)}${src.unit}`;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Carga Semanal</CardTitle>
          <div className="flex flex-wrap items-center gap-3">
            {chartData.length > 0 && (
              <span className="rounded-full border border-border bg-background/80 px-3 py-1 text-[11px] font-medium text-muted-foreground">
                Media {averageDisplay}
              </span>
            )}
            {/* Metric toggles */}
            <div className="flex gap-1 rounded-md border border-border bg-muted/30 p-1">
              {METRIC_OPTIONS.map((o) => (
                <button
                  key={o.key}
                  onClick={() => setMetric(o.key)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                    metric === o.key
                      ? "bg-primary text-primary-foreground"
                      : "bg-transparent text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {/* Date range filters */}
            {!compact && (
              <div className="flex gap-1 rounded-md border border-border bg-muted/30 p-1">
                {TIME_RANGE_OPTIONS.map((o) => (
                  <button
                    key={o.days}
                    onClick={() => setDays(o.days)}
                    className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                      days === o.days
                        ? "bg-primary text-primary-foreground"
                        : "bg-transparent text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">Cargando…</div>
        ) : chartData.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
            Sin datos de entrenamiento en el período seleccionado.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v: number, name: string) => [`${v}${src.unit}`, name]}
                labelFormatter={(l) => `Semana del ${l}`}
                contentStyle={{ fontSize: 12 }}
              />
              <ReferenceLine
                y={averageRaw}
                stroke="hsl(var(--foreground))"
                strokeDasharray="6 4"
                ifOverflow="extendDomain"
              />
              <Legend
                formatter={(value) => <span style={{ fontSize: 11 }}>{value}</span>}
                wrapperStyle={{ paddingTop: 4 }}
              />
              {SPORT_CATEGORY_KEYS.map((sport) => (
                <Bar
                  key={sport}
                  dataKey={`${src.prefix}_${sport}`}
                  name={SPORT_CATEGORY_LABELS[sport]}
                  stackId="a"
                  fill={SPORT_CHART_COLORS[sport]}
                  radius={sport === "other" ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
