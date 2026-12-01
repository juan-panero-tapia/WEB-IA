import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAthleteFormTimeline, useFormTimeline } from "@/modules/form/hooks/useForm";

function useFormForUser(userId: number | null) {
  const own = useFormTimeline();
  const admin = useAthleteFormTimeline(userId ?? 0);
  return userId !== null ? admin : own;
}

function fmt1(n: number | null | undefined) {
  return n != null ? n.toFixed(1) : "—";
}
function tsbColor(tsb: number | null | undefined) {
  if (tsb == null) return "text-muted-foreground";
  if (tsb > 5) return "text-green-600";
  if (tsb < -20) return "text-red-600";
  return "text-amber-600";
}

function StatCard({ label, value, unit, color }: { label: string; value: string; unit: string; color: string }) {
  return (
    <div className="rounded-md border p-3 space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${color}`}>
        {value}
        {unit && <span className="text-xs font-normal text-muted-foreground ml-1">{unit}</span>}
      </p>
    </div>
  );
}

interface Props {
  userId?: number | null;
}

export default function FitnessFormChart({ userId = null }: Props) {
  const { data: records, isLoading } = useFormForUser(userId);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Fitness / Fatiga / Forma (CTL · ATL · TSB)</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">Cargando…</div>
        ) : !records || records.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
            Sin datos de wellness. Sincroniza con Intervals.icu.
          </div>
        ) : (() => {
          const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
          const latest = sorted[sorted.length - 1];
          const chartData = sorted.map((r) => ({
            label: r.date.slice(5),
            CTL: r.ctl != null ? +r.ctl.toFixed(1) : null,
            ATL: r.atl != null ? +r.atl.toFixed(1) : null,
            TSB: r.tsb != null ? +r.tsb.toFixed(1) : null,
          }));
          return (
            <div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-4">
                <StatCard label="Fitness (CTL)" value={fmt1(latest.ctl)} unit="TSS/día" color="text-blue-600" />
                <StatCard label="Fatiga (ATL)"  value={fmt1(latest.atl)} unit=""        color="text-red-500" />
                <StatCard label="Forma (TSB)"   value={fmt1(latest.tsb)} unit=""        color={tsbColor(latest.tsb)} />
                <StatCard label="HRV"           value={fmt1(latest.hrv)} unit="ms"      color="text-purple-600" />
              </div>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={Math.floor(chartData.length / 8)} />
                  <YAxis tick={{ fontSize: 10 }} width={36} />
                  <Tooltip contentStyle={{ fontSize: 12 }} formatter={(v: number, n: string) => [`${v.toFixed(1)}`, n]} />
                  <ReferenceLine y={0} stroke="hsl(var(--border))" strokeDasharray="4 2" />
                  <Line type="monotone" dataKey="CTL" stroke="#2563eb" dot={false} strokeWidth={2} isAnimationActive={false} />
                  <Line type="monotone" dataKey="ATL" stroke="#ef4444" dot={false} strokeWidth={2} isAnimationActive={false} />
                  <Line type="monotone" dataKey="TSB" stroke="#16a34a" dot={false} strokeWidth={1.5} strokeDasharray="4 2" isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
              <p className="text-xs text-muted-foreground mt-1 text-right">Fuente: Intervals.icu</p>
            </div>
          );
        })()}
      </CardContent>
    </Card>
  );
}
