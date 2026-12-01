import { FormEvent, useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useCreateDefinition,
  useCreateEntry,
  useDeleteDefinition,
  useDeleteEntry,
  useMyDefinitions,
  useMyEntries,
  useUpdateDefinition,
} from "@/modules/measurements/hooks/useMeasurements";
import type { MeasurementDefinition } from "@/modules/measurements/types";

const COLORS = [
  "#3b82f6", "#10b981", "#f59e0b", "#ef4444",
  "#8b5cf6", "#06b6d4", "#f97316", "#84cc16",
];

function labelToKey(label: string): string {
  const k = label
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 50);
  return k || "campo";
}

function nowLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function fmtDate(isoStr: string): string {
  return new Date(isoStr).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function fmtDateTime(isoStr: string): string {
  return new Date(isoStr).toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MeasurementsWidget() {
  const { data: defs = [], isLoading: defsLoading } = useMyDefinitions();
  const createDef = useCreateDefinition();
  const updateDef = useUpdateDefinition();
  const deleteDef = useDeleteDefinition();
  const createEntry = useCreateEntry();
  const deleteEntry = useDeleteEntry();

  // ── Selection ──────────────────────────────────────────────────────────────
  const [selectedDefId, setSelectedDefId] = useState<number | null>(null);

  // ── Definition form state ──────────────────────────────────────────────────
  const [showDefForm, setShowDefForm] = useState(false);
  const [editingDef, setEditingDef] = useState<MeasurementDefinition | null>(null);
  const [defName, setDefName] = useState("");
  const [defDescription, setDefDescription] = useState("");
  const [defColor, setDefColor] = useState(COLORS[0]);
  const [defFields, setDefFields] = useState<{ label: string; unit: string }[]>([{ label: "", unit: "" }]);
  const [defError, setDefError] = useState("");

  // ── Entry form state ───────────────────────────────────────────────────────
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [measuredAt, setMeasuredAt] = useState(nowLocal());
  const [entryNotes, setEntryNotes] = useState("");
  const [entryValues, setEntryValues] = useState<Record<string, string>>({});
  const [entryError, setEntryError] = useState("");

  // ── Chart state ────────────────────────────────────────────────────────────
  const [chartField, setChartField] = useState<string | null>(null);

  // ── Entries query ──────────────────────────────────────────────────────────
  const { data: entriesResp } = useMyEntries(selectedDefId);
  const entries = entriesResp?.data ?? [];

  const selectedDef = defs.find((d) => d.id === selectedDefId) ?? null;

  // Auto-pick chart field on definition change
  useEffect(() => {
    if (selectedDef?.fields?.length) {
      setChartField(selectedDef.fields[0].key);
    } else {
      setChartField(null);
    }
    setShowEntryForm(false);
  }, [selectedDefId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Populate form when editing existing definition
  useEffect(() => {
    if (editingDef) {
      setDefName(editingDef.name);
      setDefDescription(editingDef.description ?? "");
      setDefColor(editingDef.color ?? COLORS[0]);
      setDefFields(
        editingDef.fields.length
          ? editingDef.fields.map((f) => ({ label: f.label, unit: f.unit }))
          : [{ label: "", unit: "" }]
      );
    } else if (showDefForm) {
      setDefName("");
      setDefDescription("");
      setDefColor(COLORS[0]);
      setDefFields([{ label: "", unit: "" }]);
    }
  }, [editingDef, showDefForm]);

  // ── Definition form handlers ───────────────────────────────────────────────
  function openNewDefForm() {
    setEditingDef(null);
    setDefError("");
    setShowDefForm(true);
  }

  function openEditDefForm(def: MeasurementDefinition, ev: React.MouseEvent) {
    ev.stopPropagation();
    setEditingDef(def);
    setDefError("");
    setShowDefForm(true);
  }

  function closeDefForm() {
    setShowDefForm(false);
    setEditingDef(null);
    setDefError("");
  }

  async function handleDefSubmit(e: FormEvent) {
    e.preventDefault();
    setDefError("");
    const fields = defFields
      .filter((f) => f.label.trim())
      .map((f, i) => ({
        key: labelToKey(f.label),
        label: f.label.trim(),
        unit: f.unit.trim(),
        sort_order: i,
      }));
    try {
      if (editingDef) {
        await updateDef.mutateAsync({
          defId: editingDef.id,
          name: defName.trim(),
          description: defDescription.trim() || null,
          color: defColor,
          fields,
        });
      } else {
        const created = await createDef.mutateAsync({
          name: defName.trim(),
          description: defDescription.trim() || null,
          color: defColor,
          fields,
        });
        setSelectedDefId(created.id);
      }
      closeDefForm();
    } catch {
      setDefError("Error al guardar la definición");
    }
  }

  async function handleDeleteDef(defId: number, ev: React.MouseEvent) {
    ev.stopPropagation();
    if (!window.confirm("¿Borrar esta definición y todos sus registros?")) return;
    if (selectedDefId === defId) setSelectedDefId(null);
    await deleteDef.mutateAsync(defId);
  }

  // ── Entry form handlers ────────────────────────────────────────────────────
  function openEntryForm() {
    setMeasuredAt(nowLocal());
    setEntryNotes("");
    const init: Record<string, string> = {};
    selectedDef?.fields.forEach((f) => {
      init[f.key] = "";
    });
    setEntryValues(init);
    setEntryError("");
    setShowEntryForm(true);
  }

  async function handleEntrySubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedDefId) return;
    setEntryError("");
    const values: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(entryValues)) {
      values[k] = v === "" ? null : parseFloat(v);
    }
    try {
      await createEntry.mutateAsync({
        definition_id: selectedDefId,
        measured_at: measuredAt ? new Date(measuredAt).toISOString() : null,
        notes: entryNotes.trim() || null,
        values,
      });
      setShowEntryForm(false);
    } catch {
      setEntryError("Error al guardar la medición");
    }
  }

  // ── Chart data ─────────────────────────────────────────────────────────────
  const chartData = [...entries]
    .sort((a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime())
    .map((e) => ({
      date: fmtDate(e.measured_at),
      value:
        chartField != null
          ? ((e.values[chartField] as number | null | undefined) ?? null)
          : null,
    }))
    .filter((d) => d.value !== null);

  const activeColor = selectedDef?.color ?? COLORS[0];
  const chartFieldLabel =
    selectedDef?.fields.find((f) => f.key === chartField)?.label ?? chartField ?? "";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Mediciones personalizadas</CardTitle>
          {!showDefForm && (
            <Button variant="outline" size="sm" onClick={openNewDefForm}>
              + Nueva
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">

        {/* ── Definition create/edit form ──────────────────────────────────── */}
        {showDefForm && (
          <form onSubmit={handleDefSubmit} className="space-y-3 pb-4 border-b">
            <p className="text-sm font-medium text-muted-foreground">
              {editingDef ? "Editar definición" : "Nueva definición"}
            </p>
            <div className="space-y-1">
              <Label>Nombre *</Label>
              <Input
                value={defName}
                onChange={(e) => setDefName(e.target.value)}
                placeholder="Ej: Medidas corporales"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Descripción (opcional)</Label>
              <Input
                value={defDescription}
                onChange={(e) => setDefDescription(e.target.value)}
                placeholder="Breve descripción…"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Color</Label>
              <div className="flex gap-2 flex-wrap">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDefColor(c)}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      defColor === c ? "border-foreground scale-110" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Campos</Label>
              <div className="space-y-2">
                {defFields.map((f, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <Input
                      value={f.label}
                      onChange={(e) => {
                        const next = [...defFields];
                        next[i] = { ...next[i], label: e.target.value };
                        setDefFields(next);
                      }}
                      placeholder="Nombre del campo (ej: Peso)"
                      className="flex-1"
                    />
                    <Input
                      value={f.unit}
                      onChange={(e) => {
                        const next = [...defFields];
                        next[i] = { ...next[i], unit: e.target.value };
                        setDefFields(next);
                      }}
                      placeholder="Unidad"
                      className="w-24"
                    />
                    <button
                      type="button"
                      onClick={() => setDefFields(defFields.filter((_, j) => j !== i))}
                      className="text-muted-foreground hover:text-destructive text-lg leading-none shrink-0"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDefFields([...defFields, { label: "", unit: "" }])}
              >
                + Campo
              </Button>
            </div>
            {defError && <p className="text-sm text-destructive">{defError}</p>}
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={createDef.isPending || updateDef.isPending}
              >
                {createDef.isPending || updateDef.isPending ? "Guardando…" : "Guardar"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={closeDefForm}>
                Cancelar
              </Button>
            </div>
          </form>
        )}

        {/* ── Definition pills ─────────────────────────────────────────────── */}
        {!showDefForm && (
          defsLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : defs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aún no tienes definiciones. Crea una con "+ Nueva".
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {defs.map((def) => {
                const isActive = selectedDefId === def.id;
                return (
                  <div
                    key={def.id}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm cursor-pointer transition-colors select-none ${
                      isActive
                        ? "border-transparent text-white font-medium"
                        : "border-border hover:bg-accent/60"
                    }`}
                    style={isActive ? { backgroundColor: def.color ?? COLORS[0] } : {}}
                    onClick={() => setSelectedDefId(isActive ? null : def.id)}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: isActive ? "rgba(255,255,255,0.8)" : (def.color ?? COLORS[0]),
                      }}
                    />
                    <span>{def.name}</span>
                    {/* Edit pencil */}
                    <button
                      type="button"
                      onClick={(ev) => openEditDefForm(def, ev)}
                      className={`opacity-50 hover:opacity-100 transition-opacity text-xs leading-none ${
                        isActive ? "text-white" : ""
                      }`}
                      title="Editar"
                    >
                      ✎
                    </button>
                    {/* Delete × */}
                    <button
                      type="button"
                      onClick={(ev) => handleDeleteDef(def.id, ev)}
                      className={`opacity-50 hover:opacity-100 transition-opacity text-sm leading-none ${
                        isActive ? "text-white" : "hover:text-destructive"
                      }`}
                      title="Borrar definición"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* ── Selected definition content ──────────────────────────────────── */}
        {selectedDef && !showDefForm && (
          <div className="space-y-4 pt-2 border-t">

            {/* Record button */}
            {!showEntryForm && (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={openEntryForm}>
                  + Registrar
                </Button>
              </div>
            )}

            {/* ── Entry form ─────────────────────────────────────────────── */}
            {showEntryForm && (
              <form onSubmit={handleEntrySubmit} className="space-y-3 pb-4 border-b">
                <p className="text-sm font-medium text-muted-foreground">Nueva medición</p>
                <div className="space-y-1">
                  <Label>Fecha y hora</Label>
                  <Input
                    type="datetime-local"
                    value={measuredAt}
                    onChange={(e) => setMeasuredAt(e.target.value)}
                    required
                  />
                </div>
                {selectedDef.fields.length > 0 && (
                  <div className="grid grid-cols-2 gap-3">
                    {selectedDef.fields.map((f) => (
                      <div key={f.key} className="space-y-1">
                        <Label>
                          {f.label}
                          {f.unit ? ` (${f.unit})` : ""}
                        </Label>
                        <Input
                          type="number"
                          step="any"
                          value={entryValues[f.key] ?? ""}
                          onChange={(e) =>
                            setEntryValues({ ...entryValues, [f.key]: e.target.value })
                          }
                          placeholder="—"
                        />
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-1">
                  <Label>Notas (opcional)</Label>
                  <textarea
                    value={entryNotes}
                    onChange={(e) => setEntryNotes(e.target.value)}
                    rows={2}
                    placeholder="Observaciones…"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
                {entryError && <p className="text-sm text-destructive">{entryError}</p>}
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={createEntry.isPending}>
                    {createEntry.isPending ? "Guardando…" : "Guardar"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowEntryForm(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </form>
            )}

            {/* ── Chart ──────────────────────────────────────────────────── */}
            {chartData.length > 1 && chartField && (
              <div className="space-y-2">
                {/* Field selector pills (only if >1 field) */}
                {selectedDef.fields.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDef.fields.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setChartField(f.key)}
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                          chartField === f.key
                            ? "border-transparent text-white"
                            : "border-border hover:bg-accent/60"
                        }`}
                        style={chartField === f.key ? { backgroundColor: activeColor } : {}}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
                <ResponsiveContainer width="100%" height={180}>
                  <LineChart
                    data={chartData}
                    margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      width={40}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--background))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "6px",
                        fontSize: "12px",
                      }}
                      labelStyle={{ color: "hsl(var(--foreground))" }}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      name={chartFieldLabel}
                      stroke={activeColor}
                      strokeWidth={2}
                      dot={{ r: 3, fill: activeColor }}
                      connectNulls={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* ── Entry list ─────────────────────────────────────────────── */}
            {entries.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin registros aún.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                      <th className="pb-2 pr-4 font-medium">Fecha</th>
                      {selectedDef.fields.map((f) => (
                        <th key={f.key} className="pb-2 pr-3 font-medium">
                          {f.label}
                          {f.unit ? ` (${f.unit})` : ""}
                        </th>
                      ))}
                      <th className="pb-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((e) => (
                      <tr key={e.id} className="border-b last:border-0">
                        <td className="py-2 pr-4 text-muted-foreground whitespace-nowrap">
                          {fmtDateTime(e.measured_at)}
                        </td>
                        {selectedDef.fields.map((f) => (
                          <td key={f.key} className="py-2 pr-3 tabular-nums">
                            {e.values[f.key] != null
                              ? Number(e.values[f.key]).toLocaleString("es-ES")
                              : "—"}
                          </td>
                        ))}
                        <td className="py-2">
                          <button
                            onClick={() => deleteEntry.mutate(e.id)}
                            disabled={deleteEntry.isPending}
                            className="text-muted-foreground hover:text-destructive text-sm leading-none"
                            title="Borrar registro"
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
