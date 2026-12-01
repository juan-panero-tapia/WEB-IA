import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, ExternalLink } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { ActivityStream } from "@/modules/integrations/types";

const LEFT_COLOR = "#0ea5e9";
const RIGHT_COLOR = "#f59e0b";
const BALANCE_COLOR = "#8b5cf6";
const TARGET_POINTS = 320;

function fmtClock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

function fmtPct(value: number | null | undefined, digits = 1): string {
  return value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(digits)}%`;
}

function fmtNum(value: number | null | undefined, digits = 1, unit = ""): string {
  return value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(digits)}${unit}`;
}

interface Stats {
  n: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  p05: number | null;
  p50: number | null;
  p95: number | null;
}

function summarize(values: Array<number | null | undefined>, excludeZero = true): Stats {
  const clean = values
    .map((value) => (value == null ? null : Number(value)))
    .filter((value): value is number => value != null && Number.isFinite(value) && (!excludeZero || value > 0));
  if (clean.length === 0) return { n: 0, mean: null, min: null, max: null, p05: null, p50: null, p95: null };
  const ordered = [...clean].sort((a, b) => a - b);
  const pct = (p: number) => ordered[Math.max(0, Math.min(ordered.length - 1, Math.round((p / 100) * (ordered.length - 1))))];
  return {
    n: clean.length,
    mean: clean.reduce((sum, value) => sum + value, 0) / clean.length,
    min: ordered[0],
    max: ordered[ordered.length - 1],
    p05: pct(5),
    p50: pct(50),
    p95: pct(95),
  };
}

