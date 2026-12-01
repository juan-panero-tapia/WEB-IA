import { useMemo, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import { useAthleteFormTimeline, useFormTimeline } from "@/modules/form/hooks/useForm";
import { useAthleteWellness, useMyWellness } from "@/modules/wellness/hooks/useWellness";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";
import type { ActivityRecord } from "@/modules/integrations/types";
import type { FormPoint } from "@/modules/form/types";
import type { WellnessEntry } from "@/modules/wellness/types";

/**
 * Evaluación diaria: cruza la carga interna del entrenamiento (TSS, IF, EF)
 * con la respuesta del deportista (RPE 1-10 y sensación 1-5 de Garmin/Intervals),
 * la HRV y la encuesta diaria de bienestar.
 *
 * Lógica tomada de los criterios de la academia (WKO5/NTS): el RPE debe ser
 * coherente con la carga interna (RPE ≈ IF×8), una HRV por debajo de su base
 * de 21 días con RPE alto indica fatiga acumulada, y TSS alto con fatiga
 * subjetiva alta obliga a bajar intensidad antes de seguir progresando.
 */

const PERIOD_OPTIONS = [7, 14, 30, 60];

type Tone = "good" | "warn" | "bad" | "neutral";

interface DayRow {
  date: string;
  activities: number;
  tss: number | null;
  intFactor: number | null;
  efficiency: number | null;
  hrv: number | null;
  hrvDeltaPct: number | null;
  rpe: number | null;
  feel: number | null;
  fatigue: number | null;
  sleepQuality: number | null;
  stress: number | null;
  signal: string | null;
  tone: Tone;
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmt1(n: number | null): string {
  return n == null ? "—" : n.toFixed(1).replace(".", ",");
}

function fmtInt(n: number | null): string {
  return n == null ? "—" : String(Math.round(n));
}

function fmtDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
}

function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function weighted(values: { value: number; weight: number }[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v.value));
  if (valid.length === 0) return null;
  const totalWeight = valid.reduce((sum, v) => sum + Math.max(v.weight, 1), 0);
  const total = valid.reduce((sum, v) => sum + v.value * Math.max(v.weight, 1), 0);
  return total / totalWeight;
}

function wellnessValue(entry: WellnessEntry | undefined, key: string): number | null {
  if (!entry) return null;
  return num(entry.values?.[key]);
}

function toneBadge(tone: Tone): string {
  switch (tone) {
    case "good":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "warn":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "bad":
      return "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300";
    default:
      return "border-border/60 bg-muted/30 text-muted-foreground";
  }
}

function tssClass(tss: number | null): string {
  if (tss == null) return "text-muted-foreground";
  if (tss >= 150) return "text-rose-600 dark:text-rose-400 font-semibold";
  if (tss >= 100) return "text-orange-600 dark:text-orange-400 font-semibold";
  if (tss >= 50) return "text-amber-700 dark:text-amber-400";
  return "text-emerald-700 dark:text-emerald-400";
}

function ifClass(v: number | null): string {
  if (v == null) return "text-muted-foreground";
  if (v >= 0.9) return "text-rose-600 dark:text-rose-400 font-semibold";
  if (v >= 0.8) return "text-orange-600 dark:text-orange-400";
  if (v >= 0.7) return "text-amber-700 dark:text-amber-400";
  return "text-emerald-700 dark:text-emerald-400";
}

function rpeClass(v: number | null): string {
  if (v == null) return "text-muted-foreground";
  if (v >= 8) return "text-rose-600 dark:text-rose-400 font-semibold";
  if (v >= 6) return "text-orange-600 dark:text-orange-400";
  if (v >= 4) return "text-amber-700 dark:text-amber-400";
  return "text-emerald-700 dark:text-emerald-400";
}

function feelClass(v: number | null): string {
  if (v == null) return "text-muted-foreground";
  if (v <= 2) return "text-rose-600 dark:text-rose-400 font-semibold";
  if (v === 3) return "text-amber-700 dark:text-amber-400";
  return "text-emerald-700 dark:text-emerald-400";
}

function hrvClass(v: number | null, delta: number | null): string {
  if (v == null) return "text-muted-foreground";
  if (delta != null && delta <= -10) return "text-rose-600 dark:text-rose-400 font-semibold";
  if (delta != null && delta >= 8) return "text-emerald-700 dark:text-emerald-400";
  return "text-foreground";
}

function surveyClass(v: number | null, invert = false): string {
  if (v == null) return "text-muted-foreground";
  const bad = invert ? v <= 4 : v >= 7;
  const good = invert ? v >= 7 : v <= 3;
  if (bad) return "text-rose-600 dark:text-rose-400";
  if (good) return "text-emerald-700 dark:text-emerald-400";
  return "text-foreground";
}

