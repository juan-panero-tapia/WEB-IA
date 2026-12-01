import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useAthlete, useUpdateTrainingMetrics } from "../hooks/useAthletes";
import type { TrainingZone } from "../types";
import {
  HR_ZONE_LABELS,
  POWER_ZONE_LABELS,
  buildHrZones,
  buildPowerZones,
} from "../trainingZones";

interface Props {
  open: boolean;
  onClose: () => void;
  userId: number;
  athleteName?: string;
}

function ZoneTable({
  title,
  unit,
  zones,
  labels,
  onChange,
}: {
  title: string;
  unit: string;
  zones: TrainingZone[];
  labels: string[];
  onChange: (zones: TrainingZone[]) => void;
}) {
  function update(index: number, patch: Partial<TrainingZone>) {
    onChange(zones.map((z, i) => (i === index ? { ...z, ...patch } : z)));
  }

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{title}</p>
      <div className="grid grid-cols-[1.4fr_0.8fr_0.8fr] gap-2 text-[10px] uppercase tracking-wide text-muted-foreground">
        <span>Zona</span>
        <span>Desde ({unit})</span>
        <span>Hasta ({unit})</span>
      </div>
      {zones.map((z, i) => (
        <div key={z.zone} className="grid grid-cols-[1.4fr_0.8fr_0.8fr] items-center gap-2">
          <span className="text-xs text-foreground">{labels[i] ?? `Z${z.zone}`}</span>
          <Input
            type="number"
            min={0}
            value={z.from_value}
            onChange={(e) => update(i, { from_value: Number(e.target.value) })}
            className="h-8 text-xs tabular-nums"
          />
          <Input
            type="number"
            min={0}
            placeholder="sin límite"
            value={z.to_value ?? ""}
            onChange={(e) =>
              update(i, { to_value: e.target.value === "" ? null : Number(e.target.value) })
            }
            className="h-8 text-xs tabular-nums"
          />
        </div>
      ))}
    </div>
  );
}

export default function TrainingMetricsDialog({ open, onClose, userId, athleteName }: Props) {
  const { data: profile, isLoading } = useAthlete(open ? userId : null);
  const updateMetrics = useUpdateTrainingMetrics();

  const [ftp, setFtp] = useState("");
  const [cp, setCp] = useState("");
  const [frcKj, setFrcKj] = useState("");
  const [maxHr, setMaxHr] = useState("");
  const [powerZones, setPowerZones] = useState<TrainingZone[]>([]);
  const [hrZones, setHrZones] = useState<TrainingZone[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !profile) return;
    setFtp(profile.ftp_watts != null ? String(profile.ftp_watts) : "");
    setCp(profile.cp_watts != null ? String(profile.cp_watts) : "");
    setFrcKj(profile.frc_joules != null ? String(Math.round(profile.frc_joules / 1000)) : "");
    setMaxHr(profile.max_heart_rate != null ? String(profile.max_heart_rate) : "");
    setPowerZones(
      profile.power_zones?.length ? profile.power_zones : buildPowerZones(profile.ftp_watts ?? 250)
    );
    setHrZones(
      profile.hr_zones?.length ? profile.hr_zones : buildHrZones(profile.max_heart_rate ?? 190)
    );
    setError("");
  }, [open, profile]);

  function recalcZones() {
    setPowerZones(buildPowerZones(Number(ftp) || 250));
    setHrZones(buildHrZones(Number(maxHr) || 190));
  }

  async function handleSave() {
    setError("");
    try {
      await updateMetrics.mutateAsync({
        userId,
        body: {
          ftp_watts: ftp.trim() ? Number(ftp) : null,
          cp_watts: cp.trim() ? Number(cp) : null,
          frc_joules: frcKj.trim() ? Math.round(Number(frcKj) * 1000) : null,
          max_heart_rate: maxHr.trim() ? Number(maxHr) : null,
          power_zones: powerZones,
          hr_zones: hrZones,
        },
      });
      onClose();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "No se pudieron guardar los datos.");
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-background p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Zonas y métricas</h2>
            <p className="text-sm text-muted-foreground">
              {athleteName ? `${athleteName} · ` : ""}FTP, CP, FRC, FC máxima y zonas de entrenamiento.
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        {isLoading ? (
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
            Cargando perfil…
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="ftp">FTP (W)</Label>
                <Input id="ftp" type="number" min={50} max={800} value={ftp} onChange={(e) => setFtp(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp">CP (W)</Label>
                <Input id="cp" type="number" min={50} max={800} value={cp} onChange={(e) => setCp(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="frc">FRC (kJ)</Label>
                <Input id="frc" type="number" min={0} value={frcKj} onChange={(e) => setFrcKj(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="maxhr">FC máx (ppm)</Label>
                <Input id="maxhr" type="number" min={100} max={230} value={maxHr} onChange={(e) => setMaxHr(e.target.value)} />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={recalcZones}>
                Recalcular zonas desde FTP y FC máx
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <ZoneTable
                title="Zonas de potencia"
                unit="W"
                zones={powerZones}
                labels={POWER_ZONE_LABELS}
                onChange={setPowerZones}
              />
              <ZoneTable
                title="Zonas de pulso"
                unit="ppm"
                zones={hrZones}
                labels={HR_ZONE_LABELS}
                onChange={setHrZones}
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
              <Button variant="ghost" onClick={onClose}>Cancelar</Button>
              <Button onClick={handleSave} disabled={updateMetrics.isPending}>
                {updateMetrics.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Guardar
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
