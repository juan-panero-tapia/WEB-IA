import { useState, useMemo } from "react";
import { FileDown, Loader2, ChevronDown, Search, X, Check, CalendarDays, Sparkles, FileText, Bot, Trash2, BarChart3 } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { useAthletes } from "@/modules/athletes/hooks/useAthletes";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import type { ActivityRecord } from "@/modules/integrations/types";
import { useAiReports, useDeleteAiReport, useDownloadAiReport } from "@/modules/ai_chat/hooks/useAiChat";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import PowerCurveWidget from "@/modules/dashboard/widgets/PowerCurveWidget";
import {
  useFitnessReport,
  useFitnessVisualReport,
  useAthleteFitnessReport,
  useAthleteFitnessVisualReport,
  useSleepReport,
  useAthleteSleepReport,
  useWellnessReport,
  useAthleteWellnessReport,
  useActivityDetailReport,
  useAthleteActivityDetailReport,
  useWorkoutAnalysisReport,
  useAthleteWorkoutAnalysisReport,
  useCuratedReports,
  useDownloadCuratedReport,
  useComparisonReport,
  useAthleteComparisonReport,
  type CuratedReportAsset,
} from "@/modules/reports/hooks/useReports";

// ── Period selector options ────────────────────────────────────────────────────

const PERIOD_OPTIONS = [
  { label: "7 días", value: 7 },
  { label: "30 días", value: 30 },
  { label: "90 días", value: 90 },
  { label: "180 días", value: 180 },
  { label: "360 días", value: 360 },
  { label: "Todo", value: 730 },
];

const SLEEP_PERIOD_OPTIONS = [
  { label: "7 días", value: 7 },
  { label: "30 días", value: 30 },
  { label: "90 días", value: 90 },
  { label: "180 días", value: 180 },
  { label: "360 días", value: 360 },
  { label: "Todo", value: 365 },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDur(secs: number | null): string {
  if (!secs) return "";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtDate(dateStr: string): string {
  return new Date(dateStr + "T12:00:00").toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
  });
}

function toStartDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function fmtDateTime(dateStr?: string | null): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}


// ── Individual report card ─────────────────────────────────────────────────────

interface ReportCardProps {
  title: string;
  description: string;
  periodOptions?: { label: string; value: number }[];
  defaultDays?: number;
  useHook: (days: number) => { download: () => Promise<void>; isLoading: boolean; error: string | null };
  secondaryHook?: (days: number) => { download: () => Promise<void>; isLoading: boolean; error: string | null };
  secondaryLabel?: string;
}

function ReportCard({
  title,
  description,
  periodOptions,
  defaultDays = 90,
  useHook,
  secondaryHook,
  secondaryLabel,
}: ReportCardProps) {
  const [days, setDays] = useState(defaultDays);
  const { download, isLoading, error } = useHook(days);
  const secondary = secondaryHook ? secondaryHook(days) : null;

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>

      {periodOptions && periodOptions.length > 0 && (
        <CardContent className="pb-2">
          <label className="block text-xs text-muted-foreground mb-1">Período</label>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="w-full rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {periodOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </CardContent>
      )}

      <CardFooter className="flex flex-col items-start gap-1 pt-2 mt-auto">
        <Button
          size="sm"
          onClick={download}
          disabled={isLoading}
          className="w-full"
        >
          {isLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="mr-2 h-4 w-4" />
          )}
          {isLoading ? "Generando…" : "Descargar PDF"}
        </Button>
        {secondary && (
          <Button
            size="sm"
            variant="outline"
            onClick={secondary.download}
            disabled={secondary.isLoading}
            className="w-full"
          >
            {secondary.isLoading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="mr-2 h-4 w-4" />
            )}
            {secondary.isLoading ? "Generando…" : (secondaryLabel ?? "Descargar PDF 2")}
          </Button>
        )}
        {error && (
          <p className="text-xs text-destructive">{error}</p>
        )}
        {secondary?.error && (
          <p className="text-xs text-destructive">{secondary.error}</p>
        )}
      </CardFooter>
    </Card>
  );
}

// ── Activity report card ───────────────────────────────────────────────────────

interface ActivityReportCardProps {
  userId: number | null;
  isAdmin: boolean;
}

