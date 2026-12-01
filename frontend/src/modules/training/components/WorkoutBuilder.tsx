/**
 * WorkoutBuilder — visual constructor for structured Garmin cycling workouts.
 *
 * Generates a WorkoutIn payload compatible with the POST /integrations/garmin-workouts
 * endpoint.  Each workout has:
 *   • Optional warmup phase
 *   • One or more interval blocks (N × work + optional recovery)
 *   • Optional cooldown phase
 *
 * Targets supported: no target, power zone (Z1–Z7), absolute watts range.
 */
import { useEffect, useState } from "react";
import { Plus, Trash2, ChevronDown, ChevronUp, Timer, Ruler, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { WorkoutIn, WorkoutPhase, IntervalBlock, WorkoutTarget, WorkoutTargetType } from "@/modules/integrations/types";

// ── Constants ──────────────────────────────────────────────────────────────────

const POWER_ZONES = [
  { value: 1, label: "Z1 – Recuperación activa", color: "bg-gray-200 text-gray-700" },
  { value: 2, label: "Z2 – Resistencia",          color: "bg-blue-100 text-blue-800" },
  { value: 3, label: "Z3 – Tempo",                color: "bg-green-100 text-green-800" },
  { value: 4, label: "Z4 – Umbral",               color: "bg-yellow-100 text-yellow-800" },
  { value: 5, label: "Z5 – VO2máx",               color: "bg-orange-100 text-orange-800" },
  { value: 6, label: "Z6 – Anaeróbico",           color: "bg-red-100 text-red-800" },
  { value: 7, label: "Z7 – Sprint",               color: "bg-purple-100 text-purple-800" },
];

const ZONE_COLORS: Record<number, string> = Object.fromEntries(
  POWER_ZONES.map((z) => [z.value, z.color])
);

// ── Helper: format seconds to "Xh Ym Zs" ──────────────────────────────────────

function fmtSec(s: number): string {
  if (s <= 0) return "0s";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h && `${h}h`, m && `${m}m`, sec && `${sec}s`].filter(Boolean).join(" ");
}

// ── Helper: estimate total workout duration ────────────────────────────────────

function estimateDuration(wo: WorkoutState): number {
  let total = 0;
  if (wo.hasWarmup && wo.warmup.duration_type === "time")
    total += wo.warmup.duration_seconds ?? 0;
  for (const blk of wo.intervals) {
    const reps = blk.repetitions;
    if (blk.work.duration_type === "time")
      total += reps * (blk.work.duration_seconds ?? 0);
    if (blk.recovery && blk.recovery.duration_type === "time")
      total += reps * (blk.recovery.duration_seconds ?? 0);
  }
  if (wo.hasCooldown && wo.cooldown.duration_type === "time")
    total += wo.cooldown.duration_seconds ?? 0;
  return total;
}

// ── Default objects ────────────────────────────────────────────────────────────

const defaultTarget = (): WorkoutTarget => ({ type: "no_target" });

const defaultPhase = (): WorkoutPhase => ({
  duration_type: "time",
  duration_seconds: 600,
  target: defaultTarget(),
});

const defaultBlock = (): IntervalBlock => ({
  repetitions: 5,
  work: { duration_type: "time", duration_seconds: 300, target: { type: "power_zone", zone: 5 } },
  recovery: { duration_type: "time", duration_seconds: 300, target: { type: "power_zone", zone: 1 } },
});

// ── Internal state shape ───────────────────────────────────────────────────────

interface WorkoutState {
  name: string;
  hasWarmup: boolean;
  warmup: WorkoutPhase;
  intervals: IntervalBlock[];
  hasCooldown: boolean;
  cooldown: WorkoutPhase;
}

function buildPayload(wo: WorkoutState): WorkoutIn {
  return {
    name: wo.name.trim(),
    warmup: wo.hasWarmup ? wo.warmup : undefined,
    intervals: wo.intervals,
    cooldown: wo.hasCooldown ? wo.cooldown : undefined,
  };
}

// ── Sub-component: target selector ────────────────────────────────────────────

