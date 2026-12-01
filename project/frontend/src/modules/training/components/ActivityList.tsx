import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { ActivityRecord } from "@/modules/integrations/types";
import { IFBadge, getIF } from "./IFBadge";
import {
  getSportCategory,
  activityTypeLabel,
  SPORT_BADGE_COLORS,
  SPORT_BORDER_COLORS,
  SPORT_CATEGORY_LABELS,
  type SportCategory,
} from "./activityColors";

export type ActivityRange = "7d" | "30d" | "90d" | "180d" | "360d" | "all";

export const ACTIVITY_RANGE_OPTIONS: { label: string; value: ActivityRange }[] = [
  { label: "7d", value: "7d" },
  { label: "30d", value: "30d" },
  { label: "90d", value: "90d" },
  { label: "180d", value: "180d" },
  { label: "360d", value: "360d" },
  { label: "Todo", value: "all" },
];

/** Start date for the requested range; `undefined` means no lower bound. */
export function activityRangeStartDate(range: ActivityRange): string | undefined {
  if (range === "all") return undefined;
  const days = parseInt(range, 10);
  if (!Number.isFinite(days)) return undefined;
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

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
    day: "2-digit",
    month: "2-digit",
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

function SportBadge({ type }: { type: string | null | undefined }) {
  const cat = getSportCategory(type);
  const label = activityTypeLabel(type);
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none ${SPORT_BADGE_COLORS[cat]}`}>
      {label}
    </span>
  );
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

function DetailPanel({ a, onClose, onDetail }: { a: ActivityRecord; onClose: () => void; onDetail: () => void }) {
  const ifVal = getIF(a);
  const fields: { label: string; value: string }[] = [
    { label: "Fecha",             value: fmtDate(a.date) },
    { label: "Tipo",              value: a.activity_type ?? "—" },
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
      <div className="mt-3 pt-2 border-t flex justify-end">
        <button onClick={onDetail} className="text-xs font-medium text-primary hover:underline">
          Ver detalle completo →
        </button>
      </div>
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
  range?: ActivityRange;
  onRangeChange?: (r: ActivityRange) => void;
}

export default function ActivityList({ activities, total, isLoading, page, perPage, onPageChange, athleteUserId, range, onRangeChange }: Props) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const navigate = useNavigate();
  const totalPages = Math.ceil(total / perPage);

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
              {ACTIVITY_RANGE_OPTIONS.map((o) => (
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
                    <>
                      <tr
                        key={a.id}
                        className={`border-b border-l-2 last:border-b-0 cursor-pointer transition-colors ${SPORT_BORDER_COLORS[getSportCategory(a.activity_type)]} ${expandedId === a.id ? "bg-accent/30" : "hover:bg-accent/20"}`}
                        onClick={() => setExpandedId(expandedId === a.id ? null : a.id)}
                      >
                        <td className="py-2 pl-4 pr-3 text-muted-foreground text-xs whitespace-nowrap">{fmtDate(a.date)}</td>
                        <td className="py-2 pr-3"><SourceBadge sources={a.sources ?? [a.source]} /></td>
                        <td className="py-2 pr-3"><SportBadge type={a.activity_type} /></td>
                        <td className="py-2 pr-3 font-medium max-w-[160px] truncate">{a.name ?? "Actividad"}</td>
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
                              onDetail={() => navigate(
                                athleteUserId
                                  ? `/athletes/${athleteUserId}/training/${a.id}`
                                  : `/training/${a.id}`
                              )}
                            />
                          </td>
                        </tr>
                      )}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-3 px-4 py-2 border-t text-xs text-muted-foreground">
                <span>Página {page} de {totalPages}</span>
                <select
                  value={page}
                  onChange={(e) => onPageChange(Number(e.target.value))}
                  className="rounded border border-border bg-background px-2 py-1 text-xs"
                  title="Ir a la página"
                >
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <option key={p} value={p}>Página {p}</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button
                    disabled={page === 1}
                    onClick={() => onPageChange(page - 1)}
                    className="disabled:opacity-40 hover:text-foreground"
                  >
                    ← Anterior
                  </button>
                  <button
                    disabled={page === totalPages}
                    onClick={() => onPageChange(page + 1)}
                    className="disabled:opacity-40 hover:text-foreground"
                  >
                    Siguiente →
                  </button>
                </div>
              </div>
            )}
            {/* Sport category legend */}
            <div className="flex flex-wrap gap-2 px-4 py-2 border-t">
              {(Object.entries(SPORT_CATEGORY_LABELS) as [SportCategory, string][]).map(([cat, label]) => (
                <span key={cat} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${SPORT_BADGE_COLORS[cat]}`}>
                  {label}
                </span>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
