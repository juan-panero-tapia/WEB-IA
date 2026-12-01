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
import { useTrainingSummary } from "@/modules/integrations/hooks/useIntegrations";
import { SPORT_CHART_COLORS, SPORT_CATEGORY_LABELS, type SportCategory } from "@/modules/training/components/activityColors";

type Metric = "tss" | "distance" | "hours";
type WeeklyRange = "1w" | "2w" | "4w" | "8w" | "13w" | "26w" | "52w" | "99w";

const RANGE_OPTIONS: { label: string; value: WeeklyRange }[] = [
  { label: "7d", value: "1w" },
  { label: "30d", value: "4w" },
  { label: "90d", value: "13w" },
  { label: "180d", value: "26w" },
  { label: "360d", value: "52w" },
  { label: "Todo", value: "99w" },
];

const METRIC_OPTIONS: { key: Metric; label: string }[] = [
  { key: "tss", label: "TSS" },
  { key: "distance", label: "Distancia" },
  { key: "hours", label: "Horas" },
];

const SPORT_KEYS: SportCategory[] = ["cycling", "running", "strength", "swimming", "other"];

function fmtWeek(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

interface Props {
  range?: WeeklyRange;
  onRangeChange?: (r: WeeklyRange) => void;
}

function rangeToWeeks(range: WeeklyRange): number {
  return Math.min(Number.parseInt(range, 10), 52);
}

export default function WeeklyLoadWidget({ range: propRange, onRangeChange }: Props = {}) {
  const [internalRange, setInternalRange] = useState<WeeklyRange>("13w");
  const [metric, setMetric] = useState<Metric>("tss");

  const range = propRange ?? internalRange;
  const setRange = onRangeChange ?? setInternalRange;
  const standalone = propRange === undefined;
  const weeks = rangeToWeeks(range);

  const { data: weeklySummary, isLoading } = useTrainingSummary(null, weeks);

  const chartData = (weeklySummary ?? []).map((w) => ({
    week: fmtWeek(w.week_start),
    // Totals (used for distance which has no per-sport breakdown)
    distance: Math.round(w.total_distance_m / 1000),
    tss_total: Math.round(w.total_tss ?? 0),
    hours_total: Math.round(((w.total_seconds ?? 0) / 3600) * 10) / 10,
    count: w.activity_count,
    tss_cycling: Math.round(w.tss_cycling ?? 0),
    tss_running: Math.round(w.tss_running ?? 0),
    tss_strength: Math.round(w.tss_strength ?? 0),
    tss_swimming: Math.round(w.tss_swimming ?? 0),
    tss_other: Math.round(w.tss_other ?? 0),
    hours_cycling: Math.round(((w.seconds_cycling ?? 0) / 3600) * 10) / 10,
    hours_running: Math.round(((w.seconds_running ?? 0) / 3600) * 10) / 10,
    hours_strength: Math.round(((w.seconds_strength ?? 0) / 3600) * 10) / 10,
    hours_swimming: Math.round(((w.seconds_swimming ?? 0) / 3600) * 10) / 10,
    hours_other: Math.round(((w.seconds_other ?? 0) / 3600) * 10) / 10,
  }));

  const isStacked = metric === "tss" || metric === "hours";
  const unit = metric === "tss" ? "" : metric === "hours" ? " h" : " km";
  const averageSourceKey = metric === "tss" ? "tss_total" : metric === "hours" ? "hours_total" : "distance";
  const averageRaw = chartData.length
    ? chartData.reduce((sum, row) => sum + Number(row[averageSourceKey] ?? 0), 0) / chartData.length
    : 0;
  const averageDisplay = metric === "hours"
    ? `${(Math.round(averageRaw * 10) / 10).toFixed(1)}${unit}`
    : `${Math.round(averageRaw)}${unit}`;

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
            {standalone && (
              <div className="flex gap-1 rounded-md border border-border bg-muted/30 p-1">
                {RANGE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => setRange(o.value)}
                    className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                      range === o.value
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
        ) : isStacked ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v: number, name: string) => [`${v}${unit}`, name]}
                labelFormatter={(l) => `Semana del ${l}`}
                contentStyle={{ fontSize: 12 }}
              />
              {chartData.length > 0 && (
                <ReferenceLine y={averageRaw} stroke="hsl(var(--foreground))" strokeDasharray="6 4" ifOverflow="extendDomain" />
              )}
              <Legend
                formatter={(value) => <span style={{ fontSize: 11 }}>{value}</span>}
                wrapperStyle={{ paddingTop: 4 }}
              />
              {SPORT_KEYS.map((cat) => (
                <Bar
                  key={cat}
                  dataKey={`${metric === "tss" ? "tss" : "hours"}_${cat}`}
                  name={SPORT_CATEGORY_LABELS[cat]}
                  stackId="a"
                  fill={SPORT_CHART_COLORS[cat]}
                  radius={cat === "other" ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v: number) => [`${v}${unit}`, "Distancia"]}
                labelFormatter={(l) => `Semana del ${l}`}
                contentStyle={{ fontSize: 12 }}
              />
              {chartData.length > 0 && (
                <ReferenceLine y={averageRaw} stroke="hsl(var(--foreground))" strokeDasharray="6 4" ifOverflow="extendDomain" />
              )}
              <Bar dataKey="distance" name="Distancia" fill="#10b981" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
