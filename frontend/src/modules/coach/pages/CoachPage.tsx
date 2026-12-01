import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { SlidersHorizontal, UserRound } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { AthleteDataTabs } from "@/modules/athletes/pages/AdminAthleteDashboardPage";
import TrainingMetricsDialog from "@/modules/athletes/components/TrainingMetricsDialog";
import { useMyProfile } from "@/modules/athletes/hooks/useAthletes";
import { useMyCoachAthletes } from "../hooks/useCoaches";

export default function CoachPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const { userId } = useParams<{ userId?: string }>();
  const { data: athletes, isLoading } = useMyCoachAthletes();
  const { data: myProfile } = useMyProfile();
  const [metricsOpen, setMetricsOpen] = useState(false);

  const myId = user?.id ?? null;
  const uid = userId ? Number(userId) : myId;
  const isOwn = uid != null && uid === myId;
  const selected = !isOwn && uid != null ? athletes?.find((a) => a.user_id === uid) ?? null : null;

  if (user?.role !== "coach" && user?.role !== "admin") return <Navigate to="/dashboard" replace />;

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Cargando atletas asignados…</p>;
  }

  const ownName = myProfile ? `${myProfile.first_name} ${myProfile.last_name}`.trim() : "Mi entrenamiento";
  const title = isOwn ? ownName || "Mi entrenamiento" : selected ? `${selected.first_name} ${selected.last_name}` : "Selecciona un atleta";
  const subtitle = isOwn ? user?.email : selected?.email;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">
            Vista entrenador
          </span>
          <h2 className="mt-2 text-2xl font-bold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Ver</span>
            <select
              value={uid ?? ""}
              onChange={(e) => {
                const value = e.target.value;
                if (!value) return;
                navigate(Number(value) === myId ? "/coach" : `/coach/${value}`);
              }}
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm shadow-sm"
            >
              <option value={myId ?? ""}>Mi entrenamiento</option>
              {(athletes ?? []).map((a) => (
                <option key={a.user_id} value={a.user_id}>
                  {a.first_name} {a.last_name} ({a.email})
                </option>
              ))}
            </select>
          </label>
          {uid != null && (
            <Button variant="outline" size="sm" onClick={() => setMetricsOpen(true)}>
              <SlidersHorizontal className="mr-1.5 h-4 w-4" />
              Zonas y métricas
            </Button>
          )}
        </div>
      </div>

      {!athletes?.length && (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          El administrador todavía no te ha asignado atletas. Puedes consultar tu propio entrenamiento
          y, cuando te asigne alguno, aparecerá en el selector.
        </div>
      )}

      {uid == null ? (
        <div className="rounded-2xl border border-border/70 bg-background/80 p-8 text-center shadow-sm">
          <UserRound className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">Selecciona qué quieres ver</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Elige “Mi entrenamiento” o un atleta asignado en el selector.
          </p>
        </div>
      ) : !isOwn && !selected ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Ese atleta no está asignado a tu cuenta. Elige otro de la lista.
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Solo lectura: puedes consultar entrenamiento, forma, sueño y seguimiento
            {isOwn ? " de tu propia cuenta." : " del atleta asignado."}
          </p>
          <AthleteDataTabs
            userId={uid}
            readOnly
            athleteName={isOwn ? ownName || "Mi entrenamiento" : `${selected!.first_name} ${selected!.last_name}`}
          />
        </>
      )}

      {metricsOpen && uid != null && (
        <TrainingMetricsDialog
          open={metricsOpen}
          onClose={() => setMetricsOpen(false)}
          userId={uid}
          athleteName={
            isOwn ? ownName || "Mi entrenamiento" : selected ? `${selected.first_name} ${selected.last_name}` : undefined
          }
        />
      )}
    </div>
  );
}
