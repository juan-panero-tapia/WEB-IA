import { useEffect, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useYearlyProgress } from "@/modules/integrations/hooks/useIntegrations";
import type { YearlyProgressRow } from "@/modules/integrations/types";

type Metric = "km" | "hours" | "tss" | "kj";

const METRIC_OPTIONS: { key: Metric; label: string; unit: string }[] = [
  { key: "km", label: "KMs", unit: " km" },
  { key: "hours", label: "Horas", unit: " h" },
  { key: "tss", label: "TSS", unit: "" },
  { key: "kj", label: "kJ", unit: "" },
];

const YEAR_COLORS = [
  "#2563eb",
  "#16a34a",
  "#f97316",
  "#9333ea",
  "#0ea5e9",
  "#dc2626",
  "#ca8a04",
  "#0f766e",
  "#be185d",
  "#4f46e5",
  "#65a30d",
  "#0891b2",
];

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const SELECTED_YEARS_STORAGE_KEY = "yearProgressions.selectedYears";

const TODAY = new Date();
const CURRENT_YEAR = TODAY.getFullYear();

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

function dayOfYear(date: Date): number {
  return Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 1).getTime()) / 86400000) + 1;
}

const MONTH_TICKS = MONTHS.map((_, month) => dayOfYear(new Date(2024, month, 1)));