function activityRpe(a: ActivityRecord): number | null {
  return num(a.raw_data?.icu_rpe) ?? num(a.raw_data?.rpe) ?? num(a.raw_data?.perceived_exertion);
}

function activityFeel(a: ActivityRecord): number | null {
  return num(a.raw_data?.feel);
}

export default function EvaluationWidget() {
  const [period, setPeriod] = useState(14);

  const startDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - (period - 1));
    return d.toISOString().slice(0, 10);
  }, [period]);

  const athleteId = useTrainingAthleteId();
  const { data: activitiesResp, isLoading: loadingActivities } = useTrainingActivities(athleteId, 1, 500, {
    startDate,
  });
  const ownTimeline = useFormTimeline(period + 45, !athleteId);
  const athleteTimeline = useAthleteFormTimeline(athleteId ?? 0, period + 45, !!athleteId);
  const timeline = athleteId ? athleteTimeline.data : ownTimeline.data;
  const loadingForm = athleteId ? athleteTimeline.isLoading : ownTimeline.isLoading;
  const ownWellness = useMyWellness(1, 90);
  const athleteWellness = useAthleteWellness(athleteId ?? 0, 1, 90, !!athleteId);
  const wellnessResp = athleteId ? athleteWellness.data : ownWellness.data;
  const loadingWellness = athleteId ? athleteWellness.isLoading : ownWellness.isLoading;

  const activities = activitiesResp?.data ?? [];
  const wellness = wellnessResp?.data ?? [];

  const rows = useMemo<DayRow[]>(() => {
    // Base autonómica: 21 días previos al inicio del periodo mostrado.
    const sortedTimeline = [...(timeline ?? [])].sort((a: FormPoint, b: FormPoint) => a.date.localeCompare(b.date));
    const hrvByDate = new Map<string, number>();
    for (const point of sortedTimeline) {
      const value = num(point.hrv);
      if (value != null) hrvByDate.set(point.date, value);
    }
    const baselineValues = sortedTimeline
      .filter((p) => p.date < startDate)
      .map((p) => num(p.hrv))
      .filter((v): v is number => v != null)
      .slice(-21);
    const hrvBaseline = avg(baselineValues);

    const wellnessByDate = new Map<string, WellnessEntry>();
    for (const entry of wellness) wellnessByDate.set(entry.date, entry);

    const byDate = new Map<string, ActivityRecord[]>();
    for (const a of activities) {
      if (!a.date) continue;
      const list = byDate.get(a.date) ?? [];
      list.push(a);
      byDate.set(a.date, list);
    }

    const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));

    return dates.map((date) => {
      const dayActivities = byDate.get(date) ?? [];
      const withTss = dayActivities.filter((a) => num(a.training_load) != null);
      const tss = withTss.length
        ? withTss.reduce((sum, a) => sum + (num(a.training_load) ?? 0), 0)
        : null;

      const weightOf = (a: ActivityRecord) => num(a.training_load) ?? (num(a.moving_time_seconds) ?? 60) / 360;

      const intFactor = weighted(
        dayActivities
          .filter((a) => num(a.intensity_factor) != null)
          .map((a) => ({ value: num(a.intensity_factor)!, weight: weightOf(a) })),
      );

      const efficiency = weighted(
        dayActivities
          .filter((a) => num(a.efficiency_factor) != null)
          .map((a) => ({ value: num(a.efficiency_factor)!, weight: weightOf(a) })),
      );

      const rpeValues = dayActivities.map(activityRpe).filter((v): v is number => v != null);
      const rpe = rpeValues.length ? Math.max(...rpeValues) : null;

      const mainActivity = [...dayActivities].sort(
        (a, b) => (num(b.training_load) ?? 0) - (num(a.training_load) ?? 0),
      )[0];
      const feelCandidate = dayActivities.map(activityFeel).filter((v): v is number => v != null);
      const feel = dayActivities.length ? activityFeel(mainActivity) ?? (feelCandidate.length ? feelCandidate[0] : null) : null;

      const hrv = hrvByDate.get(date) ?? null;
      const hrvDeltaPct = hrv != null && hrvBaseline ? ((hrv - hrvBaseline) / hrvBaseline) * 100 : null;

      const survey = wellnessByDate.get(date);
      const fatigue = wellnessValue(survey, "fatigue");
      const sleepQuality = wellnessValue(survey, "sleep_quality");
      const stress = wellnessValue(survey, "stress");

      // ── Señal del día ──────────────────────────────────────────────────────
      const expectedRpe = intFactor != null ? Math.min(10, Math.max(1, intFactor * 8)) : null;
      const deviation = rpe != null && expectedRpe != null ? rpe - expectedRpe : null;
      const hrvLow = hrvDeltaPct != null && hrvDeltaPct <= -10;

      let signal: string | null = null;
      let tone: Tone = "neutral";

      if (rpe != null && rpe >= 8 && hrvLow) {
        signal = "RPE alto + HRV baja";
        tone = "bad";
      } else if (tss != null && tss >= 120 && fatigue != null && fatigue >= 7) {
        signal = "Carga alta + fatiga alta";
        tone = "bad";
      } else if (fatigue != null && fatigue >= 7 && hrvLow) {
        signal = "Fatiga alta + HRV baja";
        tone = "bad";
      } else if (feel != null && feel <= 2 && hrvLow) {
        signal = "Sensación baja + HRV baja";
        tone = "bad";
      } else if (deviation != null && deviation >= 2) {
        signal = "RPE por encima de la carga";
        tone = "warn";
      } else if (deviation != null && deviation <= -2) {
        signal = "RPE por debajo de la carga";
        tone = "warn";
      } else if (rpe != null && tss != null) {
        signal = "Coherente";
        tone = "good";
      }

      return {
        date,
        activities: dayActivities.length,
        tss: tss != null ? Math.round(tss) : null,
        intFactor,
        efficiency,
        hrv,
        hrvDeltaPct,
        rpe,
        feel,
        fatigue,
        sleepQuality,
        stress,
        signal,
        tone,
      };
    });
  }, [activities, timeline, wellness, startDate]);

  // ── Resumen e interpretación ──────────────────────────────────────────────
  const summary = useMemo(() => {
    const withTss = rows.filter((r) => r.tss != null);
    const avgTss = avg(withTss.map((r) => r.tss!));
    const avgRpe = avg(rows.map((r) => r.rpe).filter((v): v is number => v != null));
    const avgFeel = avg(rows.map((r) => r.feel).filter((v): v is number => v != null));
    const avgHrv = avg(rows.map((r) => r.hrv).filter((v): v is number => v != null));
    const avgIf = avg(rows.map((r) => r.intFactor).filter((v): v is number => v != null));

    const coherent = rows.filter((r) => r.tone === "good").length;
    const mismatchesHigh = rows.filter((r) => r.signal === "RPE por encima de la carga").length;
    const mismatchesLow = rows.filter((r) => r.signal === "RPE por debajo de la carga").length;
    const fatigueFlags = rows.filter((r) => r.tone === "bad").length;

    const latest = rows[0] ?? null;

    const parts: string[] = [];
    if (avgTss != null && avgRpe != null) {
      parts.push(
        `En ${rows.length} días con registro: TSS medio ${Math.round(avgTss)}, RPE medio ${fmt1(avgRpe)} y sensación ${avgFeel != null ? fmt1(avgFeel) : "—"}, con HRV media ${avgHrv != null ? `${Math.round(avgHrv)} ms` : "sin datos"}.`,
      );
    }
    if (mismatchesHigh + mismatchesLow === 0 && rows.length > 0) {
      parts.push("La percepción del deportista acompaña a la carga interna en todas las sesiones.");
    } else {
      const bits: string[] = [];
      if (mismatchesHigh > 0) {
        bits.push(`${mismatchesHigh} día${mismatchesHigh !== 1 ? "s" : ""} con RPE por encima de la carga`);
      }
      if (mismatchesLow > 0) {
        bits.push(`${mismatchesLow} día${mismatchesLow !== 1 ? "s" : ""} con RPE por debajo`);
      }
      parts.push(`Hay ${bits.join(" y ")}: revisa sueño, estrés o calor en esas sesiones.`);
    }
    if (fatigueFlags > 0) {
      parts.push(
        `Atención a ${fatigueFlags} día${fatigueFlags !== 1 ? "s" : ""} con fatiga subjetiva alta y HRV deprimida: son los candidatos a recuperación.`,
      );
    } else if (latest && latest.tone === "good" && avgIf != null && mismatchesHigh + mismatchesLow === 0) {
      parts.push("Sin desajustes relevantes: mantén la progresión y la lectura subjetiva como control diario.");
    }

    return {
      avgTss,
      avgRpe,
      avgFeel,
      avgHrv,
      coherent,
      mismatchesHigh,
      mismatchesLow,
      fatigueFlags,
      text: parts.join(" "),
    };
  }, [rows]);

  const isLoading = loadingActivities || loadingForm || loadingWellness;
  const hasRows = rows.length > 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-1.5">
            <ClipboardCheck className="h-4 w-4 text-cyan-600" />
            Evaluación · carga interna vs percepción
          </CardTitle>
          <div className="flex gap-1">
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  period === p ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {p}d
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Cargando evaluación…</p>
        ) : !hasRows ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Sin actividades en el periodo seleccionado.
          </p>
        ) : (
          <>
            {/* Resumen */}
            <div className="rounded-xl border border-border/60 bg-muted/20 px-4 py-3">
              <p className="text-xs leading-relaxed text-muted-foreground">{summary.text}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  { label: `TSS medio ${summary.avgTss != null ? Math.round(summary.avgTss) : "—"}`, tone: "neutral" as Tone },
                  { label: `RPE medio ${fmt1(summary.avgRpe)}`, tone: summary.avgRpe != null && summary.avgRpe >= 6 ? "warn" : "good" },
                  { label: `Sensación ${fmt1(summary.avgFeel)}`, tone: summary.avgFeel != null && summary.avgFeel <= 2.5 ? "warn" : "good" },
                  { label: `HRV ${summary.avgHrv != null ? `${Math.round(summary.avgHrv)} ms` : "—"}`, tone: "neutral" as Tone },
                  { label: `${summary.coherent} días coherentes`, tone: summary.coherent >= rows.length * 0.7 ? "good" : "warn" },
                ].map((chip) => (
                  <span
                    key={chip.label}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${toneBadge(chip.tone)}`}
                  >
                    {chip.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Tabla */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-[10px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pl-1 pr-2 text-left font-semibold">Día</th>
                    <th className="px-2 py-2 text-right font-semibold">TSS</th>
                    <th className="px-2 py-2 text-right font-semibold">IF</th>
                    <th className="px-2 py-2 text-right font-semibold">EF</th>
                    <th className="border-l border-border/60 px-2 py-2 text-right font-semibold">HRV</th>
                    <th className="px-2 py-2 text-right font-semibold">RPE</th>
                    <th className="px-2 py-2 text-right font-semibold">Sens.</th>
                    <th className="border-l border-border/60 px-2 py-2 text-right font-semibold">Fatiga</th>
                    <th className="px-2 py-2 text-right font-semibold">Sueño</th>
                    <th className="px-2 py-2 text-right font-semibold">Estrés</th>
                    <th className="px-2 py-2 pl-3 text-left font-semibold">Señal</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.date} className="border-b border-border/40 last:border-0 hover:bg-accent/20">
                      <td className="py-1.5 pl-1 pr-2 whitespace-nowrap text-xs capitalize text-foreground">
                        {fmtDay(r.date)}
                        {r.activities > 1 && (
                          <span className="ml-1 text-[10px] text-muted-foreground">×{r.activities}</span>
                        )}
                      </td>
                      <td className={`px-2 py-1.5 text-right tabular-nums text-xs ${tssClass(r.tss)}`}>{fmtInt(r.tss)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums text-xs ${ifClass(r.intFactor)}`}>{r.intFactor != null ? r.intFactor.toFixed(2) : "—"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-xs text-muted-foreground">{r.efficiency != null ? r.efficiency.toFixed(2) : "—"}</td>
                      <td className={`border-l border-border/60 px-2 py-1.5 text-right tabular-nums text-xs ${hrvClass(r.hrv, r.hrvDeltaPct)}`}>
                        {r.hrv != null ? Math.round(r.hrv) : "—"}
                        {r.hrvDeltaPct != null && Math.abs(r.hrvDeltaPct) >= 10 && (
                          <span className="ml-0.5 text-[9px] opacity-80">{r.hrvDeltaPct > 0 ? "↑" : "↓"}</span>
                        )}
                      </td>
                      <td className={`px-2 py-1.5 text-right tabular-nums text-xs ${rpeClass(r.rpe)}`}>{fmtInt(r.rpe)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums text-xs ${feelClass(r.feel)}`}>{fmtInt(r.feel)}</td>
                      <td className={`border-l border-border/60 px-2 py-1.5 text-right tabular-nums text-xs ${surveyClass(r.fatigue)}`}>{fmtInt(r.fatigue)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums text-xs ${surveyClass(r.sleepQuality, true)}`}>{fmtInt(r.sleepQuality)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums text-xs ${surveyClass(r.stress)}`}>{fmtInt(r.stress)}</td>
                      <td className="px-2 py-1.5 pl-3">
                        {r.signal ? (
                          <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${toneBadge(r.tone)}`}>
                            {r.signal}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Leyenda */}
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border/40 pt-2 text-[10px] text-muted-foreground">
              <span><strong className="text-foreground">TSS</strong> carga del día (suma de sesiones)</span>
              <span><strong className="text-foreground">IF</strong> intensidad · <strong className="text-foreground">EF</strong> eficiencia (NP/FC)</span>
              <span><strong className="text-foreground">HRV</strong> con ↑↓ si se aleja ≥10 % de su base de 21 días</span>
              <span><strong className="text-foreground">RPE</strong> 1-10 y <strong className="text-foreground">Sens.</strong> 1-5 (Garmin/Intervals)</span>
              <span><strong className="text-foreground">Encuesta</strong> fatiga/estrés 1-10 · sueño 1-10</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
