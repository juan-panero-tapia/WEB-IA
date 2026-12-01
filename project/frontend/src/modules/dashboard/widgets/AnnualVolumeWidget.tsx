import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { api } from "@/shared/api";

type Metric = "km" | "time" | "tss" | "kj";

const METRICS: { key: Metric; label: string }[] = [
  { key: "km", label: "Km" },
  { key: "time", label: "Tiempo" },
  { key: "tss", label: "TSS" },
  { key: "kj", label: "kJ" },
];

const YEAR_COLORS = ["#94a3b8", "#3b82f6", "#f97316", "#10b981", "#8b5cf6", "#ef4444", "#eab308", "#06b6d4", "#ec4899", "#22c55e"];
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const MONTH_TICKS = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];

interface ActivityRow {
  date: string;
  distance_meters: number | null;
  moving_time_seconds: number | null;
  training_load: number | null;
  kilojoules: number | null;
}

function isoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function monthLabel(dayOfYear: number): string {
  const d = new Date(2023, 0, dayOfYear);
  return MONTHS[d.getMonth()] ?? "";
}

function fmtValue(v: number, metric: Metric): string {
  if (metric === "km") return `${v.toFixed(1)} km`;
  if (metric === "time") {
    const h = Math.floor(v);
    const m = Math.round((v - h) * 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (metric === "tss") return Math.round(v).toLocaleString("es-ES");
  return `${Math.round(v).toLocaleString("es-ES")} kJ`;
}

async function fetchAllActivities(startDate: string): Promise<ActivityRow[]> {
  const acc: ActivityRow[] = [];
  let page = 1;
  while (page <= 8) {
    const params = new URLSearchParams({
      page: String(page),
      per_page: "500",
      start_date: startDate,
    });
    const { data } = await api.get(`/integrations/activities?${params.toString()}`);
    const rows = (data?.data ?? []) as ActivityRow[];
    acc.push(...rows);
    const total = data?.meta?.total ?? acc.length;
    if (rows.length === 0 || acc.length >= total) break;
    page += 1;
  }
  return acc;
}

export default function AnnualVolumeWidget() {
  const [metric, setMetric] = useState<Metric>("km");
  const { data: activities, isLoading, isError } = useQuery({
    queryKey: ["annual-yoy-activities"],
    queryFn: () => fetchAllActivities("2000-01-01"),
    staleTime: 5 * 60 * 1000,
  });

  const years = useMemo(
    () => Array.from(new Set((activities ?? []).map((a) => Number(a.date.slice(0, 4))))).sort((a, b) => a - b),
    [activities],
  );

  const rows = useMemo(() => {
    const daily = new Map<string, number>();
    for (const a of activities ?? []) {
      const v =
        metric === "km"
          ? (a.distance_meters ?? 0) / 1000
          : metric === "time"
            ? (a.moving_time_seconds ?? 0) / 3600
            : metric === "tss"
              ? a.training_load ?? 0
              : a.kilojoules ?? 0;
      if (!v) continue;
      daily.set(a.date, (daily.get(a.date) ?? 0) + v);
    }

    const out: Record<string, number | string | null>[] = [];
    for (let day = 1; day <= 366; day++) {
      const row: Record<string, number | string | null> = { day, month: monthLabel(day) };
      for (const y of years) {
        const d = new Date(y, 0, day);
        if (d.getFullYear() !== y) {
          row[`y${y}`] = null;
          continue;
        }
        row[`y${y}`] = (row[`cum${y}`] as number | undefined) ?? null;
      }
      out.push(row);
    }

    // Cumulative accumulation per year
    for (const y of years) {
      let cum = 0;
      for (let i = 0; i < out.length; i++) {
        const d = new Date(y, 0, i + 1);
        if (d.getFullYear() !== y) {
          out[i][`y${y}`] = null;
          continue;
        }
        cum += daily.get(isoLocal(d)) ?? 0;
        out[i][`y${y}`] = cum;
      }
    }
    return out;
  }, [activities, metric, years]);

  const totals = useMemo(
    () =>
      years.map((y) => {
        const key = `y${y}`;
        let last = 0;
        for (const r of rows) {
          const v = r[key];
          if (typeof v === "number") last = v;
        }
        return { year: y, total: last };
      }),
    [rows, years],
  );

  const best = totals.length ? totals.reduce((a, b) => (b.total > a.total ? b : a), totals[0]) : null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Volumen anual</CardTitle>
          <div className="flex gap-1">
            {METRICS.map((m) => (
              <button
                key={m.key}
                onClick={() => setMetric(m.key)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  metric === m.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
        ) : isError ? (
          <p className="text-sm text-destructive py-4">Error al cargar el historial.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3 text-xs">
              {totals.map((t, i) => (
                <span key={t.year} className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: YEAR_COLORS[i % YEAR_COLORS.length] }} />
                  <span className="font-medium">{t.year}</span>
                  <span className="text-muted-foreground">{fmtValue(t.total, metric)}</span>
                </span>
              ))}
              <span className="text-muted-foreground">· Mejor: {best?.year}</span>
            </div>

            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={rows} margin={{ top: 10, right: 12, bottom: 0, left: -6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="day"
                  ticks={MONTH_TICKS}
                  tickFormatter={(v: number) => monthLabel(v)}
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v: number) =>
                    metric === "km" ? `${Math.round(v)}` : metric === "time" ? `${Math.round(v)}h` : `${Math.round(v)}`
                  }
                />
                <Tooltip
                  formatter={(value: number, name: string) => [fmtValue(value, metric), name]}
                  labelFormatter={(day: number) => `${monthLabel(day)}`}
                  contentStyle={{ fontSize: 12, borderRadius: 8 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {years.map((y, i) => (
                  <Line
                    key={y}
                    type="monotone"
                    dataKey={`y${y}`}
                    name={String(y)}
                    stroke={YEAR_COLORS[i % YEAR_COLORS.length]}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </>
        )}
      </CardContent>
    </Card>
  );
}
