import { FormEvent, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useAthletePerformanceFactors,
  useCreatePerformanceFactor,
  useDeletePerformanceFactor,
  useMyPerformanceFactors,
} from "@/modules/wellness/hooks/useWellness";
import { useTrainingAthleteId, useTrainingReadOnly } from "@/modules/training/athleteContext";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtShortDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

const CATEGORIES = [
  "sueño", "nutrición", "trabajo", "familia",
  "enfermedad", "viaje", "clima", "equipamiento", "otro",
] as const;

const IMPACTS = [
  { value: "positivo", label: "Positivo", active: "bg-green-500 text-white border-green-500", badge: "bg-green-100 text-green-700" },
  { value: "neutro", label: "Neutro", active: "bg-gray-500 text-white border-gray-500", badge: "bg-gray-100 text-gray-600" },
  { value: "negativo", label: "Negativo", active: "bg-red-500 text-white border-red-500", badge: "bg-red-100 text-red-700" },
] as const;

const IDLE = "border-border bg-background text-foreground hover:bg-accent/60";

export default function PerformanceFactorsWidget() {
  const athleteId = useTrainingAthleteId();
  const readOnly = useTrainingReadOnly();
  const ownFactors = useMyPerformanceFactors(1, 15, !athleteId);
  const athleteFactors = useAthletePerformanceFactors(athleteId ?? 0, 1, 15, !!athleteId);
  const factorsResp = athleteId ? athleteFactors.data : ownFactors.data;
  const isLoading = athleteId ? athleteFactors.isLoading : ownFactors.isLoading;
  const create = useCreatePerformanceFactor();
  const del = useDeletePerformanceFactor();

  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(today());
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("sueño");
  const [impact, setImpact] = useState("neutro");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await create.mutateAsync({ date, title, category, impact, notes: notes || null });
      setTitle(""); setNotes(""); setDate(today()); setCategory("sueño"); setImpact("neutro");
      setShowForm(false);
    } catch {
      setError("Error al guardar el factor");
    }
  }

  const factors = factorsResp?.data ?? [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Factores de rendimiento</CardTitle>
          {!readOnly && (
            <Button variant="outline" size="sm" onClick={() => { setShowForm((v) => !v); setError(""); }}>
              {showForm ? "Cancelar" : "+ Añadir"}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {showForm && !readOnly && (
          <form onSubmit={handleSubmit} className="space-y-3 pb-4 border-b">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Fecha</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Categoría</Label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Título *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej: Viaje de trabajo de 3 días" required />
            </div>
            <div className="space-y-1.5">
              <Label>Impacto en el rendimiento</Label>
              <div className="flex gap-2">
                {IMPACTS.map((imp) => (
                  <button
                    key={imp.value}
                    type="button"
                    onClick={() => setImpact(imp.value)}
                    className={`flex-1 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${impact === imp.value ? imp.active : IDLE}`}
                  >
                    {imp.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label>Notas (opcional)</Label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Detalles adicionales…"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="sm" disabled={create.isPending}>
              {create.isPending ? "Guardando…" : "Guardar factor"}
            </Button>
          </form>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : factors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin factores registrados aún.</p>
        ) : (
          <div className="space-y-2">
            {factors.map((f) => {
              const impInfo = IMPACTS.find((i) => i.value === f.impact);
              return (
                <div key={f.id} className="rounded-lg border p-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${impInfo?.badge ?? "bg-muted text-muted-foreground"}`}>
                        {impInfo?.label ?? f.impact}
                      </span>
                      <span className="text-xs bg-accent/60 text-accent-foreground rounded px-1.5 py-0.5">
                        {f.category.charAt(0).toUpperCase() + f.category.slice(1)}
                      </span>
                      <span className="text-xs text-muted-foreground">{fmtShortDate(f.date)}</span>
                    </div>
                    {!readOnly && (
                    <button
                      onClick={() => del.mutate(f.id)}
                      disabled={del.isPending}
                      className="text-muted-foreground hover:text-destructive text-sm shrink-0 leading-none"
                    >×</button>
                    )}
                  </div>
                  <p className="text-sm font-medium">{f.title}</p>
                  {f.notes && <p className="text-xs text-muted-foreground">{f.notes}</p>}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