function ActivityReportCard({ userId, isAdmin }: ActivityReportCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ActivityRecord | null>(null);

  // When a specific date is chosen, query only that day; otherwise load last 30 days
  const queryOpts = useMemo(() => {
    if (dateFilter) return { startDate: dateFilter, endDate: dateFilter };
    return { startDate: toStartDate(30) };
  }, [dateFilter]);

  const { data, isLoading: loadingActivities } = useTrainingActivities(userId, 1, 200, queryOpts);
  const activities = data?.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activities;
    return activities.filter((a) => (a.name ?? "").toLowerCase().includes(q));
  }, [activities, search]);

  const activityName = selected?.name ?? undefined;

  const ownReport = useActivityDetailReport(selected?.id ?? 0, activityName);
  const adminReport = useAthleteActivityDetailReport(userId ?? 0, selected?.id ?? 0, activityName);
  const { download, isLoading: pdfLoading, error } = isAdmin && userId ? adminReport : ownReport;

  const ownAnalysis = useWorkoutAnalysisReport(selected?.date ?? "");
  const adminAnalysis = useAthleteWorkoutAnalysisReport(userId ?? 0, selected?.date ?? "");
  const { download: downloadAnalysis, isLoading: analysisLoading, error: analysisError } =
    isAdmin && userId ? adminAnalysis : ownAnalysis;

  function handleSelect(a: ActivityRecord) {
    setSelected(a);
    setExpanded(false);
    setSearch("");
  }

  function handleClearDate() {
    setDateFilter("");
    setSelected(null);
  }

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Informe de actividad</CardTitle>
        <CardDescription>
          Análisis detallado de una actividad: potencia, FC, zonas y métricas clave.
        </CardDescription>
      </CardHeader>

      <CardContent className="pb-2 flex-1">
        {!expanded ? (
          <button
            onClick={() => setExpanded(true)}
            className="w-full flex items-center justify-between rounded-md border bg-background px-3 py-2 text-sm transition-colors hover:bg-accent"
          >
            {selected ? (
              <span className="flex items-center gap-2 min-w-0">
                <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate font-medium">
                  {selected.name ?? `Actividad #${selected.id}`}
                </span>
                <span className="text-xs text-muted-foreground shrink-0">
                  {fmtDate(selected.date)}
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">Seleccionar actividad…</span>
            )}
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 ml-2" />
          </button>
        ) : (
          <div className="space-y-2">
            {/* Filters row */}
            <div className="flex items-center gap-2">
              {/* Date picker */}
              <div className="relative flex-1">
                <CalendarDays className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => { setDateFilter(e.target.value); setSelected(null); }}
                  className="w-full rounded-md border bg-background pl-8 pr-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              {dateFilter && (
                <button
                  onClick={handleClearDate}
                  className="rounded p-1 text-muted-foreground hover:bg-accent"
                  aria-label="Limpiar fecha"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => setExpanded(false)}
                className="rounded p-1 text-muted-foreground hover:bg-accent"
                aria-label="Cerrar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Search by name */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre…"
                className="w-full rounded-md border bg-background pl-8 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                autoFocus
              />
            </div>

            {/* Activity list */}
            <div className="rounded-md border overflow-y-auto max-h-52">
              {loadingActivities ? (
                <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Cargando…
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  Sin actividades{dateFilter ? " en esa fecha" : " en los últimos 30 días"}
                </div>
              ) : (
                filtered.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => handleSelect(a)}
                    className={`w-full flex items-start justify-between px-3 py-2 text-left text-sm border-b last:border-0 transition-colors ${
                      selected?.id === a.id ? "bg-primary/10" : "hover:bg-accent"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className={`font-medium truncate ${selected?.id === a.id ? "text-primary" : ""}`}>
                        {a.name ?? "Sin nombre"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          a.activity_type,
                          fmtDur(a.moving_time_seconds),
                          a.avg_power_watts ? `${a.avg_power_watts}W` : null,
                        ].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground shrink-0 ml-3 mt-0.5">
                      {fmtDate(a.date)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex flex-col items-start gap-1 pt-2 mt-auto">
        <Button
          size="sm"
          onClick={download}
          disabled={pdfLoading || !selected || expanded}
          className="w-full"
        >
          {pdfLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="mr-2 h-4 w-4" />
          )}
          {pdfLoading ? "Generando…" : "Informe básico"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={downloadAnalysis}
          disabled={analysisLoading || !selected || expanded}
          className="w-full"
        >
          {analysisLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="mr-2 h-4 w-4" />
          )}
          {analysisLoading ? "Generando…" : "Análisis completo"}
        </Button>
        {error && <p className="text-xs text-destructive">{error}</p>}
        {analysisError && <p className="text-xs text-destructive">{analysisError}</p>}
      </CardFooter>
    </Card>
  );
}

interface CuratedReportDownloadsProps {
  asset: CuratedReportAsset | null;
  fallbackName: string;
  label: string;
  variant?: "default" | "outline";
  icon?: "pdf" | "premium" | "markdown";
}

function CuratedReportDownloadButton({
  asset,
  fallbackName,
  label,
  variant = "default",
  icon = "pdf",
}: CuratedReportDownloadsProps) {
  const { download, isLoading, error } = useDownloadCuratedReport(asset, fallbackName);
  const Icon = icon === "premium" ? Sparkles : icon === "markdown" ? FileText : FileDown;

  return (
    <>
      <Button
        size="sm"
        variant={variant}
        onClick={download}
        disabled={isLoading || !asset}
        className={
          icon === "premium"
            ? "w-full bg-amber-500 text-white hover:bg-amber-600 border-amber-500 shadow-sm shadow-amber-200/60 dark:shadow-none"
            : "w-full"
        }
      >
        {isLoading ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Icon className="mr-2 h-4 w-4" />
        )}
        {isLoading ? "Descargando…" : label}
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </>
  );
}

// ── Comparison report card ─────────────────────────────────────────────────────

const KJ_THRESHOLD_OPTIONS = [
  { label: "1 000 kJ",  value: 1000 },
  { label: "1 500 kJ",  value: 1500 },
  { label: "1 700 kJ",  value: 1700 },
  { label: "2 000 kJ",  value: 2000 },
  { label: "2 500 kJ",  value: 2500 },
];

interface ComparisonReportCardProps {
  userId: number | null;
  isAdmin: boolean;
}

function ComparisonReportCard({ userId, isAdmin }: ComparisonReportCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ActivityRecord | null>(null);
  const [kjMin, setKjMin] = useState(1700);

  const queryOpts = useMemo(() => {
    if (dateFilter) return { startDate: dateFilter, endDate: dateFilter };
    return { startDate: toStartDate(30) };
  }, [dateFilter]);

  const { data, isLoading: loadingActivities } = useTrainingActivities(userId, 1, 200, queryOpts);
  const activities = data?.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activities;
    return activities.filter((a) => (a.name ?? "").toLowerCase().includes(q));
  }, [activities, search]);

  const ownReport    = useComparisonReport(selected?.date ?? "", kjMin);
  const adminReport  = useAthleteComparisonReport(userId ?? 0, selected?.date ?? "", kjMin);
  const { download, isLoading: pdfLoading, error } =
    isAdmin && userId ? adminReport : ownReport;

  function handleSelect(a: ActivityRecord) {
    setSelected(a);
    setExpanded(false);
    setSearch("");
  }

  function handleClearDate() {
    setDateFilter("");
    setSelected(null);
  }

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-primary" />
          Comparación alto volumen
        </CardTitle>
        <CardDescription>
          Radar, barras y tabla comparativa de sesiones {">"}= umbral kJ. Incluye NP, IF, FC, EF,
          cadencia, temperatura y tendencia temporal.
        </CardDescription>
      </CardHeader>

      <CardContent className="pb-2 flex-1 space-y-3">
        {/* Umbral kJ */}
        <div>
          <label className="block text-xs text-muted-foreground mb-1">Umbral mínimo</label>
          <select
            value={kjMin}
            onChange={(e) => setKjMin(Number(e.target.value))}
            className="w-full rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {KJ_THRESHOLD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* Selector actividad */}
        {!expanded ? (
          <button
            onClick={() => setExpanded(true)}
            className="w-full flex items-center justify-between rounded-md border bg-background px-3 py-2 text-sm transition-colors hover:bg-accent"
          >
            {selected ? (
              <span className="flex items-center gap-2 min-w-0">
                <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate font-medium">
                  {selected.name ?? `Actividad #${selected.id}`}
                </span>
                <span className="text-xs text-muted-foreground shrink-0">
                  {fmtDate(selected.date)}
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">Seleccionar actividad de referencia…</span>
            )}
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 ml-2" />
          </button>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <CalendarDays className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => { setDateFilter(e.target.value); setSelected(null); }}
                  className="w-full rounded-md border bg-background pl-8 pr-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              {dateFilter && (
                <button onClick={handleClearDate} className="rounded p-1 text-muted-foreground hover:bg-accent" aria-label="Limpiar fecha">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button onClick={() => setExpanded(false)} className="rounded p-1 text-muted-foreground hover:bg-accent" aria-label="Cerrar">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre…"
                className="w-full rounded-md border bg-background pl-8 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div className="max-h-44 overflow-y-auto rounded-md border divide-y text-sm">
              {loadingActivities && (
                <div className="flex items-center gap-2 px-3 py-2 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando…
                </div>
              )}
              {!loadingActivities && filtered.length === 0 && (
                <div className="px-3 py-2 text-muted-foreground">Sin resultados.</div>
              )}
              {filtered.map((a) => (
                <button
                  key={a.id}
                  onClick={() => handleSelect(a)}
                  className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-accent transition-colors"
                >
                  <span className="font-medium truncate">{a.name ?? `#${a.id}`}</span>
                  <span className="text-xs text-muted-foreground shrink-0 ml-2">
                    {fmtDate(a.date)}
                    {a.moving_time_seconds ? ` · ${fmtDur(a.moving_time_seconds)}` : ""}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex flex-col items-start gap-1 pt-2 mt-auto">
        <Button
          size="sm"
          onClick={download}
          disabled={pdfLoading || !selected}
          className="w-full"
        >
          {pdfLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <BarChart3 className="mr-2 h-4 w-4" />
          )}
          {pdfLoading ? "Generando…" : "Generar PDF comparativo"}
        </Button>
        {!selected && (
          <p className="text-xs text-muted-foreground">Selecciona la actividad de referencia primero.</p>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </CardFooter>
    </Card>
  );
}

function CuratedReportsSection({ userId }: { userId: number | null }) {  const { data, isLoading, error } = useCuratedReports(userId);
  const premiumReports = data?.filter((report) => report.files.premium) ?? [];
  const regularReports = data?.filter((report) => !report.files.premium) ?? [];

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Informes estratégicos</h2>
        </div>
        <Card>
          <CardContent className="py-8 flex items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando informes estratégicos…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Informes estratégicos</h2>
        </div>
        <Card>
          <CardContent className="py-6 text-sm text-destructive">No se pudieron cargar los informes estratégicos.</CardContent>
        </Card>
      </div>
    );
  }

  // Don't render the section at all when there are no curated reports
  if (!data || data.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Informes estratégicos</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Informes curatoriales ya generados con versión PDF estándar y premium.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/60 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Premium recomendado
        </div>
      </div>

        <div className="space-y-4">
          {premiumReports.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  Selección premium
                </h3>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {premiumReports.map((report) => (
                  <Card key={report.slug} className="flex flex-col border-amber-300/70 shadow-md shadow-amber-100/40 dark:border-amber-500/40 dark:shadow-none">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                          <Sparkles className="h-3.5 w-3.5" />
                          Premium
                        </div>
                        <span className="text-[11px] text-muted-foreground">Recomendado</span>
                      </div>
                      <CardTitle className="text-base flex items-center gap-2">
                        {report.title}
                        <Sparkles className="h-4 w-4 text-amber-500" />
                      </CardTitle>
                      <CardDescription>{report.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 flex-1">
                      {report.summary.length > 0 && (
                        <div className="rounded-md border border-amber-200/70 bg-amber-50/70 p-3 dark:border-amber-500/20 dark:bg-amber-500/5">
                          <p className="text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300 mb-2">
                            Resumen ejecutivo
                          </p>
                          <ul className="space-y-1 text-sm text-foreground list-disc pl-4">
                            {report.summary.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
                        {report.files.premium?.updated_at && <p>Premium: {fmtDateTime(report.files.premium.updated_at)}</p>}
                        {report.files.pdf?.updated_at && <p>PDF: {fmtDateTime(report.files.pdf.updated_at)}</p>}
                        {report.files.markdown?.updated_at && <p>Markdown: {fmtDateTime(report.files.markdown.updated_at)}</p>}
                      </div>
                    </CardContent>
                    <CardFooter className="flex flex-col items-start gap-2 pt-2 mt-auto">
                      <div className="w-full rounded-md border border-amber-200/70 bg-amber-50/80 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/5 dark:text-amber-300">
                        Incluye estilo entrenador, resumen ejecutivo visible y versión visual premium.
                      </div>
                      <CuratedReportDownloadButton
                        asset={report.files.premium}
                        fallbackName={`${report.slug}_premium_${Date.now()}.pdf`}
                        label="Descargar premium"
                        icon="premium"
                      />
                      <CuratedReportDownloadButton
                        asset={report.files.pdf}
                        fallbackName={`${report.slug}_${Date.now()}.pdf`}
                        label="Descargar PDF base"
                        variant="outline"
                      />
                      <CuratedReportDownloadButton
                        asset={report.files.markdown}
                        fallbackName={`${report.slug}_${Date.now()}.md`}
                        label="Descargar markdown"
                        variant="outline"
                        icon="markdown"
                      />
                    </CardFooter>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {regularReports.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Otros informes disponibles
                </h3>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {regularReports.map((report) => (
                  <Card key={report.slug} className="flex flex-col">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base flex items-center gap-2">
                        {report.title}
                        {report.files.premium && <Sparkles className="h-4 w-4 text-amber-500" />}
                      </CardTitle>
                      <CardDescription>{report.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 flex-1">
                      {report.summary.length > 0 && (
                        <div className="rounded-md border bg-muted/40 p-3">
                          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">
                            Resumen ejecutivo
                          </p>
                          <ul className="space-y-1 text-sm text-foreground list-disc pl-4">
                            {report.summary.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="text-xs text-muted-foreground space-y-1">
                        {report.files.pdf?.updated_at && <p>PDF: {fmtDateTime(report.files.pdf.updated_at)}</p>}
                        {report.files.premium?.updated_at && <p>Premium: {fmtDateTime(report.files.premium.updated_at)}</p>}
                        {report.files.markdown?.updated_at && <p>Markdown: {fmtDateTime(report.files.markdown.updated_at)}</p>}
                      </div>
                    </CardContent>
                    <CardFooter className="flex flex-col items-start gap-2 pt-2 mt-auto">
                      <CuratedReportDownloadButton
                        asset={report.files.pdf}
                        fallbackName={`${report.slug}_${Date.now()}.pdf`}
                        label="Descargar PDF"
                      />
                      <CuratedReportDownloadButton
                        asset={report.files.premium}
                        fallbackName={`${report.slug}_premium_${Date.now()}.pdf`}
                        label="Descargar PDF premium"
                        variant="outline"
                        icon="premium"
                      />
                      <CuratedReportDownloadButton
                        asset={report.files.markdown}
                        fallbackName={`${report.slug}_${Date.now()}.md`}
                        label="Descargar markdown"
                        variant="outline"
                        icon="markdown"
                      />
                    </CardFooter>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
    </div>
  );
}

// ── AI-generated reports section ───────────────────────────────────────────────

function AiReportsSection({ userId }: { userId: number | null }) {
  const { data: reports, isLoading } = useAiReports(userId);
  const deleteReport = useDeleteAiReport();
  const { download, isLoading: downloading } = useDownloadAiReport();

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8 flex items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin mr-2" />
          Cargando informes IA…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Bot className="h-4 w-4 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Informes IA</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Informes generados por el Coach IA. Usa el chatbot para solicitar nuevos análisis.
      </p>

      {!reports || reports.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground text-center">
            No hay informes IA generados todavía. Abre el chatbot y solicita un análisis.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((report) => (
            <Card key={report.id} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-1.5">
                    <Bot className="h-3.5 w-3.5 text-primary shrink-0" />
                    {report.title}
                  </CardTitle>
                </div>
                {report.description && (
                  <CardDescription className="line-clamp-2">
                    {report.description}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent className="pb-2 flex-1">
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <p>
                    Generado:{" "}
                    {new Date(report.created_at).toLocaleString("es-ES", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  {report.expires_at && (
                    <p className="text-amber-600">
                      Expira:{" "}
                      {new Date(report.expires_at).toLocaleDateString("es-ES", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  )}
                </div>
              </CardContent>
              <CardFooter className="flex items-center gap-2 pt-2 mt-auto">
                <Button
                  size="sm"
                  onClick={() => download(report.id, report.filename)}
                  disabled={downloading}
                  className="flex-1"
                >
                  {downloading ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileDown className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {downloading ? "Descargando…" : "Descargar"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => deleteReport.mutate(report.id)}
                  disabled={deleteReport.isPending}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Athlete selector (admin only) ──────────────────────────────────────────────

interface AthleteSelectorProps {
  selectedId: number | null;
  onChange: (id: number | null) => void;
}

function AthleteSelector({ selectedId, onChange }: AthleteSelectorProps) {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useAthletes(search, 1, 50);
  const athletes = data?.data ?? [];

  return (
    <div className="flex flex-col gap-1.5 mb-6">
      <label className="text-sm font-medium">Atleta (vista admin)</label>
      <div className="flex items-center gap-2">
        <input
          placeholder="Buscar atleta…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-md border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring w-64"
        />
        <select
          value={selectedId ?? ""}
          onChange={(e) =>
            onChange(e.target.value ? Number(e.target.value) : null)
          }
          className="rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring w-64"
        >
          <option value="">— Mis propios informes —</option>
          {isLoading && <option disabled>Cargando…</option>}
          {athletes.map((a) => (
            <option key={a.user_id} value={a.user_id}>
              {a.first_name} {a.last_name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === "admin";
  const [selectedAthleteId, setSelectedAthleteId] = useState<number | null>(null);

  const targetId = isAdmin && selectedAthleteId ? selectedAthleteId : null;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Reports"
        title="Informes PDF"
        description="Genera y descarga informes detallados con una experiencia visual coherente en todos los apartados del panel."
        chips={["PDF", "AI Reports", "Curated", "Descargas"]}
      />

      {isAdmin && (
        <AthleteSelector
          selectedId={selectedAthleteId}
          onChange={setSelectedAthleteId}
        />
      )}

      <CuratedReportsSection userId={targetId} />

      <div className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Informes visuales</h2>
          <p className="text-sm text-muted-foreground">
            Curva de potencia con comparacion por periodos o frente a un entrenamiento concreto.
          </p>
        </div>
        <PowerCurveWidget userId={targetId} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Fitness / PMC */}
        <ReportCard
          title="Estado de forma (PMC)"
          description="CTL, ATL y TSB en el Performance Management Chart. Incluye HRV y FC en reposo."
          periodOptions={PERIOD_OPTIONS}
          defaultDays={90}
          useHook={
            targetId
              ? (days) => useAthleteFitnessReport(targetId, days)
              : (days) => useFitnessReport(days)
          }
          secondaryHook={
            targetId
              ? (days) => useAthleteFitnessVisualReport(targetId, days)
              : (days) => useFitnessVisualReport(days)
          }
          secondaryLabel="Estado de forma visual"
        />

        {/* Sleep */}
        <ReportCard
          title="Sueño y recuperación"
          description="Fases de sueño por noche (profundo / REM / ligero), Sleep Score y tendencia."
          periodOptions={SLEEP_PERIOD_OPTIONS}
          defaultDays={30}
          useHook={
            targetId
              ? (days) => useAthleteSleepReport(targetId, days)
              : (days) => useSleepReport(days)
          }
        />

        {/* Wellness */}
        <ReportCard
          title="Seguimiento y peso"
          description="Evolución del peso corporal y puntuaciones de la encuesta de seguimiento."
          periodOptions={SLEEP_PERIOD_OPTIONS}
          defaultDays={30}
          useHook={
            targetId
              ? (days) => useAthleteWellnessReport(targetId, days)
              : (days) => useWellnessReport(days)
          }
        />

        {/* Activity detail */}
        <ActivityReportCard userId={targetId} isAdmin={isAdmin} />

        {/* Comparison: alto volumen */}
        <ComparisonReportCard userId={targetId} isAdmin={isAdmin} />
      </div>

      {/* AI-generated reports */}
      <AiReportsSection userId={targetId} />
    </div>
  );
}