function fmtMonthTick(day: number): string {
  const d = new Date(2024, 0, day);
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]}`;
}

function fmtDay(day: number): string {
  const d = new Date(2024, 0, day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function metricValue(row: YearlyProgressRow, metric: Metric): number {
  if (metric === "km") return row.km;
  if (metric === "hours") return row.hours;
  if (metric === "tss") return row.tss;
  return row.kj;
}

function formatValue(value: number, metric: Metric): string {
  if (metric === "hours") return `${value.toFixed(0)} h`;
  if (metric === "km") return `${Math.round(value)} km`;
  if (metric === "kj") return `${Math.round(value)} kJ`;
  return `${Math.round(value)}`;
}

/** Escala "redonda" (1/2/5 × 10^n) para las líneas de referencia horizontales. */
function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const exponent = Math.floor(Math.log10(raw));
  const base = 10 ** exponent;
  const normalized = raw / base;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return step * base;
}

interface YearSummary {
  year: number;
  total: number;
  activities: number;
  color: string;
}

export default function YearProgressionsWidget() {
  const [metric, setMetric] = useState<Metric>("km");
  const [selectedYears, setSelectedYears] = useState<number[] | null>(() => {
    try {
      const raw = window.localStorage.getItem(SELECTED_YEARS_STORAGE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return null;
      const years = parsed.filter((value): value is number => typeof value === "number");
      return years.length > 0 ? years : null;
    } catch {
      return null;
    }
  });
  const { data, isLoading, isError } = useYearlyProgress();

  const unit = METRIC_OPTIONS.find((o) => o.key === metric)?.unit ?? "";

  const { chartData, allYears, years, summaries, referenceValues, currentDoy, colorByYear } = useMemo(() => {
    const rows = data ?? [];
    const allYearList = Array.from(new Set(rows.map((r) => r.year))).sort((a, b) => a - b);
    const colors = new Map<number, string>(
      allYearList.map((year, index) => [year, YEAR_COLORS[index % YEAR_COLORS.length]]),
    );
    const yearList =
      selectedYears && selectedYears.length > 0
        ? allYearList.filter((year) => selectedYears.includes(year))
        : allYearList;

    const flows = new Map<number, Map<number, number>>();
    const counts = new Map<number, number>();
    for (const year of yearList) flows.set(year, new Map());

    for (const row of rows) {
      const flow = flows.get(row.year);
      if (!flow) continue;
      flow.set(row.day, (flow.get(row.day) ?? 0) + metricValue(row, metric));
      counts.set(row.year, (counts.get(row.year) ?? 0) + (row.activities ?? 0));
    }

    const doy = dayOfYear(TODAY);
    const cumulative = new Map<number, number[]>();

    for (const year of yearList) {
      const flow = flows.get(year)!;
      const lastDay = year === CURRENT_YEAR ? Math.max(doy, 1) : daysInYear(year);
      const series: number[] = [];
      let acc = 0;
      for (let day = 1; day <= lastDay; day += 1) {
        acc += flow.get(day) ?? 0;
        series[day] = acc;
      }
      cumulative.set(year, series);
    }

    const chart = Array.from({ length: 366 }, (_, index) => {
      const day = index + 1;
      const point: Record<string, number | null> = { day };
      for (const year of yearList) {
        const series = cumulative.get(year)!;
        point[String(year)] = series[day] !== undefined ? series[day] : null;
      }
      return point;
    });

    const yearSummaries: YearSummary[] = yearList.map((year, index) => {
      const series = cumulative.get(year)!;
      const lastIndex = series.length - 1;
      return {
        year,
        total: series[lastIndex] ?? 0,
        activities: counts.get(year) ?? 0,
        color: colors.get(year) ?? YEAR_COLORS[index % YEAR_COLORS.length],
      };
    });

    const maxTotal = yearSummaries.reduce((max, item) => Math.max(max, item.total), 0);
    const step = niceStep(maxTotal / 5);
    const refs = [1, 2, 3, 4, 5].map((i) => i * step).filter((v) => v <= maxTotal * 1.05);

    return {
      chartData: chart,
      allYears: allYearList,
      years: yearList,
      summaries: yearSummaries,
      referenceValues: refs,
      currentDoy: doy,
      colorByYear: colors,
    };
  }, [data, metric, selectedYears]);

  const maxTotal = summaries.reduce((max, item) => Math.max(max, item.total), 0);

  useEffect(() => {
    try {
      if (selectedYears && selectedYears.length > 0) {
        window.localStorage.setItem(SELECTED_YEARS_STORAGE_KEY, JSON.stringify(selectedYears));
      } else {
        window.localStorage.removeItem(SELECTED_YEARS_STORAGE_KEY);
      }
    } catch {
      /* almacenamiento no disponible */
    }
  }, [selectedYears]);

  function toggleYear(year: number) {
    const base = (selectedYears ?? []).filter((value) => allYears.includes(value));
    const effective = base.length > 0 ? base : allYears;
    const next = effective.includes(year)
      ? effective.filter((value) => value !== year)
      : [...effective, year].sort((a, b) => a - b);
    setSelectedYears(next.length === 0 || next.length === allYears.length ? null : next);
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Progresión anual · comparativa por año</CardTitle>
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
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Años
          </span>
          <button
            onClick={() => setSelectedYears(null)}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              !selectedYears
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:bg-accent"
            }`}
          >
            Todos
          </button>
          {allYears.map((year) => {
            const active = !selectedYears || selectedYears.includes(year);
            return (
              <button
                key={year}
                onClick={() => toggleYear(year)}
                className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                  active
                    ? "border-border bg-muted text-foreground"
                    : "border-border bg-transparent text-muted-foreground/50 hover:bg-accent"
                }`}
              >
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: active ? colorByYear.get(year) : "transparent" }}
                />
                {year}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">Cargando…</div>
        ) : isError ? (
          <div className="flex h-72 items-center justify-center text-sm text-destructive">
            No se pudieron cargar las progresiones anuales.
          </div>
        ) : years.length === 0 ? (
          <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
            Sin actividades registradas.
          </div>
        ) : (
          <div className="flex flex-col gap-4 lg:flex-row">
            {/* Panel izquierdo: totales por año */}
            <div className="w-full shrink-0 lg:w-48">
              <div className="flex items-center justify-between px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <span>Año</span>
                <span>Total</span>
              </div>
              <div className="space-y-0.5">
                {[...summaries].reverse().map((item) => {
                  const isCurrent = item.year === CURRENT_YEAR;
                  return (
                    <div
                      key={item.year}
                      className={`flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs tabular-nums ${
                        isCurrent ? "bg-muted/60 font-semibold" : "text-muted-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.year}
                      </span>
                      <span className="text-right">
                        {formatValue(item.total, metric)}
                        {maxTotal > 0 && item.total < maxTotal && (
                          <span className="ml-1 text-[10px] text-muted-foreground">
                            {Math.round((item.total / maxTotal) * 100)}%
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 px-1 text-[10px] leading-relaxed text-muted-foreground">
                Acumulado hasta hoy ({fmtDay(currentDoy)}) en el año en curso.
              </p>
            </div>

            {/* Gráfica */}
            <div className="min-w-0 flex-1">
              <ResponsiveContainer width="100%" height={340}>
                <ComposedChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="day"
                    type="number"
                    domain={[1, 366]}
                    ticks={MONTH_TICKS}
                    tickFormatter={fmtMonthTick}
                    tick={{ fontSize: 10 }}
                    interval={0}
                    allowDecimals={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10 }}
                    width={54}
                    unit={unit}
                    tickFormatter={(v: number) => (metric === "hours" ? v.toFixed(0) : String(Math.round(v)))}
                  />
                  <Tooltip
                    contentStyle={{ fontSize: 12 }}
                    labelFormatter={(day) => fmtDay(Number(day))}
                    formatter={(value, name) =>
                      value == null ? ["—", String(name)] : [formatValue(Number(value), metric), String(name)]
                    }
                  />
                  {referenceValues.map((value) => (
                    <ReferenceLine
                      key={value}
                      y={value}
                      stroke="hsl(var(--muted-foreground))"
                      strokeOpacity={0.45}
                      strokeDasharray="6 4"
                      label={{
                        value: formatValue(value, metric),
                        position: "insideTopLeft",
                        fontSize: 9,
                        fill: "hsl(var(--muted-foreground))",
                      }}
                    />
                  ))}
                  <ReferenceLine
                    x={currentDoy}
                    stroke="hsl(var(--muted-foreground))"
                    strokeOpacity={0.5}
                    strokeDasharray="3 3"
                  />
                  <Legend
                    formatter={(value) => <span style={{ fontSize: 11 }}>{value}</span>}
                    wrapperStyle={{ paddingTop: 4 }}
                  />
                  {years.map((year) => {
                    const summary = summaries.find((s) => s.year === year)!;
                    if (year === CURRENT_YEAR) {
                      return (
                        <Area
                          key={year}
                          type="monotone"
                          dataKey={String(year)}
                          name={String(year)}
                          stroke={summary.color}
                          strokeWidth={2.4}
                          fill={summary.color}
                          fillOpacity={0.18}
                          dot={false}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      );
                    }
                    return (
                      <Line
                        key={year}
                        type="monotone"
                        dataKey={String(year)}
                        name={String(year)}
                        stroke={summary.color}
                        strokeWidth={1.6}
                        dot={false}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    );
                  })}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
