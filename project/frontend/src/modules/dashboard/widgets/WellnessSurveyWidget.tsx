import { FormEvent, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useDeleteWellness,
  useMyWellnessConfig,
  useSubmitWellness,
  useTodayWellness,
  useWellnessConfig,
} from "@/modules/wellness/hooks/useWellness";
import type { WellnessFieldDef } from "@/modules/wellness/types";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function ScaleInput({ field, value, onChange }: {
  field: WellnessFieldDef; value: number; onChange: (v: number) => void;
}) {
  const min = field.min ?? 1;
  const max = field.max ?? 10;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <Label>{field.label}</Label>
        <span className="text-sm font-semibold tabular-nums w-6 text-right">{value}</span>
      </div>
      <input
        type="range" min={min} max={max} value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        className="w-full accent-primary"
      />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{min}</span><span>{max}</span>
      </div>
    </div>
  );
}

export default function WellnessSurveyWidget() {
  const { data: globalConfig } = useWellnessConfig();
  const { data: myConfig } = useMyWellnessConfig();
  const { data: todayEntry, isLoading } = useTodayWellness();
  const submitWellness = useSubmitWellness();
  const deleteWellness = useDeleteWellness();

  const resolvedFields = (myConfig ?? globalConfig)?.fields ?? [];
  const activeFields = resolvedFields.filter((f) => f.is_active).sort((a, b) => a.order - b.order);

  const [values, setValues] = useState<Record<string, number | boolean | string>>({});
  const [notes, setNotes] = useState("");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");

  const isSubmitted = !!todayEntry && !editing;

  function initForm(entry?: typeof todayEntry) {
    const initial: Record<string, number | boolean | string> = {};
    for (const f of activeFields) {
      if (f.type === "scale") initial[f.key] = (entry?.values[f.key] as number) ?? Math.ceil(((f.min ?? 1) + (f.max ?? 10)) / 2);
      else if (f.type === "boolean") initial[f.key] = (entry?.values[f.key] as boolean) ?? false;
      else initial[f.key] = (entry?.values[f.key] as string) ?? "";
    }
    setValues(initial);
    setNotes(entry?.notes ?? "");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await submitWellness.mutateAsync({ date: today(), values, notes: notes || null });
      setEditing(false);
    } catch {
      setError("Error al guardar la encuesta");
    }
  }

  if (isLoading) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Encuesta de hoy</CardTitle>
          {isSubmitted && (
            <span className="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800">
              Completada
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!isSubmitted && !editing && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {activeFields.length === 0
                ? "Sin campos configurados. Pide a tu entrenador que configure la encuesta."
                : "¿Cómo te encuentras hoy? Completa la encuesta diaria."}
            </p>
            {activeFields.length > 0 && (
              <Button size="sm" onClick={() => { initForm(); setEditing(true); }}>
                Iniciar encuesta
              </Button>
            )}
          </div>
        )}
        {isSubmitted && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {activeFields.map((f) => (
                <div key={f.key} className="space-y-0.5">
                  <p className="text-xs text-muted-foreground">{f.label}</p>
                  <p className="text-sm font-medium">
                    {f.type === "scale"
                      ? `${todayEntry.values[f.key] ?? "—"} / ${f.max ?? 10}`
                      : f.type === "boolean"
                      ? (todayEntry.values[f.key] ? "Sí" : "No")
                      : String(todayEntry.values[f.key] ?? "—")}
                  </p>
                </div>
              ))}
            </div>
            {todayEntry.notes && (
              <p className="text-sm text-muted-foreground italic">"{todayEntry.notes}"</p>
            )}
            <div className="flex gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => { initForm(todayEntry ?? undefined); setEditing(true); setError(""); }}>
                Editar
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive"
                onClick={() => todayEntry && deleteWellness.mutate(todayEntry.date)}
                disabled={deleteWellness.isPending}>
                Borrar
              </Button>
            </div>
          </div>
        )}
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-5">
            {activeFields.map((f) => (
              <div key={f.key}>
                {f.type === "scale" && (
                  <ScaleInput field={f} value={values[f.key] as number}
                    onChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))} />
                )}
                {f.type === "boolean" && (
                  <div className="flex items-center justify-between">
                    <Label>{f.label}</Label>
                    <button type="button"
                      onClick={() => setValues((prev) => ({ ...prev, [f.key]: !prev[f.key] }))}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${values[f.key] ? "bg-primary" : "bg-input"}`}
                      role="switch" aria-checked={!!values[f.key]}>
                      <span className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${values[f.key] ? "translate-x-4" : "translate-x-0.5"}`} />
                    </button>
                  </div>
                )}
                {f.type === "text" && (
                  <div className="space-y-1">
                    <Label>{f.label}</Label>
                    <Input value={values[f.key] as string}
                      onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))} />
                  </div>
                )}
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="notes">Notas (opcional)</Label>
              <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="¿Algo más que añadir?" />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={submitWellness.isPending}>
                {submitWellness.isPending ? "Guardando…" : "Guardar"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>Cancelar</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
