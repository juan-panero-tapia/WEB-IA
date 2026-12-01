import { Fragment, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/shared/auth.store";
import { Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { ActivityRecord } from "@/modules/integrations/types";
import { IFBadge, getIF } from "./IFBadge";
import type { DateRange } from "./DateRangeFilter";
import { activityTypeColor, activityTypeDetail } from "@/modules/training/utils/activityTypeUtils";

const RANGE_OPTIONS: { label: string; value: DateRange }[] = [
  { label: "7d", value: "7d" },
  { label: "30d", value: "30d" },
  { label: "90d", value: "90d" },
  { label: "180d", value: "180d" },
  { label: "360d", value: "360d" },
  { label: "Todas", value: "all" },
];

function fmtDuration(secs: number | null): string {
  if (!secs) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
function fmtDist(m: number | null): string {
  if (!m) return "—";
  return `${(m / 1000).toFixed(1)} km`;
}
function fmtDate(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
function fmtPower(w: number | null): string {
  return w ? `${Math.round(w)} W` : "—";
}
function fmtHR(hr: number | null): string {
  return hr ? `${Math.round(hr)}` : "—";
}
function fmtEF(ef: number | null): string {
  return ef ? ef.toFixed(2) : "—";
}

function SourceBadge({ sources }: { sources: string[] }) {
  const hasIcu = sources.includes("intervals_icu");
  const hasGar = sources.includes("garmin");
  const hasGarFile = sources.includes("garmin_file");
  const label = hasIcu && (hasGar || hasGarFile)
    ? "ICU+GAR"
    : hasIcu
      ? "ICU"
      : hasGar && hasGarFile
        ? "GAR+FILE"
        : hasGar
          ? "GAR"
          : hasGarFile
            ? "GFILE"
            : sources[0] ?? "?";
  const color = hasIcu && (hasGar || hasGarFile)
    ? "bg-violet-100 text-violet-700"
    : hasIcu
      ? "bg-blue-100 text-blue-700"
      : hasGarFile
        ? "bg-amber-100 text-amber-800"
        : "bg-orange-100 text-orange-700";
  return <span className={`inline-block rounded px-1 py-0.5 text-[10px] font-semibold leading-none ${color}`}>{label}</span>;
}

function ActivityTypeBadge({ a }: { a: ActivityRecord }) {
  const info = activityTypeDetail(a);
  const colors = activityTypeColor(info.colorKey);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium leading-none ${colors.bg} ${colors.text}`}
      title={info.label}
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${colors.dot}`} />
      {info.label}
    </span>
  );
}

function DetailPanel({
  a,
  onClose,
  onDetail,
  onDelete,
  isDeleting,
  deleteError,
}: {
  a: ActivityRecord;
  onClose: () => void;
  onDetail: () => void;
  onDelete?: () => void;
  isDeleting?: boolean;
  deleteError?: string | null;
}) {
  const ifVal = getIF(a);
  const typeInfo = activityTypeDetail(a);
  const fields: { label: string; value: string }[] = [
    { label: "Fecha",             value: fmtDate(a.date) },
    { label: "Tipo",              value: typeInfo.family },
    ...(typeInfo.sport ? [{ label: "Deporte", value: typeInfo.sport }] : []),
    { label: "Duración",          value: fmtDuration(a.moving_time_seconds) },
    { label: "Distancia",         value: fmtDist(a.distance_meters) },
    { label: "Potencia media",    value: fmtPower(a.avg_power_watts) },
    { label: "Potencia normaliz.", value: fmtPower(a.normalized_power_watts) },
    { label: "FC media",          value: a.avg_heart_rate ? `${Math.round(a.avg_heart_rate)} ppm` : "—" },
    { label: "TSS",               value: a.training_load ? String(Math.round(a.training_load)) : "—" },
    { label: "EF",                value: a.efficiency_factor ? a.efficiency_factor.toFixed(2) : "—" },
    { label: "Kilojulios",        value: a.kilojoules ? `${Math.round(a.kilojoules)} kJ` : "—" },
  ];

  return (
    <div className="border-t bg-accent/20 px-4 py-3">
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-sm">{a.name ?? "Actividad"}</span>
          <SourceBadge sources={a.sources ?? [a.source]} />
          <IFBadge value={ifVal} />
        </div>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xs">✕ cerrar</button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-1.5">
        {fields.map((f) => (
          <div key={f.label}>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wide">{f.label}</div>
            <div className="text-sm font-medium">{f.value}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 pt-2 border-t flex items-center justify-between gap-3">
        <button onClick={onDetail} className="text-xs font-medium text-primary hover:underline">
          Ver detalle completo →
        </button>
        {onDelete && (
          <button
            onClick={onDelete}
            disabled={isDeleting}
            title="Eliminar esta actividad de la plataforma"
            className="flex items-center gap-1.5 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-600 transition-colors hover:border-red-400 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isDeleting ? "Borrando…" : "Borrar actividad"}
          </button>
        )}
      </div>
      {deleteError && <p className="mt-1 text-xs text-destructive">{deleteError}</p>}
    </div>
  );
}

interface Props {
  activities: ActivityRecord[];
  total: number;
  isLoading: boolean;
  page: number;
  perPage: number;
  onPageChange: (p: number) => void;
  athleteUserId?: number | null;
  range?: DateRange;
  onRangeChange?: (r: DateRange) => void;
  perPageOptions?: number[];
  onPerPageChange?: (n: number) => void;
  /** Numero total de paginas cuando no se deriva de total/perPage (p. ej. paginacion por mes). */
  totalPagesOverride?: number;
  /** Texto adicional junto a "Pagina X de Y" (p. ej. el mes mostrado). */
  pageInfo?: string;
  /** Oculta el selector "N por pagina" (paginacion por mes). */
  showPerPage?: boolean;
  /** Si se pasa, muestra el boton "Borrar actividad" en el detalle desplegable. */
  onDeleteActivity?: (activityId: number) => Promise<unknown> | void;
}

export default function ActivityList({
  activities,
  total,
  isLoading,
  page,
  perPage,
  onPageChange,
  athleteUserId,
  range,
  onRangeChange,
  perPageOptions,
  onPerPageChange,
  totalPagesOverride,
  pageInfo,
  showPerPage,
  onDeleteActivity,
}: Props) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [pageInput, setPageInput] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  const totalPages = Math.max(1, totalPagesOverride ?? Math.ceil(total / perPage));

  async function handleDelete(a: ActivityRecord) {
    if (!onDeleteActivity) return;
    const label = `${a.name ?? "Actividad"} · ${fmtDate(a.date)}`;
    const confirmed = window.confirm(
      `¿Borrar la actividad "${label}"?\n\n` +
        "Se eliminará de la plataforma y no volverá a importarse en las próximas sincronizaciones. " +
        "Esta acción no se puede deshacer."
    );
    if (!confirmed) return;
    setDeletingId(a.id);
    setDeleteError(null);
    try {
      await onDeleteActivity(a.id);
      setExpandedId(null);
      if (activities.length === 1 && page > 1) onPageChange(page - 1);
    } catch {
      setDeleteError("No se pudo borrar la actividad. Inténtalo de nuevo.");
    } finally {
      setDeletingId(null);
    }
  }

  function goToPage(target: number) {
    const clamped = Math.min(Math.max(1, Math.floor(target)), totalPages);
    if (Number.isFinite(clamped) && clamped !== page) onPageChange(clamped);
    setPageInput("");
  }

  // Window of page numbers around the current page (max 5)
  const { windowStart, windowEnd } = (() => {
    const maxButtons = 5;
    let start = Math.max(1, page - 2);
    const end = Math.min(totalPages, start + maxButtons - 1);
    start = Math.max(1, end - maxButtons + 1);
    return { windowStart: start, windowEnd: end };
  })();
  const pageNumbers = Array.from({ length: windowEnd - windowStart + 1 }, (_, i) => windowStart + i);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            Actividades
            <span className="text-xs font-normal text-muted-foreground">{total} total</span>
          </CardTitle>
          {range && onRangeChange && (
            <div className="flex gap-1">
              {RANGE_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => onRangeChange(o.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                    range === o.value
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
      <CardContent className="p-0">
        {isLoading ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Cargando…</div>
        ) : activities.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            Sin actividades en el período seleccionado.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                    <th className="pb-2 pl-4 pr-3 font-medium pt-2">Fecha</th>
                    <th className="pb-2 pr-3 font-medium pt-2">Src</th>
                    <th className="pb-2 pr-3 font-medium pt-2">Tipo</th>
                    <th className="pb-2 pr-3 font-medium pt-2">Actividad</th>
                    <th className="pb-2 pr-3 font-medium pt-2">IF</th>
                    <th className="pb-2 pr-3 font-medium pt-2 text-right">Dist.</th>
                    <th className="pb-2 pr-3 font-medium pt-2 text-right">Dur.</th>
                    <th className="pb-2 pr-3 font-medium pt-2 text-right">NP</th>
                    <th className="pb-2 pr-3 font-medium pt-2 text-right">FC</th>
                    <th className="pb-2 pr-3 font-medium pt-2 text-right">EF</th>
                    <th className="pb-2 pr-4 font-medium pt-2 text-right">TSS</th>
                  </tr>
                </thead>
                <tbody>
                  {activities.map((a) => (
                    <Fragment key={a.id}>
                      <tr
                        className={`border-b last:border-0 cursor-pointer transition-colors ${expandedId === a.id ? "bg-accent/30" : "hover:bg-accent/20"}`}
                        onClick={() => setExpandedId(expandedId === a.id ? null : a.id)}
                      >
                        <td className="py-2 pl-4 pr-3 text-muted-foreground text-xs whitespace-nowrap">{fmtDate(a.date)}</td>
                        <td className="py-2 pr-3"><SourceBadge sources={a.sources ?? [a.source]} /></td>
                        <td className="py-2 pr-3">
                          <ActivityTypeBadge a={a} />
                        </td>
                        <td className="py-2 pr-3 font-medium max-w-[160px] truncate">
                          <span className="flex items-center gap-1.5">
                            <span className={`inline-block w-2 h-2 rounded-full ${activityTypeColor(a.activity_type).dot}`} />
                            {a.name ?? "Actividad"}
                          </span>
                        </td>
                        <td className="py-2 pr-3"><IFBadge value={getIF(a)} /></td>
                        <td className="py-2 pr-3 text-right tabular-nums">{fmtDist(a.distance_meters)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{fmtDuration(a.moving_time_seconds)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{fmtPower(a.normalized_power_watts)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{fmtHR(a.avg_heart_rate)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{fmtEF(a.efficiency_factor)}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{a.training_load ? Math.round(a.training_load) : "—"}</td>
                      </tr>
                      {expandedId === a.id && (
                        <tr key={`${a.id}-detail`} className="border-b">
                          <td colSpan={11} className="p-0">
                            <DetailPanel
                              a={a}
                              onClose={() => setExpandedId(null)}
                              onDelete={onDeleteActivity ? () => handleDelete(a) : undefined}
                              isDeleting={deletingId === a.id}
                              deleteError={deletingId === null && expandedId === a.id ? deleteError : null}
                              onDetail={() => navigate(
                                athleteUserId
                                  ? `${role === "coach" ? `/coach/${athleteUserId}/activity` : `/athletes/${athleteUserId}/training`}/${a.id}`
                                  : `/training/${a.id}`
                              )}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {total > 0 && (totalPages > 1 || onPerPageChange) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Página {page} de {Math.max(totalPages, 1)}
                    {pageInfo ? ` · ${pageInfo}` : ""}
                  </span>
                  {showPerPage === false ? (
                    <span>
                      {activities.length} actividad{activities.length !== 1 ? "es" : ""} en el mes
                    </span>
                  ) : (
                    <span>
                      Mostrando {activities.length === 0 ? 0 : (page - 1) * perPage + 1}–{(page - 1) * perPage + activities.length} de {total}
                    </span>
                  )}
                  {onPerPageChange && showPerPage !== false && (
                    <label className="flex items-center gap-1">
                      <span>Ver</span>
                      <select
                        value={perPage}
                        onChange={(e) => {
                          onPerPageChange(Number(e.target.value));
                          onPageChange(1);
                        }}
                        aria-label="Actividades por página"
                        className="rounded border border-input bg-background px-1.5 py-0.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      >
                        {(perPageOptions ?? [15, 25, 50, 100]).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                      <span>por página</span>
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    disabled={page === 1}
                    onClick={() => goToPage(1)}
                    title="Primera página"
                    className="rounded px-1.5 py-0.5 disabled:opacity-40 hover:bg-accent hover:text-foreground transition-colors"
                  >
                    «
                  </button>
                  <button
                    disabled={page === 1}
                    onClick={() => goToPage(page - 1)}
                    className="rounded px-1.5 py-0.5 disabled:opacity-40 hover:bg-accent hover:text-foreground transition-colors"
                  >
                    ← Anterior
                  </button>

                  {windowStart > 1 && (
                    <>
                      <button
                        onClick={() => goToPage(1)}
                        className="rounded px-2 py-0.5 tabular-nums hover:bg-accent hover:text-foreground transition-colors"
                      >
                        1
                      </button>
                      {windowStart > 2 && <span className="px-0.5">…</span>}
                    </>
                  )}

                  {pageNumbers.map((n) => (
                    <button
                      key={n}
                      onClick={() => goToPage(n)}
                      aria-current={n === page ? "page" : undefined}
                      className={`rounded px-2 py-0.5 tabular-nums transition-colors ${
                        n === page
                          ? "bg-primary text-primary-foreground font-medium"
                          : "hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      {n}
                    </button>
                  ))}

                  {windowEnd < totalPages && (
                    <>
                      {windowEnd < totalPages - 1 && <span className="px-0.5">…</span>}
                      <button
                        onClick={() => goToPage(totalPages)}
                        className="rounded px-2 py-0.5 tabular-nums hover:bg-accent hover:text-foreground transition-colors"
                      >
                        {totalPages}
                      </button>
                    </>
                  )}

                  <button
                    disabled={page === totalPages}
                    onClick={() => goToPage(page + 1)}
                    className="rounded px-1.5 py-0.5 disabled:opacity-40 hover:bg-accent hover:text-foreground transition-colors"
                  >
                    Siguiente →
                  </button>
                  <button
                    disabled={page === totalPages}
                    onClick={() => goToPage(totalPages)}
                    title="Última página"
                    className="rounded px-1.5 py-0.5 disabled:opacity-40 hover:bg-accent hover:text-foreground transition-colors"
                  >
                    »
                  </button>

                  <label className="ml-2 flex items-center gap-1 whitespace-nowrap">
                    <span>Ir a</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={pageInput}
                      onChange={(e) => setPageInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && pageInput.trim() !== "") goToPage(Number(pageInput));
                      }}
                      onBlur={() => {
                        if (pageInput.trim() !== "") goToPage(Number(pageInput));
                      }}
                      placeholder={String(page)}
                      aria-label="Ir a la página"
                      className="w-14 rounded border border-input bg-background px-1.5 py-0.5 text-center text-foreground tabular-nums focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                  </label>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
