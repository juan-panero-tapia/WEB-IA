import { useMemo, useState } from "react";
import {
  Bar,
  Cell,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { cn } from "@/shared/lib/utils";
import { useScopedPowerCurve } from "@/modules/form/hooks/useForm";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

const PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

const COMPARE_OPTIONS = [
  { label: "Sin comparar", value: "none" },
  { label: "Periodo anterior", value: "previous" },
  { label: "Actividad", value: "activity" },
] as const;

type CompareMode = (typeof COMPARE_OPTIONS)[number]["value"];

interface Props {
  userId?: number | null;
  compact?: boolean;
}

interface CurvePoint {
  duration_seconds: number;
  label: string;
  watts: number | null;
  date: string | null;
}

interface ChartRow {
  label: string;
  seconds: number;
  primary: number | null;
  primaryDate: string | null;
  comparison: number | null;
  comparisonDate: string | null;
  equal: number | null;
}

function buildRows(primary?: CurvePoint[], comparison?: CurvePoint[] | null): ChartRow[] {
  const primaryMap = new Map((primary ?? []).map((item) => [item.duration_seconds, item]));
  const comparisonMap = new Map((comparison ?? []).map((item) => [item.duration_seconds, item]));
  const durations = Array.from(new Set([...primaryMap.keys(), ...comparisonMap.keys()])).sort((a, b) => a - b);

  return durations.map((seconds) => ({
    label: primaryMap.get(seconds)?.label ?? comparisonMap.get(seconds)?.label ?? `${seconds}s`,
    seconds,
    primary: primaryMap.get(seconds)?.watts ?? null,
    primaryDate: primaryMap.get(seconds)?.date ?? null,
    comparison: comparisonMap.get(seconds)?.watts ?? null,
    comparisonDate: comparisonMap.get(seconds)?.date ?? null,
    equal: null,
  })).map((row) => {
    const primaryRounded = row.primary != null ? Math.round(row.primary) : null;
    const comparisonRounded = row.comparison != null ? Math.round(row.comparison) : null;
    return {
      ...row,
      equal: primaryRounded != null && comparisonRounded != null && primaryRounded === comparisonRounded
        ? primaryRounded
        : null,
    };
  });
}

function formatDelta(primary: number | null, comparison: number | null) {
  if (primary == null || comparison == null) return null;
  const delta = primary - comparison;
  if (Math.abs(delta) < 0.05) return "0W";
  return `${delta > 0 ? "+" : ""}${Math.round(delta)}W`;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

function CustomTooltip({ active, payload, label, periodText, comparisonLabel }: any) {
  if (!active || !payload || !payload.length) return null;

  const row = payload[0]?.payload as ChartRow | undefined;
  if (!row) return null;

  return (
    <div className="rounded-lg border bg-background p-3 shadow-lg text-xs">
      <p className="font-medium mb-2">{label}</p>
      {row.primary != null && (
        <div className="space-y-0.5">
          <p className="text-blue-600 font-medium">
            {Math.round(row.primary)} W - {periodText}
          </p>
          {row.primaryDate && (
            <p className="text-muted-foreground text-[11px]">
              Fecha: {formatDate(row.primaryDate)}
            </p>
          )}
        </div>
      )}
      {row.comparison != null && (
        <div className="space-y-0.5 mt-2">
          <p className="text-orange-600 font-medium">
            {Math.round(row.comparison)} W - {comparisonLabel}
          </p>
          {row.comparisonDate && (
            <p className="text-muted-foreground text-[11px]">
              Fecha: {formatDate(row.comparisonDate)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function periodText(days: number) {
  return days === 0 ? "historico" : `${days} dias`;
}

function toStartDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export default function PowerCurveWidget({ userId = null, compact = false }: Props) {
  const athleteId = useTrainingAthleteId();
  const scopeId = userId ?? athleteId;
  const [days, setDays] = useState<number>(90);
  const [compareMode, setCompareMode] = useState<CompareMode>(compact ? "none" : "previous");
  const [comparisonDays, setComparisonDays] = useState<number>(90);
  const [selectedActivityId, setSelectedActivityId] = useState<number | null>(null);

  const effectiveCompareMode = compareMode;

  const primaryQuery = useScopedPowerCurve(scopeId, days === 0 ? undefined : { days });
  const previousQuery = useScopedPowerCurve(
    scopeId,
    effectiveCompareMode === "previous" ? { days: comparisonDays, offsetDays: days } : undefined,
    { enabled: effectiveCompareMode === "previous" },
  );
  const activityQuery = useScopedPowerCurve(
    scopeId,
    effectiveCompareMode === "activity" && selectedActivityId ? { activityId: selectedActivityId } : undefined,
    { enabled: effectiveCompareMode === "activity" && !!selectedActivityId },
  );

  const { data: activitiesResp } = useTrainingActivities(scopeId, 1, 120, {
    startDate: days > 0 ? toStartDate(days) : undefined,
    enabled: effectiveCompareMode === "activity" && !compact,
  });

  const activities = activitiesResp?.data ?? [];
  const comparisonData = effectiveCompareMode === "previous"
    ? previousQuery.data
    : effectiveCompareMode === "activity"
      ? activityQuery.data
      : null;

  const rows = useMemo(() => buildRows(primaryQuery.data, comparisonData), [primaryQuery.data, comparisonData]);
  const hasData = rows.some((row) => row.primary != null || row.comparison != null);
  const hasEqualRows = rows.some((row) => row.equal != null);
  const maxWatts = Math.max(1, ...rows.flatMap((row) => [row.primary ?? 0, row.comparison ?? 0]));
  const loading = primaryQuery.isLoading || previousQuery.isLoading || activityQuery.isLoading;

  const comparisonLabel = effectiveCompareMode === "previous"
    ? `Periodo anterior (${periodText(comparisonDays)})`
    : effectiveCompareMode === "activity"
      ? activities.find((activity) => activity.id === selectedActivityId)?.name ?? "Actividad seleccionada"
      : "";

  const missingActivitySelection = !compact && effectiveCompareMode === "activity" && !selectedActivityId;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Curva de potencia</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Mejor potencia media por duracion para comparar periodos o una actividad concreta.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="flex gap-1 rounded-md border p-1">
              {PERIOD_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  onClick={() => setDays(option.value)}
                  className={cn(
                    "rounded px-2 py-1 text-xs font-medium transition-colors",
                    days === option.value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {!compact && (
              <div className="flex flex-wrap gap-2">
                <select
                  value={compareMode}
                  onChange={(event) => setCompareMode(event.target.value as CompareMode)}
                  className="rounded-md border bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {COMPARE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {effectiveCompareMode === "previous" && (
                  <select
                    value={comparisonDays}
                    onChange={(event) => setComparisonDays(Number(event.target.value))}
                    className="rounded-md border bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    {PERIOD_OPTIONS.filter((option) => option.value > 0).map((option) => (
                      <option key={option.value} value={option.value}>
                        Anterior {option.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {!compact && effectiveCompareMode === "activity" && (
          <select
            value={selectedActivityId ?? ""}
            onChange={(event) => setSelectedActivityId(event.target.value ? Number(event.target.value) : null)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Selecciona un entrenamiento para comparar</option>
            {activities.map((activity) => (
              <option key={activity.id} value={activity.id}>
                {activity.date} - {activity.name ?? `Actividad #${activity.id}`}
              </option>
            ))}
          </select>
        )}

        {missingActivitySelection ? (
          <p className="py-4 text-sm text-muted-foreground">
            Selecciona un entrenamiento para comparar su curva de potencia con el periodo activo.
          </p>
        ) : loading ? (
          <p className="py-4 text-sm text-muted-foreground">Cargando curva de potencia...</p>
        ) : !hasData ? (
          <p className="py-4 text-sm text-muted-foreground">
            Sin datos suficientes de potencia. Sincroniza streams de Intervals.icu para calcular la curva minuto a minuto.
          </p>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={compact ? 220 : 420}>
              <ComposedChart data={rows} margin={{ top: 16, right: 16, bottom: 24, left: -8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  width={48}
                  domain={[0, Math.ceil(maxWatts * 1.18)]}
                  tickFormatter={(value: number) => `${value}W`}
                />
                <Tooltip
                  content={
                    <CustomTooltip
                      periodText={periodText(days)}
                      comparisonLabel={comparisonLabel}
                    />
                  }
                />
                <Legend formatter={(value) => (value === "primary" ? `Periodo ${periodText(days)}` : comparisonLabel || "Comparativa")} />
                {hasEqualRows && (
                  <Bar dataKey="equal" name="equal" barSize={16} isAnimationActive={false} legendType="none">
                    {rows.map((row) => (
                      <Cell key={row.seconds} fill={row.equal != null ? "rgba(220, 38, 38, 0.3)" : "transparent"} />
                    ))}
                  </Bar>
                )}
                <Line
                  type="monotone"
                  dataKey="primary"
                  name="primary"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, strokeWidth: 0 }}
                  connectNulls
                  isAnimationActive={false}
                />
                {effectiveCompareMode !== "none" && comparisonLabel && (
                  <Line
                    type="monotone"
                    dataKey="comparison"
                    name="comparison"
                    stroke="#f97316"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={{ r: 2, strokeWidth: 0 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                )}
                {!compact && rows.map((row) => {
                  const delta = formatDelta(row.primary, row.comparison);
                  if (!delta || row.primary == null) return null;
                  return (
                    <ReferenceDot
                      key={row.seconds}
                      x={row.label}
                      y={row.primary}
                      r={0}
                      ifOverflow="extendDomain"
                      label={{
                        value: delta,
                        position: "bottom",
                        offset: 14,
                        fill: delta.startsWith("+") ? "#16a34a" : delta.startsWith("-") ? "#dc2626" : "hsl(var(--muted-foreground))",
                        fontSize: 10,
                      }}
                    />
                  );
                })}
              </ComposedChart>
            </ResponsiveContainer>

            <div className={cn("grid gap-2", compact ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6")}>
              {rows.map((row) => (
                <div key={row.seconds} className="rounded-md border p-2 text-center">
                  <p className="text-xs text-muted-foreground">{row.label}</p>
                  <p className="text-base font-semibold tabular-nums text-blue-600">
                    {row.primary != null ? `${Math.round(row.primary)}W` : "-"}
                  </p>
                  {!compact && effectiveCompareMode !== "none" && (
                    <p className="text-[11px] text-muted-foreground">
                      {row.comparison != null ? `${Math.round(row.comparison)}W` : "-"}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
