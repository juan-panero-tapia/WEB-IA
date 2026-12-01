import { FormEvent, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { useMyActivities } from "@/modules/integrations/hooks/useIntegrations";
import {
  useAthleteTrainingComments,
  useCreateTrainingComment,
  useDeleteTrainingComment,
  useMyTrainingComments,
} from "@/modules/wellness/hooks/useWellness";
import { useTrainingAthleteId, useTrainingReadOnly } from "@/modules/training/athleteContext";

const SENSATIONS = [
  { value: "muy_mal", label: "Muy mal" },
  { value: "mal", label: "Mal" },
  { value: "normal", label: "Normal" },
  { value: "bien", label: "Bien" },
  { value: "muy_bien", label: "Muy bien" },
] as const;

const SENSATION_IDLE = "border-border bg-background text-foreground hover:bg-accent/60";
const SENSATION_ACTIVE: Record<string, string> = {
  muy_mal: "bg-red-500 text-white border-red-500",
  mal: "bg-orange-500 text-white border-orange-500",
  normal: "bg-yellow-400 text-yellow-900 border-yellow-400",
  bien: "bg-green-500 text-white border-green-500",
  muy_bien: "bg-emerald-600 text-white border-emerald-600",
};
const SENSATION_BADGE: Record<string, string> = {
  muy_mal: "bg-red-100 text-red-700 border-red-200",
  mal: "bg-orange-100 text-orange-700 border-orange-200",
  normal: "bg-yellow-100 text-yellow-700 border-yellow-200",
  bien: "bg-green-100 text-green-700 border-green-200",
  muy_bien: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

function fmtShortDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

export default function TrainingCommentsWidget() {
  const athleteId = useTrainingAthleteId();
  const readOnly = useTrainingReadOnly();
  const { data: activitiesResp } = useMyActivities(1, 30);
  const ownComments = useMyTrainingComments(1, 15, !athleteId);
  const athleteComments = useAthleteTrainingComments(athleteId ?? 0, 1, 15, !!athleteId);
  const commentsResp = athleteId ? athleteComments.data : ownComments.data;
  const isLoading = athleteId ? athleteComments.isLoading : ownComments.isLoading;
  const create = useCreateTrainingComment();
  const del = useDeleteTrainingComment();

  const [showForm, setShowForm] = useState(false);
  const [activityId, setActivityId] = useState("");
  const [comment, setComment] = useState("");
  const [sensation, setSensation] = useState("normal");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await create.mutateAsync({
        activity_id: activityId ? parseInt(activityId, 10) : null,
        comment,
        sensation,
      });
      setComment(""); setActivityId(""); setSensation("normal"); setShowForm(false);
    } catch {
      setError("Error al guardar el comentario");
    }
  }

  const comments = commentsResp?.data ?? [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Comentarios de entrenamiento</CardTitle>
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
            <div className="space-y-1">
              <Label>Entrenamiento (opcional)</Label>
              <select
                value={activityId}
                onChange={(e) => setActivityId(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Sin actividad específica</option>
                {activitiesResp?.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {fmtShortDate(a.date)} — {a.name ?? "Actividad"}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Sensación</Label>
              <div className="flex flex-wrap gap-2">
                {SENSATIONS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setSensation(s.value)}
                    className={`rounded border px-3 py-1 text-xs font-medium transition-colors ${sensation === s.value ? SENSATION_ACTIVE[s.value] : SENSATION_IDLE}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label>Comentario *</Label>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
                rows={3}
                placeholder="¿Cómo fue el entrenamiento? ¿Qué notaste?"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="sm" disabled={create.isPending}>
              {create.isPending ? "Guardando…" : "Guardar comentario"}
            </Button>
          </form>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin comentarios aún. Añade el primero.</p>
        ) : (
          <div className="space-y-2.5">
            {comments.map((c) => (
              <div key={c.id} className="rounded-lg border p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${SENSATION_BADGE[c.sensation] ?? "bg-muted text-muted-foreground"}`}>
                      {SENSATIONS.find((s) => s.value === c.sensation)?.label ?? c.sensation}
                    </span>
                    {c.activity_name && (
                      <span className="text-xs text-muted-foreground">· {c.activity_name}</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {new Date(c.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </div>
                  {!readOnly && (
                  <button
                    onClick={() => del.mutate(c.id)}
                    disabled={del.isPending}
                    className="text-muted-foreground hover:text-destructive text-sm shrink-0 leading-none"
                  >×</button>
                  )}
                </div>
                <p className="text-sm leading-relaxed">{c.comment}</p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
