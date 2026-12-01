import type { FormPoint, FormSummary } from "@/modules/form/types";
import type { WellnessEntry } from "@/modules/wellness/types";

/**
 * Análisis del widget PMC + HRV.
 *
 * Combina las métricas del PMC (CTL, ATL, TSB y rampa de CTL), la respuesta
 * autonómica (HRV frente a su base de 21 días y FC en reposo) y la encuesta
 * diaria de bienestar. Los umbrales siguen los criterios de la academia
 * (WKO5 / NTS): rampa de CTL sostenible 3-5 pts/semana, TSB +5…+25 como
 * ventana de frescura, HRV ≤ -10 % bajo la base como señal de carga
 * autonómica y FC en reposo +3 ppm o más como alerta de recuperación.
 */

export type InsightTone = "good" | "warn" | "bad" | "neutral";

export interface InsightDriver {
  label: string;
  tone: InsightTone;
}

export interface PmcInsight {
  text: string;
  drivers: InsightDriver[];
}

interface Input {
  summary: FormSummary | undefined;
  timeline: FormPoint[] | undefined;
  wellness: WellnessEntry[] | undefined;
}

const DAY_MS = 86400000;

function fmt1(n: number): string {
  return n.toFixed(1).replace(".", ",");
}

function signed(n: number, digits = 1): string {
  const v = n.toFixed(digits).replace(".", ",");
  return n > 0 ? `+${v}` : v;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function num(v: number | null | undefined): number | null {
  return v == null || Number.isNaN(v) ? null : v;
}

function daysBetween(isoDate: string, todayIso: string): number {
  const a = new Date(`${isoDate}T00:00:00`).getTime();
  const b = new Date(`${todayIso}T00:00:00`).getTime();
  return Math.round((b - a) / DAY_MS);
}

function wellnessValue(entry: WellnessEntry, key: string): number | null {
  const raw = entry.values?.[key];
  if (typeof raw === "number") return raw;
  if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) return Number(raw);
  return null;
}

