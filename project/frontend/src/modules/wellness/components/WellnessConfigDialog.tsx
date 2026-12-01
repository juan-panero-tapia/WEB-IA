import { useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useAuthStore } from "@/shared/auth.store";
import {
  useDeleteMyWellnessConfig,
  useMyWellnessConfig,
  useUpdateMyWellnessConfig,
  useUpdateWellnessConfig,
  useWellnessConfig,
} from "../hooks/useWellness";
import type { WellnessFieldDef, WellnessFieldType } from "../types";

const TYPE_OPTIONS: { value: WellnessFieldType; label: string }[] = [
  { value: "scale", label: "Scale (1–10)" },
  { value: "boolean", label: "Yes / No" },
  { value: "text", label: "Free text" },
];

function FieldRow({
  field,
  index,
  total,
  onChange,
  onRemove,
  onMove,
}: {
  field: WellnessFieldDef;
  index: number;
  total: number;
  onChange: (updated: WellnessFieldDef) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  return (
    <div className="rounded-md border p-3 space-y-3 bg-card">
      <div className="flex items-center justify-between gap-2">
        <div className="grid grid-cols-2 gap-3 flex-1">
          <div className="space-y-1">
            <Label className="text-xs">Label</Label>
            <Input
              value={field.label}
              onChange={(e) => onChange({ ...field, label: e.target.value })}
              placeholder="Fatigue"
              className="h-8 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Key</Label>
            <Input
              value={field.key}
              onChange={(e) => onChange({ ...field, key: e.target.value.toLowerCase().replace(/\s+/g, "_") })}
              placeholder="fatigue"
              pattern="[a-z_]+"
              className="h-8 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="text-muted-foreground hover:text-foreground disabled:opacity-30 text-xs px-1"
          >
            ▲
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            className="text-muted-foreground hover:text-foreground disabled:opacity-30 text-xs px-1"
          >
            ▼
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Type</Label>
          <select
            value={field.type}
            onChange={(e) => onChange({ ...field, type: e.target.value as WellnessFieldType })}
            className="flex h-8 rounded-md border border-input bg-background px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {field.type === "scale" && (
          <>
            <div className="space-y-1 w-16">
              <Label className="text-xs">Min</Label>
              <Input
                type="number"
                value={field.min ?? 1}
                onChange={(e) => onChange({ ...field, min: parseInt(e.target.value, 10) })}
                min={0}
                max={99}
                className="h-8 text-sm"
              />
            </div>
            <div className="space-y-1 w-16">
              <Label className="text-xs">Max</Label>
              <Input
                type="number"
                value={field.max ?? 10}
                onChange={(e) => onChange({ ...field, max: parseInt(e.target.value, 10) })}
                min={1}
                max={100}
                className="h-8 text-sm"
              />
            </div>
          </>
        )}

        <div className="flex items-center gap-2 ml-auto pt-4">
          <button
            type="button"
            onClick={() => onChange({ ...field, is_active: !field.is_active })}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${field.is_active ? "bg-primary" : "bg-input"}`}
            role="switch"
            aria-checked={field.is_active}
          >
            <span className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${field.is_active ? "translate-x-4" : "translate-x-0.5"}`} />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="text-xs text-destructive hover:underline"
          >
            Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function WellnessConfigDialog({ open, onClose }: Props) {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const { data: globalConfig } = useWellnessConfig();
  const { data: myConfig } = useMyWellnessConfig();
  const updateGlobal = useUpdateWellnessConfig();
  const updateMy = useUpdateMyWellnessConfig();
  const deleteMy = useDeleteMyWellnessConfig();

  // Admin edits global config; athletes edit their personal config (or start from global)
  const sourceFields: WellnessFieldDef[] = isAdmin
    ? (globalConfig?.fields ?? [])
    : (myConfig?.fields ?? globalConfig?.fields ?? []);
  const hasPersonal = !isAdmin && myConfig !== null && myConfig !== undefined;

  const [fields, setFields] = useState<WellnessFieldDef[]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) {
      setFields([...sourceFields]);
      setError("");
      setSaved(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isAdmin, globalConfig, myConfig]);

  function addField() {
    setFields((prev) => [
      ...prev,
      {
        key: `field_${Date.now()}`,
        label: "New Field",
        type: "scale",
        min: 1,
        max: 10,
        order: prev.length + 1,
        is_active: true,
      },
    ]);
  }
  function updateField(i: number, updated: WellnessFieldDef) {
    setFields((prev) => prev.map((f, idx) => (idx === i ? updated : f)));
  }
  function removeField(i: number) {
    setFields((prev) => prev.filter((_, idx) => idx !== i));
  }
  function moveField(i: number, dir: -1 | 1) {
    setFields((prev) => {
      const n = [...prev];
      const t = i + dir;
      if (t < 0 || t >= n.length) return prev;
      [n[i], n[t]] = [n[t], n[i]];
      return n.map((f, idx) => ({ ...f, order: idx + 1 }));
    });
  }

  async function handleSave() {
    setError("");
    setSaved(false);
    try {
      const normalized = fields.map((f, i) => ({ ...f, order: i + 1 }));
      if (isAdmin) {
        await updateGlobal.mutateAsync(normalized);
      } else {
        await updateMy.mutateAsync(normalized);
      }
      setSaved(true);
      setTimeout(onClose, 600);
    } catch {
      setError("No se pudo guardar la configuración");
    }
  }

  async function handleReset() {
    if (!confirm("¿Volver a la configuración por defecto? Se perderán tus personalizaciones.")) return;
    await deleteMy.mutateAsync();
    onClose();
  }

  if (!open) return null;

  const saving = updateGlobal.isPending || updateMy.isPending;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-background rounded-lg shadow-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-background border-b px-5 py-3 flex items-center justify-between">
          <div>
            <h3 className="font-semibold">
              {isAdmin ? "Configurar encuesta (global)" : "Mi encuesta personalizada"}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isAdmin
                ? "Cambia los campos por defecto que verán todos los atletas."
                : hasPersonal
                ? "Tu encuesta personalizada. Solo afecta a tu check-in diario."
                : "Empezando desde la configuración por defecto. Guarda para personalizarla."}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground text-xl leading-none px-2"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3">
          {fields.length === 0 && (
            <p className="text-sm text-muted-foreground py-4 text-center">
              Sin campos. Añade uno para empezar.
            </p>
          )}
          {fields.map((f, i) => (
            <FieldRow
              key={i}
              field={f}
              index={i}
              total={fields.length}
              onChange={(u) => updateField(i, u)}
              onRemove={() => removeField(i)}
              onMove={(d) => moveField(i, d)}
            />
          ))}
          <Button variant="outline" size="sm" onClick={addField}>
            + Añadir campo
          </Button>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-background border-t px-5 py-3 flex flex-wrap items-center gap-2">
          {!isAdmin && hasPersonal && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={handleReset}
              disabled={deleteMy.isPending}
            >
              Resetear a por defecto
            </Button>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {saved && <p className="text-sm text-emerald-600">Guardado.</p>}
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancelar
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
