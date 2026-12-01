import { useMemo, useState } from "react";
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
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";

type Metric = "km" | "time" | "tss" | "kj";

const METRICS: { key: Metric; label: string; color: string; unit: string }[] = [
  { key: "km", label: "Km", color: "#2563eb", unit: "km" },
  { key: "time", label: "Tiempo", color: "#f97316", unit: "h" },
  { key: "tss", label: "TSS", color: "#10b981", unit: "" },
  { key: "kj", label: "kJ", color: "#8b5cf6", unit: "kJ" },
];

const PERIODS = [
  { label: "7d", value: 7 },
  { label: "30d", value: 30 },
  { label: "90d", value: 90 },
  { label: "180d", value: 180 },
  { label: "360d", value: 360 },
  { label: "Todo", value: 3650 },
];

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

function fmtDay(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
  });
}

function fmtValue(v: number, metric: Metric): string {
  if (metric === "km") return `${v.toFixed(1)} km`;
  if (metric === "time") {
    const h = Math.floor(v);
    const m = Math.round((v - h) * 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (metric === "tss") return Math.round(v).toString();
  return `${Math.round(v)} kJ`;
}

interface DayRow {
  date: string;
  label: string;
  km: number;
  time: number;
  tss: number;
  kj: number;
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: DayRow }[];
}

function DayTooltip({ active, payload, metric }: TooltipProps & { metric: Metric }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm shadow-md">
      <p className="font-semibold text-foreground mb-1">{fmtDay(d.date)}</p>
      <p className="text-muted-foreground">
        {METRICS.find((m) => m.key === metric)?.label}:{" "}
        <span className="font-medium text-foreground">{fmtValue(d[metric], metric)}</span>
      </p>
      <p className="text-muted-foreground">
        Distancia: <span className="font-medium text-foreground">{fmtValue(d.km, "km")}</span>
      </p>
      <p className="text-muted-foreground">
        Tiempo: <span className="font-medium text-foreground">{fmtValue(d.time, "time")}</span>
      </p>
      <p className="text-muted-foreground">
        TSS: <span className="font-medium text-foreground">{Math.round(d.tss)}</span>
      </p>
      <p className="text-muted-foreground">
        kJ: <span className="font-medium text-foreground">{Math.round(d.kj)}</span>
      </p>
    </div>
  );
}

export default function DailyVolumeWidget() {
  const [metric, setMetric] = useState<Metric>("km");
  const [days, setDays] = useState(90);
  const { data, isLoading, isError } = useTrainingActivities(null, 1, 500, {
    startDate: isoDaysAgo(days),
  });

  const chartData = useMemo<DayRow[]>(() => {
    const map = new Map<string, DayRow>();
    for (const a of data?.data ?? []) {
      const key = a.date;
      const row = map.get(key) ?? { date: key, label: fmtDay(key), km: 0, time: 0, tss: 0, kj: 0 };
      row.km += (a.distance_meters ?? 0) / 1000;
      row.time += (a.moving_time_seconds ?? 0) / 3600;
      row.tss += a.training_load ?? 0;
      row.kj += a.kilojoules ?? 0;
      map.set(key, row);
    }
    const out: DayRow[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      out.push(map.get(iso) ?? { date: iso, label: fmtDay(iso), km: 0, time: 0, tss: 0, kj: 0 });
    }
    return out;
  }, [data, days]);

  const cfg = METRICS.find((m) => m.key === metric)!;
  const total = chartData.reduce((acc, d) => acc + d[metric], 0);
  const activeDays = chartData.filter((d) => d[metric] > 0).length;
  const best = chartData.reduce((a, b) => (b[metric] > a[metric] ? b : a), chartData[0]);
  const tickInterval = Math.max(1, Math.ceil(days / 12));

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Volumen diario</CardTitle>
          <div className="flex flex-wrap items-center gap-1">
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
            <span className="mx-1 h-4 w-px bg-border" />
            <div className="flex gap-1">
              {PERIODS.map((p) => (
                <button
                  key={p.value}
                  onClick={() => setDays(p.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                    days === p.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
        ) : isError ? (
          <p className="text-sm text-destructive py-4">Error al cargar las actividades.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-md border p-2">
                <p className="text-xs text-muted-foreground">Total {cfg.label.toLowerCase()}</p>
                <p className="text-base font-semibold tabular-nums" style={{ color: cfg.color }}>
                  {fmtValue(total, metric)}
                </p>
              </div>
              <div className="rounded-md border p-2">
                <p className="text-xs text-muted-foreground">Días con actividad</p>
                <p className="text-base font-semibold tabular-nums">{activeDays}</p>
              </div>
              <div className="rounded-md border p-2">
                <p className="text-xs text-muted-foreground">Mejor día ({best ? fmtDay(best.date) : "—"})</p>
                <p className="text-base font-semibold tabular-nums" style={{ color: cfg.color }}>
                  {best ? fmtValue(best[metric], metric) : "—"}
                </p>
              </div>
            </div>

            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={chartData} margin={{ top: 12, right: 8, bottom: 0, left: -8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                  interval={tickInterval}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  tickFormatter={(v: number) =>
                    metric === "km" ? `${Math.round(v)}` : metric === "time" ? `${v.toFixed(0)}h` : `${Math.round(v)}`
                  }
                />
                <Tooltip content={<DayTooltip metric={metric} />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
                <Bar dataKey={metric} name={cfg.label} fill={cfg.color} fillOpacity={0.8} radius={[2, 2, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </>
        )}
      </CardContent>
    </Card>
  );
}