function TargetSelector({
  target,
  onChange,
}: {
  target: WorkoutTarget;
  onChange: (t: WorkoutTarget) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5 flex-wrap">
        {(["no_target", "power_zone", "power_watts"] as WorkoutTargetType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange({ type: t })}
            className={`px-2 py-0.5 rounded text-xs border transition-colors ${
              target.type === t
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border hover:bg-accent"
            }`}
          >
            {t === "no_target" ? "Sin objetivo" : t === "power_zone" ? "Zona W" : "Vatios"}
          </button>
        ))}
      </div>

      {target.type === "power_zone" && (
        <div className="flex flex-wrap gap-1">
          {POWER_ZONES.map((z) => (
            <button
              key={z.value}
              type="button"
              onClick={() => onChange({ ...target, zone: z.value })}
              className={`px-2 py-0.5 rounded text-xs border transition-all ${
                target.zone === z.value
                  ? `${z.color} border-current font-semibold`
                  : "border-border hover:bg-accent"
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>
      )}

      {target.type === "power_watts" && (
        <div className="flex items-center gap-2">
          <div>
            <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Min W</Label>
            <Input
              type="number"
              min={0}
              max={3000}
              value={target.watts_low ?? ""}
              onChange={(e) => onChange({ ...target, watts_low: parseInt(e.target.value) || undefined })}
              className="h-7 text-sm w-20"
            />
          </div>
          <span className="mt-4 text-muted-foreground text-sm">–</span>
          <div>
            <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Max W</Label>
            <Input
              type="number"
              min={0}
              max={3000}
              value={target.watts_high ?? ""}
              onChange={(e) => onChange({ ...target, watts_high: parseInt(e.target.value) || undefined })}
              className="h-7 text-sm w-20"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sub-component: phase editor ────────────────────────────────────────────────

function PhaseEditor({
  label,
  phase,
  onChange,
}: {
  label: string;
  phase: WorkoutPhase;
  onChange: (p: WorkoutPhase) => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>

      {/* Duration type toggle */}
      <div className="flex gap-1.5">
        {(["time", "distance", "lap_button"] as const).map((dt) => (
          <button
            key={dt}
            type="button"
            onClick={() => onChange({ ...phase, duration_type: dt })}
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-xs border transition-colors ${
              phase.duration_type === dt
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border hover:bg-accent"
            }`}
          >
            {dt === "time" ? <Timer className="h-3 w-3" /> : dt === "distance" ? <Ruler className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
            {dt === "time" ? "Tiempo" : dt === "distance" ? "Distancia" : "Lap"}
          </button>
        ))}
      </div>

      {/* Duration value */}
      {phase.duration_type === "time" && (
        <div className="flex items-center gap-2">
          <div>
            <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Min</Label>
            <Input
              type="number"
              min={0}
              max={1440}
              value={Math.floor((phase.duration_seconds ?? 0) / 60)}
              onChange={(e) => {
                const mins = parseInt(e.target.value) || 0;
                const secs = (phase.duration_seconds ?? 0) % 60;
                onChange({ ...phase, duration_seconds: mins * 60 + secs });
              }}
              className="h-7 text-sm w-16"
            />
          </div>
          <div>
            <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Seg</Label>
            <Input
              type="number"
              min={0}
              max={59}
              value={(phase.duration_seconds ?? 0) % 60}
              onChange={(e) => {
                const secs = Math.min(59, parseInt(e.target.value) || 0);
                const mins = Math.floor((phase.duration_seconds ?? 0) / 60);
                onChange({ ...phase, duration_seconds: mins * 60 + secs });
              }}
              className="h-7 text-sm w-16"
            />
          </div>
          <div className="mt-4 text-xs text-muted-foreground">
            = {fmtSec(phase.duration_seconds ?? 0)}
          </div>
        </div>
      )}

      {phase.duration_type === "distance" && (
        <div>
          <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Metros</Label>
          <Input
            type="number"
            min={100}
            max={200000}
            step={100}
            value={phase.duration_meters ?? ""}
            onChange={(e) => onChange({ ...phase, duration_meters: parseInt(e.target.value) || undefined })}
            className="h-7 text-sm w-28"
          />
        </div>
      )}

      {/* Target */}
      <TargetSelector
        target={phase.target}
        onChange={(t) => onChange({ ...phase, target: t })}
      />
    </div>
  );
}

// ── Sub-component: interval block card ────────────────────────────────────────

function IntervalCard({
  block,
  index,
  onChange,
  onRemove,
  isOnly,
}: {
  block: IntervalBlock;
  index: number;
  onChange: (b: IntervalBlock) => void;
  onRemove: () => void;
  isOnly: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const [hasRecovery, setHasRecovery] = useState(block.recovery != null);

  const zone = block.work.target?.type === "power_zone" ? block.work.target.zone : null;
  const zoneColor = zone ? ZONE_COLORS[zone] : "bg-slate-100 text-slate-700";

  const summary = [
    `${block.repetitions}×`,
    block.work.duration_type === "time"
      ? fmtSec(block.work.duration_seconds ?? 0)
      : `${block.work.duration_meters ?? 0}m`,
    block.work.target.type === "power_zone" && zone
      ? `@ Z${zone}`
      : block.work.target.type === "power_watts"
      ? `@ ${block.work.target.watts_low ?? "?"}–${block.work.target.watts_high ?? "?"}W`
      : "",
    block.recovery
      ? `/ rec ${block.recovery.duration_type === "time" ? fmtSec(block.recovery.duration_seconds ?? 0) : `${block.recovery.duration_meters ?? 0}m`}`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2 cursor-pointer select-none"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">BLOQUE {index + 1}</span>
          {zone && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${zoneColor}`}>Z{zone}</span>
          )}
          <span className="text-xs text-muted-foreground truncate max-w-[200px]">{summary}</span>
        </div>
        <div className="flex items-center gap-1">
          {!isOnly && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
              className="p-1 rounded hover:bg-destructive/10 text-destructive"
              title="Eliminar bloque"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </div>
      </div>

      {/* Body */}
      {expanded && (
        <div className="px-3 pb-3 space-y-3 border-t pt-3">
          {/* Repetitions */}
          <div>
            <Label className="text-xs text-muted-foreground">Repeticiones</Label>
            <Input
              type="number"
              min={1}
              max={100}
              value={block.repetitions}
              onChange={(e) => onChange({ ...block, repetitions: parseInt(e.target.value) || 1 })}
              className="h-7 text-sm w-20 mt-1"
            />
          </div>

          {/* Work */}
          <PhaseEditor
            label="Trabajo"
            phase={block.work}
            onChange={(p) => onChange({ ...block, work: p })}
          />

          {/* Recovery toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHasRecovery((v) => {
                  const next = !v;
                  onChange({ ...block, recovery: next ? defaultPhase() : null });
                  return next;
                });
              }}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                hasRecovery
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {hasRecovery ? "Recuperación activa" : "+ Añadir recuperación"}
            </button>
          </div>

          {hasRecovery && block.recovery && (
            <PhaseEditor
              label="Recuperación"
              phase={block.recovery}
              onChange={(p) => onChange({ ...block, recovery: p })}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

interface WorkoutBuilderProps {
  onSubmit: (workout: WorkoutIn) => void;
  isLoading?: boolean;
  initialWorkout?: WorkoutIn | null;
  submitLabel?: string;
}

function toState(workout?: WorkoutIn | null): WorkoutState {
  return {
    name: workout?.name ?? "",
    hasWarmup: Boolean(workout?.warmup),
    warmup: workout?.warmup ?? { duration_type: "time", duration_seconds: 600, target: { type: "power_zone", zone: 2 } },
    intervals: workout?.intervals?.length ? workout.intervals : [defaultBlock()],
    hasCooldown: Boolean(workout?.cooldown),
    cooldown: workout?.cooldown ?? { duration_type: "time", duration_seconds: 600, target: { type: "power_zone", zone: 2 } },
  };
}

export default function WorkoutBuilder({ onSubmit, isLoading = false, initialWorkout = null, submitLabel }: WorkoutBuilderProps) {
  const [wo, setWo] = useState<WorkoutState>({
    ...toState(initialWorkout),
  });

  useEffect(() => {
    setWo(toState(initialWorkout));
  }, [initialWorkout]);

  const totalSeconds = estimateDuration(wo);

  function addBlock() {
    setWo((w) => ({ ...w, intervals: [...w.intervals, defaultBlock()] }));
  }

  function removeBlock(i: number) {
    setWo((w) => ({ ...w, intervals: w.intervals.filter((_, idx) => idx !== i) }));
  }

  function updateBlock(i: number, b: IntervalBlock) {
    setWo((w) => {
      const intervals = [...w.intervals];
      intervals[i] = b;
      return { ...w, intervals };
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!wo.name.trim()) return;
    onSubmit(buildPayload(wo));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Name */}
      <div>
        <Label htmlFor="wo-name">Nombre del entrenamiento</Label>
        <Input
          id="wo-name"
          placeholder="Ej: 5×5min VO2máx"
          value={wo.name}
          onChange={(e) => setWo((w) => ({ ...w, name: e.target.value }))}
          className="mt-1"
          required
        />
      </div>

      {/* Duration estimate */}
      {totalSeconds > 0 && (
        <div className="text-xs text-muted-foreground">
          Duración estimada: <span className="font-medium text-foreground">{fmtSec(totalSeconds)}</span>
        </div>
      )}

      {/* Warmup */}
      <Card className="border-dashed">
        <CardHeader className="pb-2 pt-3 px-3">
          <CardTitle className="text-sm flex items-center justify-between">
            Calentamiento (opcional)
            <button
              type="button"
              onClick={() => setWo((w) => ({ ...w, hasWarmup: !w.hasWarmup }))}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                wo.hasWarmup
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {wo.hasWarmup ? "Incluido" : "Omitido"}
            </button>
          </CardTitle>
        </CardHeader>
        {wo.hasWarmup && (
          <CardContent className="pt-0 px-3 pb-3">
            <PhaseEditor
              label="Calentamiento"
              phase={wo.warmup}
              onChange={(p) => setWo((w) => ({ ...w, warmup: p }))}
            />
          </CardContent>
        )}
      </Card>

      {/* Interval blocks */}
      <div className="space-y-2">
        <p className="text-sm font-medium">Bloques de intervalos</p>
        {wo.intervals.map((blk, i) => (
          <IntervalCard
            key={i}
            block={blk}
            index={i}
            onChange={(b) => updateBlock(i, b)}
            onRemove={() => removeBlock(i)}
            isOnly={wo.intervals.length === 1}
          />
        ))}
        <Button type="button" variant="outline" size="sm" onClick={addBlock} className="w-full">
          <Plus className="h-3.5 w-3.5 mr-1" />
          Añadir bloque
        </Button>
      </div>

      {/* Cooldown */}
      <Card className="border-dashed">
        <CardHeader className="pb-2 pt-3 px-3">
          <CardTitle className="text-sm flex items-center justify-between">
            Vuelta a la calma (opcional)
            <button
              type="button"
              onClick={() => setWo((w) => ({ ...w, hasCooldown: !w.hasCooldown }))}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                wo.hasCooldown
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {wo.hasCooldown ? "Incluida" : "Omitida"}
            </button>
          </CardTitle>
        </CardHeader>
        {wo.hasCooldown && (
          <CardContent className="pt-0 px-3 pb-3">
            <PhaseEditor
              label="Vuelta a la calma"
              phase={wo.cooldown}
              onChange={(p) => setWo((w) => ({ ...w, cooldown: p }))}
            />
          </CardContent>
        )}
      </Card>

      {/* Submit */}
      <Button type="submit" className="w-full" disabled={isLoading || !wo.name.trim()}>
        {isLoading ? "Guardando en Garmin…" : (submitLabel ?? "Crear entrenamiento en Garmin Connect")}
      </Button>
    </form>
  );
}