export function buildPmcInsight({ summary, timeline, wellness }: Input): PmcInsight {
  const ctl = num(summary?.ctl);
  const tsb = num(summary?.tsb);
  const hrvToday = num(summary?.hrv);
  const hrv7 = num(summary?.hrv_rolling7) ?? hrvToday;
  const rhrToday = num(summary?.resting_hr);
  const rhr7 = num(summary?.rhr_rolling7) ?? rhrToday;

  const rows = (timeline ?? [])
    .filter((r) => r?.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  // ── Rampa de CTL (7 días) ──────────────────────────────────────────────────
  const ctlRows = rows.filter((r) => num(r.ctl) != null);
  const ctlNow = ctl ?? (ctlRows.length ? num(ctlRows[ctlRows.length - 1].ctl) : null);
  const ctlPrev = ctlRows.length > 7 ? num(ctlRows[ctlRows.length - 8].ctl) : null;
  const ramp = ctlNow != null && ctlPrev != null ? ctlNow - ctlPrev : null;

  // ── Base autonómica de 21 días (excluye la última semana) ─────────────────
  const hrvValues = rows.map((r) => num(r.hrv)).filter((v): v is number => v != null);
  const rhrValues = rows.map((r) => num(r.resting_hr)).filter((v): v is number => v != null);
  const hrvBaseline = mean(hrvValues.slice(0, Math.max(hrvValues.length - 7, 0)).slice(-21));
  const rhrBaseline = mean(rhrValues.slice(0, Math.max(rhrValues.length - 7, 0)).slice(-21));

  const hrvPct = hrv7 != null && hrvBaseline ? ((hrv7 - hrvBaseline) / hrvBaseline) * 100 : null;
  const rhrDelta = rhr7 != null && rhrBaseline != null ? rhr7 - rhrBaseline : null;

  // ── Encuesta más reciente (≤ 5 días) ──────────────────────────────────────
  const todayIso = summary?.date ?? rows[rows.length - 1]?.date ?? new Date().toISOString().slice(0, 10);
  const sortedWellness = (wellness ?? [])
    .filter((w) => w?.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestSurvey =
    sortedWellness.length && daysBetween(sortedWellness[0].date, todayIso) <= 5 ? sortedWellness[0] : null;

  const fatigue = latestSurvey ? wellnessValue(latestSurvey, "fatigue") : null;
  const sleepQuality = latestSurvey ? wellnessValue(latestSurvey, "sleep_quality") : null;
  const stress = latestSurvey ? wellnessValue(latestSurvey, "stress") : null;

  // ── Señales ────────────────────────────────────────────────────────────────
  const hrvLow = hrvPct != null && hrvPct <= -10;
  const hrvHigh = hrvPct != null && hrvPct >= 8;
  const rhrUp = rhrDelta != null && rhrDelta >= 3;
  const highFatigue = fatigue != null && fatigue >= 7;
  const poorSleep = sleepQuality != null && sleepQuality <= 4;
  const highStress = stress != null && stress >= 7;

  // ── Frase 1: estado del PMC ───────────────────────────────────────────────
  let pmcSentence: string;
  if (tsb == null || ctl == null) {
    pmcSentence = "El PMC aún no tiene suficientes datos para valorar carga y frescura";
  } else {
    const rampText =
      ramp == null || Math.abs(ramp) < 0.5
        ? "rampa plana"
        : ramp > 6
          ? `rampa agresiva ${signed(ramp)}/sem`
          : ramp > 0
            ? `rampa ${ramp > 3 ? "productiva" : "moderada"} ${signed(ramp)}/sem`
            : `descarga ${signed(ramp)}/sem`;

    if (tsb > 25) {
      pmcSentence = `TSB ${signed(tsb)} y CTL ${fmt1(ctl)} (${rampText}): frescura de tapering con base consolidada`;
    } else if (tsb > 5) {
      pmcSentence = `TSB ${signed(tsb)} y CTL ${fmt1(ctl)} (${rampText}): fresco, con base asentada`;
    } else if (tsb > 0) {
      pmcSentence = `TSB ${signed(tsb)} y CTL ${fmt1(ctl)} (${rampText}): equilibrio entre carga y recuperación`;
    } else if (tsb > -10) {
      pmcSentence = `TSB ${signed(tsb)} y CTL ${fmt1(ctl)} (${rampText}): carga activa con fatiga controlada`;
    } else if (tsb > -25) {
      pmcSentence = `TSB ${signed(tsb)} y CTL ${fmt1(ctl)} (${rampText}): fatiga acumulada que limita la calidad`;
    } else {
      pmcSentence = `TSB ${signed(tsb)} y CTL ${fmt1(ctl)} (${rampText}): sobrecarga con riesgo de sobreentrenamiento`;
    }
  }

  // ── Frase 2: HRV, FC reposo y encuesta ────────────────────────────────────
  const autonomicParts: string[] = [];
  if (hrv7 != null) {
    if (hrvPct != null && hrvPct <= -10) {
      autonomicParts.push(`HRV ${fmt1(hrv7)} ms, ${Math.round(Math.abs(hrvPct))} % bajo su base de 21 días`);
    } else if (hrvPct != null && hrvPct >= 8) {
      autonomicParts.push(`HRV ${fmt1(hrv7)} ms, ${Math.round(hrvPct)} % sobre su base de 21 días`);
    } else if (hrvPct != null) {
      autonomicParts.push(`HRV ${fmt1(hrv7)} ms, en línea con su base`);
    } else {
      autonomicParts.push(`HRV ${fmt1(hrv7)} ms`);
    }
  }
  if (rhr7 != null) {
    if (rhrDelta != null && Math.abs(rhrDelta) >= 2) {
      autonomicParts.push(`FC rep. ${Math.round(rhr7)} ppm (${signed(rhrDelta, 0)})`);
    } else {
      autonomicParts.push(`FC rep. estable en ${Math.round(rhr7)} ppm`);
    }
  }

  const surveyParts: string[] = [];
  if (fatigue != null) surveyParts.push(`fatiga ${fatigue}/10`);
  if (sleepQuality != null) surveyParts.push(`sueño ${sleepQuality}/10`);
  if (stress != null && stress >= 7) surveyParts.push(`estrés ${stress}/10`);
  if (latestSurvey && surveyParts.length) {
    const surveyText =
      surveyParts.length === 1
        ? surveyParts[0]
        : `${surveyParts.slice(0, -1).join(", ")} y ${surveyParts[surveyParts.length - 1]}`;
    autonomicParts.push(
      `encuesta ${fmtSurveyDate(latestSurvey.date) === "hoy" ? "de hoy" : `del ${fmtSurveyDate(latestSurvey.date)}`}: ${surveyText}`
    );
  }

  const autonomicSentence = autonomicParts.length ? autonomicParts.join("; ") : "";

  // ── Frase 3: recomendación ────────────────────────────────────────────────
  let advice: string;
  if (
    highFatigue ||
    poorSleep ||
    (tsb != null && tsb < -25) ||
    (tsb != null && tsb < -15 && hrvLow) ||
    (hrvPct != null && hrvPct <= -20) ||
    (hrvLow && rhrUp)
  ) {
    advice = "prioriza 24-48 h en Z1-Z2, sueño e hidratación antes de meter intensidad";
  } else if (tsb != null && tsb >= 5 && !hrvLow && !rhrUp && !highStress) {
    advice = "aprovecha la frescura para una sesión clave (VO2max o test) con calentamiento progresivo";
  } else if (ramp != null && ramp > 6) {
    advice = "modera el volumen y consolida esta carga una semana antes de seguir subiendo";
  } else if (tsb != null && tsb > -10) {
    advice = "mantén el plan evitando acumular intensidad y cuida sueño e hidratación";
  } else {
    advice = "reduce un 20-30 % el volumen y vuelve a calidad cuando la HRV recupere su base";
  }

  const text = [pmcSentence, autonomicSentence, capitalize(advice)]
    .filter(Boolean)
    .map((s) => (s.endsWith(".") ? s : `${s}.`))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  // ── Drivers (chips) ───────────────────────────────────────────────────────
  const drivers: InsightDriver[] = [];
  if (tsb != null) {
    drivers.push({
      label: `TSB ${signed(tsb)}`,
      tone: tsb > 25 ? "good" : tsb > 5 ? "good" : tsb > 0 ? "neutral" : tsb > -10 ? "warn" : "bad",
    });
  }
  if (ramp != null) {
    drivers.push({
      label: `CTL ${signed(ramp)}/sem`,
      tone: ramp > 6 ? "warn" : ramp >= 0 ? "good" : "neutral",
    });
  }
  if (hrv7 != null) {
    drivers.push({
      label: hrvPct != null ? `HRV ${signed(hrvPct, 0)} % vs base` : `HRV ${fmt1(hrv7)} ms`,
      tone: hrvLow ? "bad" : hrvHigh ? "good" : "neutral",
    });
  }
  if (rhr7 != null) {
    drivers.push({
      label: `FC rep. ${Math.round(rhr7)} ppm`,
      tone: rhrUp ? "bad" : "good",
    });
  }
  if (fatigue != null || sleepQuality != null) {
    drivers.push({
      label:
        fatigue != null && sleepQuality != null
          ? `Encuesta fatiga ${fatigue}/10 · sueño ${sleepQuality}/10`
          : fatigue != null
            ? `Encuesta fatiga ${fatigue}/10`
            : `Encuesta sueño ${sleepQuality}/10`,
      tone: highFatigue || poorSleep ? "warn" : "good",
    });
  }

  return { text, drivers };
}

function capitalize(s: string): string {
  if (!s) return s;
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
}

function fmtSurveyDate(iso: string): string {  const d = new Date(`${iso}T00:00:00`);
  const today = new Date();
  const sameDay =
    d.getDate() === today.getDate() &&
    d.getMonth() === today.getMonth() &&
    d.getFullYear() === today.getFullYear();
  if (sameDay) return "hoy";
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}
