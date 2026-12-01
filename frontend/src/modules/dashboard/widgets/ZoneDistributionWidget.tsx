import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import { DEFAULT_TIME_RANGE_DAYS, TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

// IF-based 5-zone model (Coggan)
const ZONES = [
  { label: "Z1 Recuperación", color: "#94a3b8", ifMax: 0.55 },
  { label: "Z2 Base aeróbica", color: "#22c55e", ifMax: 0.75 },
  { label: "Z3 Tempo",         color: "#eab308", ifMax: 0.90 },
  { label: "Z4 Umbral",        color: "#f97316", ifMax: 1.05 },
  { label: "Z5 VO₂max+",      color: "#ef4444", ifMax: Infinity },
];

function classifyZone(intensityFactor: number | null | undefined): number {
  if (intensityFactor === null || intensityFactor === undefined || intensityFactor <= 0) return -1;
  return ZONES.findIndex((z) => intensityFactor < z.ifMax);
}

function fmtHours(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

interface Props {
  userId?: number | null;
  compact?: boolean;
}

export default function ZoneDistributionWidget({ userId = null, compact = false }: Props = {}) {
  const athleteId = useTrainingAthleteId();
  const scopeId = userId ?? athleteId;
  const [days, setDays] = useState<number>(DEFAULT_TIME_RANGE_DAYS);
  const standalone = !compact;
  const startDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
  })();

  const { data: activitiesResp, isLoading } = useTrainingActivities(scopeId, 1, 500, { startDate });
  const activities = activitiesResp?.data ?? [];

  const zoneTotals = ZONES.map((z, i) => {
    let seconds = 0;

    for (const a of activities) {
      const raw = a.raw_data ?? {};

      // 1. Intervals.icu power zones: icu_zone_times is [{id:"Z1",secs:N}, ...] with up to 8 zones (Z1-Z7 + SS)
      if (raw.icu_zone_times && Array.isArray(raw.icu_zone_times) && raw.icu_zone_times.length > 0) {
        const tiz = raw.icu_zone_times as Array<{ id: string; secs: number }>;
        const secsFor = (id: string) => tiz.find((z) => z.id === id)?.secs ?? 0;
        if (i === 0) seconds += secsFor("Z1");
        else if (i === 1) seconds += secsFor("Z2");
        else if (i === 2) seconds += secsFor("Z3");
        else if (i === 3) seconds += secsFor("Z4");
        else if (i === 4) seconds += secsFor("Z5") + secsFor("Z6") + secsFor("Z7");
      }
      // 2. Legacy flat array format (time_in_zones with 5+ numbers)
      else if (raw.time_in_zones && Array.isArray(raw.time_in_zones) && raw.time_in_zones.length >= 5) {
        const tiz = raw.time_in_zones;
        if (i === 0) seconds += tiz[0] ?? 0;
        else if (i === 1) seconds += tiz[1] ?? 0;
        else if (i === 2) seconds += tiz[2] ?? 0;
        else if (i === 3) seconds += tiz[3] ?? 0;
        else if (i === 4) seconds += tiz.slice(4).reduce((sum: number, v: number) => sum + (v ?? 0), 0);
      }
      // 3. Intervals.icu HR zones: icu_hr_zone_times is a flat array of 7 values
      else if (raw.icu_hr_zone_times && Array.isArray(raw.icu_hr_zone_times) && raw.icu_hr_zone_times.length >= 5) {
        const htiz = raw.icu_hr_zone_times as number[];
        if (i === 0) seconds += htiz[0] ?? 0;
        else if (i === 1) seconds += htiz[1] ?? 0;
        else if (i === 2) seconds += htiz[2] ?? 0;
        else if (i === 3) seconds += htiz[3] ?? 0;
        else if (i === 4) seconds += htiz.slice(4).reduce((sum: number, v: number) => sum + (v ?? 0), 0);
      }
      // 4. Legacy HR zone format
      else if (raw.hr_time_in_zones && Array.isArray(raw.hr_time_in_zones) && raw.hr_time_in_zones.length >= 5) {
        const htiz = raw.hr_time_in_zones;
        if (i === 0) seconds += htiz[0] ?? 0;
        else if (i === 1) seconds += htiz[1] ?? 0;
        else if (i === 2) seconds += htiz[2] ?? 0;
        else if (i === 3) seconds += htiz[3] ?? 0;
        else if (i === 4) seconds += htiz.slice(4).reduce((sum: number, v: number) => sum + (v ?? 0), 0);
      }
      // 5. Fallback: classify entire activity by IF (from DB or from icu_intensity/100)
      else {
        const ifVal = a.intensity_factor ?? (raw.icu_intensity != null ? Number(raw.icu_intensity) / 100 : null);
        if (classifyZone(ifVal) === i) {
          seconds += a.moving_time_seconds ?? 0;
        }
      }
    }

    return {
      name: z.label,
      color: z.color,
      seconds,
    };
  });

  const total = zoneTotals.reduce((s, z) => s + z.seconds, 0);
  const hasData = total > 0;
  const maxSecs = Math.max(...zoneTotals.map((z) => z.seconds), 1);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Distribución por Zonas</CardTitle>
          {/* Date range filters */}
          {standalone && (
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
        {hasData && (
          <p className="text-xs text-muted-foreground mt-1">Basado en IF (NP/FTP) — actividades con potencia normalizada</p>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">Cargando…</div>
        ) : !hasData ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground text-center px-4">
            Sin datos de intensidad. Sincroniza con Intervals.icu para ver la distribución por zonas.
          </div>
        ) : (
          <div className="space-y-3">
            {/* Barras CSS: Z5 VO₂max+ arriba → Z1 Recuperación abajo */}
            <div className="space-y-1.5">
              {[...zoneTotals].reverse().map((z) => {
                const barPct = Math.round((z.seconds / maxSecs) * 100);
                const timePct = total > 0 ? Math.round((z.seconds / total) * 100) : 0;
                return (
                  <div key={z.name} className="flex items-center gap-2 text-xs">
                    <span className="w-[90px] shrink-0 text-right text-muted-foreground leading-tight">
                      {z.name.replace(/^Z\d\s/, "")}
                    </span>
                    <div className="flex-1 h-5 bg-muted rounded overflow-hidden">
                      <div
                        className="h-full rounded transition-all"
                        style={{ width: `${barPct}%`, backgroundColor: z.color }}
                      />
                    </div>
                    <span className="w-[72px] shrink-0 text-right text-muted-foreground tabular-nums">
                      {fmtHours(z.seconds)} ({timePct}%)
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-5 gap-1 text-center">
              {zoneTotals.map((z, i) => (
                <div key={i} className="text-xs">
                  <div className="font-medium">{ZONES[i].label.split(" ")[0]}</div>
                  <div className="text-muted-foreground">{fmtHours(z.seconds)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