function Gauge({ label, value, color }: { label: string; value: number | null; color: string }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative h-20 w-20">
        <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
          <circle cx="40" cy="40" r={radius} fill="none" stroke="currentColor" strokeWidth="7" className="text-muted/25" />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${(circumference * pct) / 100} ${circumference}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-sm font-bold tabular-nums leading-none">{fmtPct(value, 1)}</span>
          <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-background/60 px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold tabular-nums leading-tight">{value}</p>
      {hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

interface Props {
  stream: ActivityStream | null | undefined;
  garminActivityId?: string | null;
}

export default function CyclingDynamicsCard({ stream, garminActivityId }: Props) {
  const [metric, setMetric] = useState<"smoothness" | "torque" | "balance" | "rawTorque">("smoothness");
  const channels = stream?.channels ?? {};

  const data = useMemo(() => {
    const time = channels.time ?? [];
    const leftSmooth = channels.left_pedal_smoothness ?? [];
    const rightSmooth = channels.right_pedal_smoothness ?? [];
    const leftTorque = channels.left_torque_effectiveness ?? [];
    const rightTorque = channels.right_torque_effectiveness ?? [];
    const balance = channels.left_right_balance ?? [];
    const rawTorque = channels.torque ?? [];
    const cadence = channels.cadence ?? [];
    const watts = channels.watts ?? [];

    const length = Math.max(
      time.length,
      leftSmooth.length,
      rightSmooth.length,
      leftTorque.length,
      rightTorque.length,
      balance.length,
    );
    if (length === 0) return null;

    const pairedIndexes: number[] = [];
    for (let index = 0; index < length; index += 1) {
      const ls = leftSmooth[index];
      const rs = rightSmooth[index];
      const lt = leftTorque[index];
      const rt = rightTorque[index];
      if (ls == null && rs == null && lt == null && rt == null) continue;
      pairedIndexes.push(index);
    }
    if (pairedIndexes.length < 20) return null;

    const pedaling = pairedIndexes.filter((index) => {
      const values = [
        leftSmooth[index],
        rightSmooth[index],
        leftTorque[index],
        rightTorque[index],
      ];
      return values.some((value) => value != null && Number(value) > 0);
    });

    const smoothLeft = summarize(leftSmooth);
    const smoothRight = summarize(rightSmooth);
    const torqueLeft = summarize(leftTorque);
    const torqueRight = summarize(rightTorque);
    const rawTorqueStats = summarize(rawTorque);
    const cadenceStats = summarize(cadence);
    const wattsStats = summarize(watts);
    const balanceClean = balance
      .map((value) => (value == null ? null : Number(value)))
      .filter((value): value is number => value != null && Number.isFinite(value) && value > 0 && value < 100);
    const balanceMean = balanceClean.length
      ? balanceClean.reduce((sum, value) => sum + value, 0) / balanceClean.length
      : null;

    const step = Math.max(1, Math.ceil(length / TARGET_POINTS));
    const series: Array<{
      t: number;
      ls: number | null;
      rs: number | null;
      lt: number | null;
      rt: number | null;
      bal: number | null;
      torque: number | null;
    }> = [];
    for (let index = 0; index < length; index += step) {
      series.push({
        t: time[index] ?? index,
        ls: leftSmooth[index] ?? null,
        rs: rightSmooth[index] ?? null,
        lt: leftTorque[index] ?? null,
        rt: rightTorque[index] ?? null,
        bal: balance[index] != null && Number(balance[index]) > 0 && Number(balance[index]) < 100 ? Number(balance[index]) : null,
        torque: rawTorque[index] ?? null,
      });
    }

    return {
      smoothLeft,
      smoothRight,
      torqueLeft,
      torqueRight,
      rawTorqueStats,
      cadenceStats,
      wattsStats,
      balanceMean,
      balanceMin: balanceClean.length ? Math.min(...balanceClean) : null,
      balanceMax: balanceClean.length ? Math.max(...balanceClean) : null,
      paired: pairedIndexes.length,
      pedaling: pedaling.length,
      pedalingPct: (pedaling.length / pairedIndexes.length) * 100,
      series,
      hasSmoothness: smoothLeft.n > 0 || smoothRight.n > 0,
      hasTorque: torqueLeft.n > 0 || torqueRight.n > 0,
      hasBalance: balanceClean.length > 0,
      hasRawTorque: rawTorqueStats.n > 0,
    };
  }, [channels]);

  if (!data) return null;

  const options = [
    { key: "smoothness" as const, label: "Suavidad", enabled: data.hasSmoothness },
    { key: "torque" as const, label: "Eficacia del par", enabled: data.hasTorque },
    { key: "balance" as const, label: "Equilibrio", enabled: data.hasBalance },
    { key: "rawTorque" as const, label: "Par", enabled: data.hasRawTorque },
  ].filter((option) => option.enabled);

  const balanceLeft = data.balanceMean;
  const balanceRight = balanceLeft != null ? 100 - balanceLeft : null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-cyan-500" />
              Dinámica de ciclismo
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Representación tipo Garmin Cycling Dynamics: suavidad, eficacia del par y equilibrio izquierda/derecha.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-300">
              Garmin Cycling Dynamics
            </span>
            {garminActivityId ? (
              <a
                href={`https://connect.garmin.com/app/activity/${garminActivityId}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Ver en Garmin <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border bg-muted/20 p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Suavidad de pedaleo</p>
            <div className="flex items-center justify-around">
              <Gauge label="Izq" value={data.smoothLeft.mean} color={LEFT_COLOR} />
              <Gauge label="Der" value={data.smoothRight.mean} color={RIGHT_COLOR} />
            </div>
            <p className="mt-1 text-center text-[10px] text-muted-foreground">
              P05–P95: izq {fmtPct(data.smoothLeft.p05, 0)}–{fmtPct(data.smoothLeft.p95, 0)} · der {fmtPct(data.smoothRight.p05, 0)}–{fmtPct(data.smoothRight.p95, 0)}
            </p>
          </div>

          <div className="rounded-xl border bg-muted/20 p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Eficacia del par</p>
            <div className="flex items-center justify-around">
              <Gauge label="Izq" value={data.torqueLeft.mean} color={LEFT_COLOR} />
              <Gauge label="Der" value={data.torqueRight.mean} color={RIGHT_COLOR} />
            </div>
            <p className="mt-1 text-center text-[10px] text-muted-foreground">
              P05–P95: izq {fmtPct(data.torqueLeft.p05, 0)}–{fmtPct(data.torqueLeft.p95, 0)} · der {fmtPct(data.torqueRight.p05, 0)}–{fmtPct(data.torqueRight.p95, 0)}
            </p>
          </div>

          <div className="rounded-xl border bg-muted/20 p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Equilibrio izquierda/derecha</p>
            {balanceLeft != null && balanceRight != null ? (
              <>
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Izquierda</p>
                    <p className="text-2xl font-bold tabular-nums" style={{ color: LEFT_COLOR }}>{balanceLeft.toFixed(1)}%</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Derecha</p>
                    <p className="text-2xl font-bold tabular-nums" style={{ color: RIGHT_COLOR }}>{balanceRight.toFixed(1)}%</p>
                  </div>
                </div>
                <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-muted">
                  <div style={{ width: `${balanceLeft}%`, backgroundColor: LEFT_COLOR }} />
                  <div style={{ width: `${balanceRight}%`, backgroundColor: RIGHT_COLOR }} />
                </div>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Rango {fmtPct(data.balanceMin, 0)}–{fmtPct(data.balanceMax, 0)} de izquierda
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Sin datos de equilibrio.</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Muestras dinámicas" value={data.paired.toLocaleString("es-ES")} hint={`${data.pedalingPct.toFixed(1)}% pedaleando`} />
          <Stat label="Par medio" value={fmtNum(data.rawTorqueStats.mean, 1, " Nm")} hint={`P95 ${fmtNum(data.rawTorqueStats.p95, 1, " Nm")}`} />
          <Stat label="Cadencia pedaleando" value={fmtNum(data.cadenceStats.mean, 0, " rpm")} hint={`P95 ${fmtNum(data.cadenceStats.p95, 0, " rpm")}`} />
          <Stat label="Potencia pedaleando" value={fmtNum(data.wattsStats.mean, 0, " W")} hint={`P95 ${fmtNum(data.wattsStats.p95, 0, " W")}`} />
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evolución durante la sesión</p>
            <div className="flex flex-wrap gap-1">
              {options.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setMetric(option.key)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    metric === option.key
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis
                  dataKey="t"
                  tickFormatter={(value) => fmtClock(Number(value))}
                  minTickGap={60}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  width={40}
                  domain={metric === "balance" ? [0, 100] : ["auto", "auto"]}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  labelFormatter={(value) => fmtClock(Number(value))}
                  formatter={(value, name) => {
                    const labels: Record<string, string> = {
                      ls: "Suavidad izq",
                      rs: "Suavidad der",
                      lt: "Par izq",
                      rt: "Par der",
                      bal: "Equilibrio izq",
                      torque: "Par",
                    };
                    const unit = metric === "rawTorque" ? " Nm" : "%";
                    return [`${Number(value).toFixed(1)}${unit}`, labels[String(name)] ?? String(name)];
                  }}
                />
                <Legend formatter={(value) => {
                  const labels: Record<string, string> = {
                    ls: "Izquierda",
                    rs: "Derecha",
                    lt: "Izquierda",
                    rt: "Derecha",
                    bal: "Equilibrio",
                    torque: "Par",
                  };
                  return labels[String(value)] ?? String(value);
                }} />
                {metric === "balance" ? <ReferenceLine y={50} stroke="#94a3b8" strokeDasharray="4 4" /> : null}
                {metric === "smoothness" ? (
                  <>
                    <Line type="monotone" dataKey="ls" stroke={LEFT_COLOR} strokeWidth={1.6} dot={false} connectNulls name="ls" />
                    <Line type="monotone" dataKey="rs" stroke={RIGHT_COLOR} strokeWidth={1.6} dot={false} connectNulls name="rs" />
                  </>
                ) : null}
                {metric === "torque" ? (
                  <>
                    <Line type="monotone" dataKey="lt" stroke={LEFT_COLOR} strokeWidth={1.6} dot={false} connectNulls name="lt" />
                    <Line type="monotone" dataKey="rt" stroke={RIGHT_COLOR} strokeWidth={1.6} dot={false} connectNulls name="rt" />
                  </>
                ) : null}
                {metric === "balance" ? (
                  <Line type="monotone" dataKey="bal" stroke={BALANCE_COLOR} strokeWidth={1.6} dot={false} connectNulls name="bal" />
                ) : null}
                {metric === "rawTorque" ? (
                  <Line type="monotone" dataKey="torque" stroke="#10b981" strokeWidth={1.6} dot={false} connectNulls name="torque" />
                ) : null}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Las métricas de suavidad, par y equilibrio solo se registran mientras pedaleas; los tramos de coasting se excluyen de las medias y aparecen como huecos en la gráfica.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
