import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAnnualHistory } from "@/modules/training/hooks/useAnnualHistory";

const CURRENT_YEAR = new Date().getFullYear();
const BAR_COLOR = "#2563eb";
const BAR_COLOR_CURRENT = "#f97316";

function fmtHours(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm > 0 ? `${hh}h ${mm}m` : `${hh}h`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: { payload: { year: number; hours: number; activities: number } }[];
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm shadow-md">
      <p className="font-semibold text-foreground mb-1">{d.year}</p>
      <p className="text-muted-foreground">
        Horas: <span className="font-medium text-foreground">{fmtHours(d.hours)}</span>
      </p>
      <p className="text-muted-foreground">
        Actividades: <span className="font-medium text-foreground">{d.activities}</span>
      </p>
    </div>
  );
}

export default function HistoricalVolumeWidget() {
  const { data, isLoading, isError } = useAnnualHistory();

  const chartData = useMemo(() => data ?? [], [data]);

  const totalHours = useMemo(
    () => chartData.reduce((acc, d) => acc + d.hours, 0),
    [chartData],
  );
  const totalActivities = useMemo(
    () => chartData.reduce((acc, d) => acc + d.activities, 0),
    [chartData],
  );
  const peakYear = useMemo(
    () => chartData.reduce((best, d) => (d.hours > (best?.hours ?? 0) ? d : best), chartData[0]),
    [chartData],
  );
  const avgHours = useMemo(
    () => (chartData.length > 0 ? totalHours / chartData.length : 0),
    [chartData, totalHours],
  );

  const currentYearEntry = chartData.find((d) => d.year === CURRENT_YEAR);

  if (isLoading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Historial por año</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Historial por año</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-destructive py-4">Error al cargar el historial.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Historial por año · Horas/año</CardTitle>
          <span className="text-xs text-muted-foreground">
            {chartData.length > 0
              ? `${chartData[0].year} – ${chartData[chartData.length - 1].year}`
              : ""}
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">Sin datos históricos disponibles.</p>
        ) : (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  label: "Total horas",
                  value: fmtHours(totalHours),
                  color: "text-blue-600",
                },
                {
                  label: "Total actividades",
                  value: totalActivities.toLocaleString("es-ES"),
                  color: "text-emerald-600",
                },
                {
                  label: "Media/año",
                  value: fmtHours(avgHours),
                  color: "text-sky-500",
                },
                {
                  label: `Mejor año (${peakYear?.year ?? "—"})`,
                  value: peakYear ? fmtHours(peakYear.hours) : "—",
                  color: "text-orange-500",
                },
              ].map((s) => (
                <div key={s.label} className="rounded-md border p-2 space-y-0.5">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className={`text-base font-semibold tabular-nums ${s.color}`}>
                    {s.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Year-in-progress note */}
            {currentYearEntry && (
              <p className="text-xs text-muted-foreground">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-orange-500 mr-1 align-middle" />
                {CURRENT_YEAR} en curso: {fmtHours(currentYearEntry.hours)} · {currentYearEntry.activities} actividades
              </p>
            )}

            {/* Bar chart */}
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={chartData}
                margin={{ top: 16, right: 8, bottom: 0, left: -8 }}
                barCategoryGap="25%"
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="hsl(var(--border))"
                  vertical={false}
                />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                  tickFormatter={(v) => `${v}h`}
                />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
                <Bar dataKey="hours" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.year}
                      fill={entry.year === CURRENT_YEAR ? BAR_COLOR_CURRENT : BAR_COLOR}
                      fillOpacity={entry.year === CURRENT_YEAR ? 0.9 : 0.75}
                    />
                  ))}
                  <LabelList
                    dataKey="hours"
                    position="top"
                    fontSize={9}
                    fill="hsl(var(--muted-foreground))"
                    formatter={(v: number) => (v >= 100 ? Math.round(v) : "")}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>

            {/* Summary table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                    <th className="pb-2 pr-3 font-medium">Año</th>
                    <th className="pb-2 pr-3 font-medium text-right">Horas</th>
                    <th className="pb-2 pr-3 font-medium text-right">Actividades</th>
                    <th className="pb-2 font-medium text-right">h/semana</th>
                  </tr>
                </thead>
                <tbody>
                  {[...chartData].reverse().map((row) => {
                    const weeksInYear = row.year === CURRENT_YEAR
                      ? Math.max(1, Math.ceil((Date.now() - new Date(`${row.year}-01-01`).getTime()) / (7 * 86400 * 1000)))
                      : 52;
                    const hPerWeek = row.hours / weeksInYear;
                    const isCurrent = row.year === CURRENT_YEAR;
                    return (
                      <tr
                        key={row.year}
                        className={`border-b last:border-0 hover:bg-muted/30 transition-colors ${isCurrent ? "font-medium" : ""}`}
                      >
                        <td className={`py-1.5 pr-3 ${isCurrent ? "text-orange-500" : "text-muted-foreground"}`}>
                          {row.year}{isCurrent ? " ▶" : ""}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{fmtHours(row.hours)}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-muted-foreground">{row.activities}</td>
                        <td className="py-1.5 text-right tabular-nums text-muted-foreground">{hPerWeek.toFixed(1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
