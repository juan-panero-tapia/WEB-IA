import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAthleteFormTimeline, useFormTimeline } from "@/modules/form/hooks/useForm";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

const PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

interface Props {
  period?: number;
  onPeriodChange?: (p: number) => void;
}

export default function FormTSBWidget({ period: propPeriod, onPeriodChange }: Props = {}) {
  const [internalPeriod, setInternalPeriod] = useState(90);
  const period = propPeriod ?? internalPeriod;
  const setPeriod = onPeriodChange ?? setInternalPeriod;
  const standalone = propPeriod === undefined;

  const athleteId = useTrainingAthleteId();
  const ownTimeline = useFormTimeline(undefined, !athleteId);
  const athleteTimeline = useAthleteFormTimeline(athleteId ?? 0, undefined, !!athleteId);
  const timeline = athleteId ? athleteTimeline.data : ownTimeline.data;
  const isLoading = athleteId ? athleteTimeline.isLoading : ownTimeline.isLoading;

  const sorted = (timeline ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const sliced = sorted.slice(-period);
  const hasData = sorted.length > 0;
  const interval = sliced.length > 60 ? Math.floor(sliced.length / 8) : sliced.length > 20 ? 6 : 3;

  const chartData = sliced.map((r) => ({
    label: r.date.slice(5),
    TSB: r.tsb != null ? +r.tsb.toFixed(1) : null,
  }));

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Forma (TSB)</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">Positivo = fresco · Negativo = fatigado</p>
          </div>
          {standalone && (
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => setPeriod(o.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                    period === o.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-4">Cargando datos…</p>
        ) : !hasData ? (
          <p className="text-sm text-muted-foreground py-4">Sin datos de TSB.</p>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={interval} />
                <YAxis tick={{ fontSize: 11 }} width={36} />
                <Tooltip
                  contentStyle={{ fontSize: 12 }}
                  formatter={(v: number) => [`${v?.toFixed(1)}`, "TSB"]}
                  labelFormatter={(l) => `Fecha: ${l}`}
                />
                <ReferenceLine y={0} stroke="hsl(var(--border))" strokeWidth={1.5} />
                <ReferenceLine y={5} stroke="#16a34a" strokeDasharray="4 2" strokeWidth={1} />
                <ReferenceLine y={-20} stroke="#ef4444" strokeDasharray="4 2" strokeWidth={1} />
                <Bar dataKey="TSB" isAnimationActive={false} maxBarSize={12}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={index}
                      fill={(entry.TSB ?? 0) >= 0 ? "#16a34a" : "#ef4444"}
                      fillOpacity={0.85}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 rounded-sm bg-emerald-600 opacity-85" /> TSB &gt; 0 · Fresco
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 rounded-sm bg-red-500 opacity-85" /> TSB &lt; 0 · Fatigado
              </span>
              <span className="flex items-center gap-1.5 ml-auto">Zona óptima: +5 a -20</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
