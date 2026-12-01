import { Navigate, useLocation, useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useSleepNight, useAthleteSleepNight } from "../hooks/useSleep";
import { useAuthStore } from "@/shared/auth.store";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Cell,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import {
  Activity,
  AlertCircle,
  Clock,
  Heart,
  Info,
  Moon,
  ShieldAlert,
  Sparkles,
  Zap,
} from "lucide-react";
import SectionHero from "@/shared/components/SectionHero";

// Helpers
function toHoursAndMins(secs: number | null): string {
  if (secs == null) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return `${h}h ${m}m`;
}

function fmtFullDate(iso: string): string {
  try {
    return new Date(iso + "T00:00:00").toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch (e) {
    return iso;
  }
}

export default function SleepNightDetailPage() {
  const { date, userId } = useParams<{ date: string; userId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAuthStore((s) => s.user);
  const isAdminView = !!userId && currentUser?.role === "admin";
  const isCoachView = !!userId && currentUser?.role === "coach";
  const isAthleteView = isAdminView || isCoachView;
  const uid = Number(userId);

  // Fetch Athlete Profile if in Admin view
  const { data: athlete } = useQuery({
    queryKey: ["athlete-profile", uid],
    queryFn: async () => {
      const { data } = await api.get<{ data: { first_name: string; last_name: string } }>(`/athletes/${uid}`);
      return data.data;
    },
    enabled: isAdminView && !isNaN(uid),
  });

  // Query sleep data
  const athleteQuery = useAthleteSleepNight(uid, date ?? "");
  const userQuery = useSleepNight(date ?? "");
  const query = isAthleteView ? athleteQuery : userQuery;
  const { data: night, isLoading, error } = query;

  if (isCoachView && location.pathname.startsWith("/athletes")) {
    return <Navigate to={`/coach/${userId}/sleep/${date}`} replace />;
  }

  if (isLoading) {
    return (
      <div className="flex h-[500px] flex-col items-center justify-center gap-3 text-center">
        <Moon className="h-12 w-12 animate-pulse text-indigo-500" />
        <p className="text-sm text-muted-foreground font-semibold">Cargando análisis detallado y gráfico de sueño...</p>
      </div>
    );
  }

  if (error || !night) {
    return (
      <Card className="border-rose-500/20 bg-rose-500/5">
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <ShieldAlert className="h-14 w-14 text-rose-500" />
          <h3 className="text-lg font-bold">Detalle nocturno no disponible</h3>
          <p className="max-w-md text-sm text-muted-foreground leading-relaxed">
            No se han encontrado registros de sueño minuto a minuto para la fecha{" "}
            <span className="font-semibold text-foreground">{date}</span>. Asegúrate de sincronizar tu reloj inteligente.
          </p>
          <button
            onClick={() => navigate(-1)}
            className="mt-2 rounded bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Volver
          </button>
        </CardContent>
      </Card>
    );
  }

  // Prev/Next day navigation helpers
  function offsetDate(iso: string, days: number): string {
    try {
      const d = new Date(iso + "T00:00:00");
      d.setDate(d.getDate() + days);
      return d.toISOString().slice(0, 10);
    } catch {
      return iso;
    }
  }
  const prevDateStr = offsetDate(date ?? "", -1);
  const nextDateStr = offsetDate(date ?? "", 1);
  const isNextFuture = nextDateStr > new Date().toISOString().slice(0, 10);
  function navigateToDate(target: string) {
    if (isAdminView) {
      navigate(`/athletes/${userId}/sleep/${target}`);
    } else if (isCoachView) {
      navigate(`/coach/${userId}/sleep/${target}`);
    } else {
      navigate(`/sleep/${target}`);
    }
  }

  // Sleep stages calculation
  const totalSecs = night.total_sleep_seconds ?? 0;
  const deepSecs = night.deep_sleep_seconds ?? 0;
  const remSecs = night.rem_sleep_seconds ?? 0;
  const lightSecs = night.light_sleep_seconds ?? 0;
  const awakeSecs = Math.max(0, totalSecs - (deepSecs + remSecs + lightSecs));

  const deepPct = totalSecs > 0 ? Math.round((deepSecs / totalSecs) * 100) : 0;
  const remPct = totalSecs > 0 ? Math.round((remSecs / totalSecs) * 100) : 0;
  const lightPct = totalSecs > 0 ? Math.round((lightSecs / totalSecs) * 100) : 0;
  const awakePct = totalSecs > 0 ? Math.round((awakeSecs / totalSecs) * 100) : 0;

  // Score categorization
  const score = night.sleep_score ?? 0;
  let scoreColor = "text-rose-500 stroke-rose-500";
  let scoreBg = "bg-rose-500/10 border-rose-500/20";
  let scoreLabel = "Deficiente";
  let scoreDesc = "La recuperación fisiológica de esta noche fue insuficiente. Intenta cenar más temprano y regularizar tus horarios.";

  if (score >= 80) {
    scoreColor = "text-emerald-500 stroke-emerald-500";
    scoreBg = "bg-emerald-500/10 border-emerald-500/20";
    scoreLabel = "Excelente";
    scoreDesc = "Excelente calidad de sueño. Tu cuerpo y sistema nervioso autónomo se encuentran en plenas condiciones.";
  } else if (score >= 60) {
    scoreColor = "text-amber-500 stroke-amber-500";
    scoreBg = "bg-amber-500/10 border-amber-500/20";
    scoreLabel = "Adecuado";
    scoreDesc = "Descanso reparador básico. Ideal para mantener tu rutina habitual sin cargas extremas.";
  }

  // Advanced coaching recommendation engine (8 distinct clinical-athletic profiles)
  let recommendation = "";
  let recIcon = <Info className="h-5 w-5 text-indigo-500 shrink-0" />;
  let recBg = "bg-indigo-500/5 border-indigo-500/10";
  let recTitle = "Recomendación deportiva";

  const deepHrs = deepSecs / 3600;
  const remHrs = remSecs / 3600;
  const totalHrs = totalSecs / 3600;
  const hrv = night.hrv;
  const rhr = night.resting_hr;
  const spo2 = night.avg_spo2;
  const awakeCount = night.awake_count ?? 0;

  // 1. Extreme fatigue / physiological alert (Low HRV, High RHR)
  if ((hrv != null && hrv < 40) || (rhr != null && rhr > 62)) {
    recIcon = <ShieldAlert className="h-5 w-5 text-rose-500 shrink-0" />;
    recBg = "bg-rose-500/5 border-rose-500/10";
    recTitle = "Alerta: Sobrecarga Cardiovascular";
    recommendation = `Tus marcadores autónomos nocturnos (HRV: ${hrv ? `${Math.round(hrv)}ms` : "—"} y Frecuencia en Reposo: ${rhr ? `${rhr}bpm` : "—"}) indican una fuerte hiperactividad del sistema nervioso simpático. Aunque la duración de sueño haya sido correcta, tu cuerpo no se ha recuperado fisiológicamente del estrés acumulado o de entrenamientos previos intensos. Evita cualquier esfuerzo en zonas anaeróbicas y prioriza descanso activo (Zona 1) o reposo total.`;
  }
  // 2. Green Light / Maximum Performance (High Score, High HRV, Low RHR)
  else if (score >= 80 && (hrv == null || hrv >= 55) && (rhr == null || rhr <= 50)) {
    recIcon = <Zap className="h-5 w-5 text-emerald-500 shrink-0" />;
    recBg = "bg-emerald-500/5 border-emerald-500/10";
    recTitle = "¡Luz Verde! Rendimiento Máximo";
    recommendation = "Sueño excelente en combinación con un estado cardiovascular óptimo. Tu sistema autónomo muestra un equilibrio perfecto. Hoy es el día ideal para afrontar entrenamientos clave de altísima carga: series en umbral/VO2max, intervalos de alta intensidad (HIIT) o entrenamientos de fuerza máxima.";
  }
  // 3. Severe Sleep Deprivation (Short duration)
  else if (totalHrs < 6) {
    recIcon = <AlertCircle className="h-5 w-5 text-rose-500 shrink-0" />;
    recBg = "bg-rose-500/5 border-rose-500/10";
    recTitle = "Privación de Sueño Severa";
    recommendation = `Has dormido solo ${toHoursAndMins(totalSecs)}. Tu resistencia al esfuerzo, concentración y capacidad de aclaramiento de lactato se verán mermadas muy rápidamente. Realizar un entrenamiento de alta intensidad hoy aceleraría el sobreentrenamiento y elevaría el riesgo de lesión. Limita la sesión a un rodaje regenerativo muy corto y prioriza irte a la cama temprano esta noche.`;
  }
  // 4. Critical Deep Sleep deficit (Muscle recovery)
  else if (deepHrs < 1.0 || deepPct < 15) {
    recIcon = <AlertCircle className="h-5 w-5 text-amber-500 shrink-0" />;
    recBg = "bg-amber-500/5 border-amber-500/10";
    recTitle = "Déficit de Sueño Profundo (Recuperación Física)";
    recommendation = `Tu sueño profundo (${toHoursAndMins(deepSecs)} · ${deepPct}%) se sitúa por debajo del rango óptimo (15-25%). Esta fase es vital para la reparación de microrroturas de las fibras musculares y la secreción de la hormona del crecimiento. Tu musculatura no se encuentra totalmente regenerada. Se aconseja rodaje plano aeróbico de resistencia en Zona 2 y evitar sesiones de fuerza en el gimnasio.`;
  }
  // 5. Critical REM Sleep deficit (Mental & coordination recovery)
  else if (remHrs < 1.2 || remPct < 18) {
    recIcon = <AlertCircle className="h-5 w-5 text-amber-500 shrink-0" />;
    recBg = "bg-amber-500/5 border-amber-500/10";
    recTitle = "Déficit de Sueño REM (Recuperación Cognitiva)";
    recommendation = `Has acumulado muy poco sueño REM (${toHoursAndMins(remSecs)} · ${remPct}%), lo que compromete la agudeza mental, los tiempos de reacción y la toma de decisiones rápidas en la bicicleta. Si tienes planeada una salida grupal en carretera o bajadas técnicas en MTB, ten extrema precaución o realiza un trabajo estructurado de intervalos en rodillo para evitar riesgos.`;
  }
  // 6. Fragmented Sleep (High awakenings)
  else if (awakeCount >= 4) {
    recIcon = <AlertCircle className="h-5 w-5 text-indigo-500 shrink-0" />;
    recBg = "bg-indigo-500/5 border-indigo-500/10";
    recTitle = "Sueño Fragmentado / Micro-despertares";
    recommendation = `Registraste ${awakeCount} interrupciones. La fragmentación interrumpe la continuidad natural de los ciclos de sueño (cada 90 minutos), haciendo que el descanso sea menos reparador. Es altamente probable que sientas una percepción subjetiva del esfuerzo (RPE) mucho mayor que de costumbre. Adapta la intensidad según tus sensaciones y no exijas potencia si te notas vacío.`;
  }
  // 7. Low oxygen saturation (Oxygenation issue)
  else if (spo2 != null && spo2 < 94.5) {
    recIcon = <ShieldAlert className="h-5 w-5 text-orange-500 shrink-0" />;
    recBg = "bg-orange-500/5 border-orange-500/10";
    recTitle = "Saturación de Oxígeno por Debajo del Límite";
    recommendation = `Tu SpO2 medio nocturno ha sido de ${spo2.toFixed(1)}%. Una saturación por debajo de 95% puede denotar falta de ventilación en la habitación, apnea leve o acumulación de fatiga respiratoria. Enfoca el entrenamiento en intensidades sub-umbral, evitando picos prolongados de asfixia en subidas empinadas.`;
  }
  // 8. Balanced / Stable recovery
  else {
    recIcon = <Zap className="h-5 w-5 text-indigo-500 shrink-0" />;
    recBg = "bg-indigo-500/5 border-indigo-500/10";
    recTitle = "Balance de Recuperación Estable";
    recommendation = "Tus métricas de sueño, fases y biomarcadores cardiovasculares están en equilibrio. Puedes proceder con las cargas planificadas en tu calendario de entrenamiento sin contraindicaciones.";
  }

  // Formatting values safely
  const formattedRhr = rhr ? `${rhr} bpm` : "—";
  const formattedHrv = hrv ? `${Math.round(hrv)} ms` : "—";
  const formattedSpo2 = spo2 ? `${spo2.toFixed(1)}%` : "—";
  const formattedAvgHr = night.avg_heart_rate ? `${night.avg_heart_rate} bpm` : "—";
  const formattedResp = night.avg_respiration ? `${night.avg_respiration.toFixed(1)} rpm` : "—";

  // Preprocess sleep epochs for Garmin-style bar hypnogram
  const hasMinuteData = !!(night.sleep_levels && night.sleep_levels.length > 0);

  // Phase visual config (bar height + colors — dark theme like Garmin)
  const PHASE_BAR: Record<number, { height: number; fill: string; label: string }> = {
    0: { height: 4.0,  fill: "#1a3a6e", label: "Profundo"  },
    1: { height: 2.4,  fill: "#2e74c0", label: "Ligero"    },
    2: { height: 1.0,  fill: "#c8dcf7", label: "REM"       },
    3: { height: 0.35, fill: "#e8f0fe", label: "Despierto" },
  };
  interface ProcessedEpoch {
    time: string;
    phase: number;
    phaseLabel: string;
    barHeight: number;
    fill: string;
    bpm: number | null;
  }
  interface PhaseBlock {
    startTime: string;
    endTime: string;
    phase: number;
    durationMins: number;
  }

  const processedData: ProcessedEpoch[] = [];
  const phaseBlocks: PhaseBlock[] = [];

  if (hasMinuteData) {
    const epochs = night.sleep_levels!;
    const n = epochs.length;
    for (let k = 0; k < n; k++) {
      const ep = epochs[k];
      const hr = night.heart_rate_series?.[k];
      const cfg = PHASE_BAR[ep.phase] ?? PHASE_BAR[3];
      processedData.push({
        time: ep.time,
        phase: ep.phase,
        phaseLabel: cfg.label,
        barHeight: cfg.height,
        fill: cfg.fill,
        bpm: hr ? hr.bpm : null,
      });
    }
    // Build phase blocks for duration labels overlay
    let i = 0;
    while (i < n) {
      let j = i;
      const phase = epochs[i].phase;
      while (j < n && epochs[j].phase === phase) j++;
      phaseBlocks.push({
        startTime: epochs[i].time,
        endTime: epochs[j - 1].time,
        phase,
        durationMins: (j - i) * 5,
      });
      i = j;
    }
  }

  // Custom X axis tick: only show labels at :00 (whole hours) in white
  const HourTick = ({ x, y, payload }: any) => {
    if (!payload?.value) return <g />;
    const parts = payload.value.split(":");
    if (parts.length < 2 || parseInt(parts[1], 10) !== 0) return <g />;
    return (
      <g transform={`translate(${x},${y})`}>
        <text x={0} y={0} dy={13} textAnchor="middle" fontSize={10} fill="#94a3b8" fontWeight={500}>
          {payload.value}
        </text>
      </g>
    );
  };

  // Custom tooltip
  const CustomChartTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload as ProcessedEpoch;
      const block = phaseBlocks.find(
        (b) => b.startTime <= data.time && data.time <= b.endTime && b.phase === data.phase
      );
      return (
        <div className="rounded-lg border border-slate-700 bg-slate-900 p-2.5 shadow-xl text-xs space-y-1 min-w-[160px]">
          <p className="font-semibold text-slate-200">🕐 {data.time}</p>
          <p className="flex items-center gap-1.5 font-bold">
            <span className="w-2.5 h-2.5 rounded-sm inline-block border border-slate-600" style={{ backgroundColor: data.fill }} />
            <span style={{ color: data.fill === "#e8f0fe" || data.fill === "#c8dcf7" ? "#93c5fd" : data.fill }}>
              {data.phaseLabel}
            </span>
          </p>
          {block && (
            <p className="text-slate-400 border-t border-slate-700 pt-1">
              Bloque: <span className="font-semibold text-slate-200">{block.startTime} – {block.endTime}</span>
              <br />
              Duración: <span className="font-bold text-slate-100">{block.durationMins} min</span>
            </p>
          )}
          {data.bpm != null && (
            <p className="flex items-center gap-1 border-t border-slate-700 pt-1 text-rose-400 font-bold tabular-nums">
              <Heart className="h-3 w-3 shrink-0" /> {data.bpm} bpm
            </p>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-5">
      <SectionHero
        badge="Sleep Intelligence"
        title={`Noche del ${fmtFullDate(date ?? "")}`}
        description={
          athlete
            ? `Detalle nocturno avanzado de ${athlete.first_name} ${athlete.last_name} con fases, biomarcadores y lectura de recuperación lista para ajustar la carga del día.`
            : isCoachView
              ? "Detalle nocturno avanzado del atleta asignado con fases, biomarcadores y lectura de recuperación."
              : "Detalle nocturno avanzado con fases, biomarcadores y lectura de recuperación lista para ajustar la carga del día."
        }
        chips={[
          `Origen: ${night.source}`,
          `Score: ${scoreLabel}`,
          `Duracion: ${toHoursAndMins(totalSecs)}`,
          `Despertares: ${awakeCount}`,
        ]}
        actions={
          <>
            <button
              onClick={() => navigate(-1)}
              className="rounded-full border border-border bg-background/80 px-4 py-2 text-xs font-semibold text-muted-foreground transition hover:border-foreground/20 hover:text-foreground"
            >
              Volver
            </button>
            <button
              onClick={() => navigateToDate(prevDateStr)}
              className="rounded-full border border-border bg-background/80 px-4 py-2 text-xs font-semibold transition hover:border-foreground/20 hover:bg-background"
            >
              ← {new Date(prevDateStr + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" })}
            </button>
            {!isNextFuture && (
              <button
                onClick={() => navigateToDate(nextDateStr)}
                className="rounded-full border border-border bg-background/80 px-4 py-2 text-xs font-semibold transition hover:border-foreground/20 hover:bg-background"
              >
                {new Date(nextDateStr + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" })} →
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left Column: Radial score and general analysis */}
        <div className="space-y-4">
          <Card className="h-full rounded-[1.5rem] border-border/70 bg-background/80 p-6 text-center shadow-sm backdrop-blur">
            <CardHeader className="p-0 pb-3">
              <CardTitle className="text-base font-semibold">Calidad del Sueño</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center justify-center flex-1 space-y-4">
              {/* Circular Gauge */}
              <div className="relative flex items-center justify-center h-32 w-32">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle
                    className="text-muted/20 stroke-current"
                    strokeWidth="8"
                    fill="transparent"
                    r="40"
                    cx="50"
                    cy="50"
                  />
                  <circle
                    className={`${scoreColor} stroke-current transition-all duration-1000 ease-out`}
                    strokeWidth="8"
                    strokeDasharray={251.2}
                    strokeDashoffset={251.2 - (251.2 * score) / 100}
                    strokeLinecap="round"
                    fill="transparent"
                    r="40"
                    cx="50"
                    cy="50"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center">
                  <span className="text-3xl font-extrabold tabular-nums">{score}</span>
                  <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">Puntos</span>
                </div>
              </div>

              <div className="space-y-1">
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold border ${scoreBg}`}>
                  {scoreLabel}
                </span>
                <p className="text-xs text-muted-foreground leading-relaxed max-w-[220px] mx-auto mt-2">
                  {scoreDesc}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Columns: Stats and Biomarkers */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-purple-500" />
                Variables Fisiológicas y Biomarcadores
              </CardTitle>
              <CardDescription className="text-xs">
                Métricas cardiovasculares, respiratorias y de saturación recogidas durante la noche.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-border/70 bg-background/70 p-3 space-y-0.5 shadow-sm">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Heart className="h-3 w-3 text-purple-500" /> HRV Nocturno
                  </p>
                  <p className="text-lg font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                    {formattedHrv}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Último valor registrado</p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-background/70 p-3 space-y-0.5 shadow-sm">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Heart className="h-3 w-3 text-rose-500" /> FC Reposo
                  </p>
                  <p className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                    {formattedRhr}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Frecuencia al despertar</p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-background/70 p-3 space-y-0.5 shadow-sm">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Heart className="h-3 w-3 text-orange-500" /> FC Media Sueño
                  </p>
                  <p className="text-lg font-bold text-orange-600 dark:text-orange-400 tabular-nums">
                    {formattedAvgHr}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Promedio durante la noche</p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-background/70 p-3 space-y-0.5 shadow-sm">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Zap className="h-3 w-3 text-teal-500" /> SpO2 Medio
                  </p>
                  <p className="text-lg font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                    {formattedSpo2}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Saturación de oxígeno</p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-background/70 p-3 space-y-0.5 shadow-sm">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Activity className="h-3 w-3 text-cyan-500" /> Frec. Respiratoria
                  </p>
                  <p className="text-lg font-bold text-cyan-600 dark:text-cyan-400 tabular-nums">
                    {formattedResp}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Respiraciones por minuto</p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-background/70 p-3 space-y-0.5 shadow-sm">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 text-slate-500" /> Despertares
                  </p>
                  <p className="text-lg font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                    {awakeCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Interrupciones del sueño</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Stacked phases percentage bar */}
      <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-indigo-500" />
            Distribución Total y Consistencia
          </CardTitle>
          <CardDescription className="text-xs">
            Tiempo de sueño total registrado: <span className="font-semibold text-foreground">{toHoursAndMins(totalSecs)}</span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Custom Stacked Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex h-6 w-full overflow-hidden rounded-full shadow-inner ring-1 ring-black/5">
              {deepSecs > 0 && (
                <div
                  style={{ width: `${deepPct}%` }}
                  className="bg-blue-700 h-full transition-all hover:opacity-90"
                  title={`Profundo: ${deepPct}%`}
                />
              )}
              {remSecs > 0 && (
                <div
                  style={{ width: `${remPct}%` }}
                  className="bg-violet-600 h-full transition-all hover:opacity-90"
                  title={`REM: ${remPct}%`}
                />
              )}
              {lightSecs > 0 && (
                <div
                  style={{ width: `${lightPct}%` }}
                  className="bg-blue-300 h-full transition-all hover:opacity-90"
                  title={`Ligero: ${lightPct}%`}
                />
              )}
              {awakeSecs > 0 && (
                <div
                  style={{ width: `${awakePct}%` }}
                  className="bg-slate-300 dark:bg-slate-700 h-full transition-all hover:opacity-90"
                  title={`Despierto: ${awakePct}%`}
                />
              )}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-3 h-3 rounded bg-blue-700 inline-block" />
                Sueño Profundo ({deepPct}%)
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-3 h-3 rounded bg-violet-600 inline-block" />
                Sueño REM ({remPct}%)
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-3 h-3 rounded bg-blue-300 inline-block" />
                Sueño Ligero ({lightPct}%)
              </span>
              {awakeSecs > 0 && (
                <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                  <span className="w-3 h-3 rounded bg-slate-300 dark:bg-slate-700 inline-block" />
                  Despierto ({awakePct}%)
                </span>
              )}
            </div>
          </div>

          {/* Breakdown cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="flex flex-col justify-between rounded-2xl border border-border/70 bg-background/70 p-3 shadow-sm">
              <div>
                <p className="text-xs font-semibold text-blue-700 flex items-center gap-1">
                  ⬇️ Sueño Profundo
                </p>
                <p className="text-sm font-semibold tabular-nums mt-1">{toHoursAndMins(deepSecs)}</p>
              </div>
              <div className="text-[10px] text-muted-foreground mt-2 border-t pt-1 flex justify-between">
                <span>Rango óptimo:</span>
                <span className="font-medium text-foreground">15% - 25%</span>
              </div>
            </div>

              <div className="flex flex-col justify-between rounded-2xl border border-border/70 bg-background/70 p-3 shadow-sm">
              <div>
                <p className="text-xs font-semibold text-violet-600 flex items-center gap-1">
                  🧠 Sueño MOR / REM
                </p>
                <p className="text-sm font-semibold tabular-nums mt-1">{toHoursAndMins(remSecs)}</p>
              </div>
              <div className="text-[10px] text-muted-foreground mt-2 border-t pt-1 flex justify-between">
                <span>Rango óptimo:</span>
                <span className="font-medium text-foreground">20% - 25%</span>
              </div>
            </div>

              <div className="flex flex-col justify-between rounded-2xl border border-border/70 bg-background/70 p-3 shadow-sm">
              <div>
                <p className="text-xs font-semibold text-blue-400 flex items-center gap-1">
                  ⛅ Sueño Ligero
                </p>
                <p className="text-sm font-semibold tabular-nums mt-1">{toHoursAndMins(lightSecs)}</p>
              </div>
              <div className="text-[10px] text-muted-foreground mt-2 border-t pt-1 flex justify-between">
                <span>Rango óptimo:</span>
                <span className="font-medium text-foreground">50% - 60%</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Garmin-style Hypnogram + Heart Rate */}
      <Card className="overflow-hidden rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
        <CardHeader className="pb-1">
          <CardTitle className="text-base font-semibold flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-indigo-500" />
            Hipnograma y Frecuencia Cardíaca
          </CardTitle>
          <CardDescription className="text-xs">
            Cada barra = 5 minutos de sueño. Altura y color indican la fase. Pulso en rojo superpuesto.
          </CardDescription>
        </CardHeader>
        <CardContent className="pb-0 px-0">
          {hasMinuteData ? (
            <div>
              {/* Dark chart area */}
              <div className="h-[220px] w-full rounded-b-lg overflow-hidden" style={{ background: "#080e1a" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={processedData}
                    barCategoryGap={0}
                    barGap={0}
                    margin={{ top: 12, right: 10, left: 0, bottom: 22 }}
                  >
                    {/* Phase bars */}
                    <Bar
                      yAxisId="phase"
                      dataKey="barHeight"
                      isAnimationActive={false}
                      maxBarSize={20}
                    >
                      {processedData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>

                    {/* Heart rate line */}
                    <Line
                      yAxisId="bpm"
                      type="monotone"
                      dataKey="bpm"
                      stroke="#f87171"
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />

                    {/* Hidden phase Y axis */}
                    <YAxis yAxisId="phase" hide domain={[0, 4.2]} />

                    {/* HR Y axis — right side, subtle */}
                    <YAxis
                      yAxisId="bpm"
                      orientation="right"
                      domain={["dataMin - 8", "dataMax + 8"]}
                      tick={{ fontSize: 9, fill: "#f87171" }}
                      width={28}
                      tickCount={4}
                    />

                    {/* X axis — only whole hours, white text */}
                    <XAxis
                      dataKey="time"
                      tick={<HourTick />}
                      interval={0}
                      minTickGap={0}
                      axisLine={{ stroke: "#1e293b" }}
                      tickLine={false}
                    />

                    <Tooltip
                      content={<CustomChartTooltip />}
                      cursor={{ fill: "rgba(255,255,255,0.05)" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Legend — below dark area, in card bg */}
              <div className="px-4 py-3 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-sm inline-block shrink-0" style={{ background: "#1a3a6e" }} />
                  <span className="text-muted-foreground">Profundo</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-sm inline-block shrink-0" style={{ background: "#2e74c0" }} />
                  <span className="text-muted-foreground">Ligero</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-sm inline-block shrink-0 border border-slate-300" style={{ background: "#c8dcf7" }} />
                  <span className="text-muted-foreground">REM</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-1 rounded-sm inline-block shrink-0 border border-slate-300" style={{ background: "#e8f0fe" }} />
                  <span className="text-muted-foreground">Despierto</span>
                </span>
                <span className="flex items-center gap-1.5 ml-auto">
                  <span className="w-5 h-0.5 inline-block shrink-0" style={{ background: "#f87171" }} />
                  <span className="text-rose-400">FC</span>
                </span>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Sincronización detallada no disponible.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Smart Recovery / Coaching Insight */}
      <div className={`rounded-[1.5rem] border p-4 shadow-sm ${recBg}`}>
        <div className="flex gap-2 items-start">
          {recIcon}
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-foreground flex items-center gap-1">
              {recTitle}
              <Sparkles className="h-3.5 w-3.5 text-amber-500 animate-pulse shrink-0" />
            </h4>
            <p className="text-xs text-muted-foreground leading-relaxed mt-1">
              {recommendation}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
