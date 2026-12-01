import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import {
  useTrainingPeaksAuthorize,
  useTrainingPeaksDisconnect,
  useTrainingPeaksStatus,
  useTrainingPeaksSync,
} from "../hooks/useTrainingPeaks";

function fmtTs(ts: string | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function errorMessage(err: unknown, fallback: string): string {
  const shaped = err as { response?: { data?: { detail?: string } }; message?: string };
  return shaped?.response?.data?.detail ?? shaped?.message ?? fallback;
}

function EstadoBadge({ tone, children }: { tone: "ok" | "off" | "warn"; children: string }) {
  const styles = {
    ok: "bg-green-100 text-green-800",
    off: "bg-muted text-muted-foreground",
    warn: "bg-amber-100 text-amber-800",
  };
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${styles[tone]}`}>
      {children}
    </span>
  );
}

export default function TrainingPeaksCard() {
  const [searchParams] = useSearchParams();
  const { data: status, isLoading } = useTrainingPeaksStatus();
  const authorize = useTrainingPeaksAuthorize();
  const sync = useTrainingPeaksSync();
  const disconnect = useTrainingPeaksDisconnect();

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const tpParam = searchParams.get("tp");

  async function handleConnect() {
    setError("");
    setNotice("");
    try {
      const url = await authorize.mutateAsync();
      window.location.assign(url);
    } catch (err) {
      setError(errorMessage(err, "No se pudo iniciar la conexión con TrainingPeaks"));
    }
  }

  async function handleSync() {
    setError("");
    setNotice("");
    try {
      const result = await sync.mutateAsync({ daysBack: 30, daysAhead: 30 });
      setNotice(
        `Sincronizado: ${result.planned} planificados, ${result.completed} completados (${result.updated} actualizados).`
      );
    } catch (err) {
      setError(errorMessage(err, "Error al sincronizar TrainingPeaks"));
    }
  }

  async function handleDisconnect() {
    setError("");
    setNotice("");
    try {
      await disconnect.mutateAsync(null);
      setConfirmDisconnect(false);
    } catch (err) {
      setError(errorMessage(err, "No se pudo desconectar TrainingPeaks"));
    }
  }

  const configured = !!status?.configured;
  const connected = !!status?.connected;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">TrainingPeaks</CardTitle>
          {!isLoading && (
            <EstadoBadge tone={!configured ? "warn" : connected ? "ok" : "off"}>
              {!configured ? "No configurado" : connected ? "Conectado" : "Desconectado"}
            </EstadoBadge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Cargando…</p>}

        {tpParam === "ok" && (
          <p className="rounded border border-green-200 bg-green-50 px-2 py-1.5 text-sm text-green-800">
            TrainingPeaks conectado correctamente.
          </p>
        )}
        {tpParam === "error" && (
          <p className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-sm text-red-800">
            No se pudo completar la conexión con TrainingPeaks.
          </p>
        )}

        {!isLoading && !configured && (
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">
              La integración todavía no está activa en el servidor: faltan
              <span className="font-medium text-foreground"> TP_CLIENT_ID </span>
              y
              <span className="font-medium text-foreground"> TP_CLIENT_SECRET</span>.
            </p>
            <p className="text-xs text-muted-foreground">
              Cuando el administrador añada las credenciales de la app de TrainingPeaks,
              el botón «Conectar» se habilitará automáticamente.
            </p>
          </div>
        )}

        {!isLoading && configured && !connected && (
          <p className="text-sm text-muted-foreground">
            Autoriza tu cuenta de TrainingPeaks para importar entrenamientos planificados
            y completados al calendario.
          </p>
        )}

        {connected && (
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">Cuenta autorizada mediante OAuth2.</p>
            <p className="text-xs text-muted-foreground">
              Última sincronización: {fmtTs(status?.last_sync ?? null)}
            </p>
            <p className="text-xs text-muted-foreground">
              Token caduca: {fmtTs(status?.expires_at ?? null)}
            </p>
          </div>
        )}

        {notice && <p className="text-sm text-green-700">{notice}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            disabled={!configured || authorize.isPending || connected}
            title={!configured ? "Faltan TP_CLIENT_ID y TP_CLIENT_SECRET en el servidor" : undefined}
            onClick={handleConnect}
          >
            {authorize.isPending ? "Abriendo…" : connected ? "Conectado" : "Conectar"}
          </Button>

          {connected && (
            <Button size="sm" disabled={sync.isPending} onClick={handleSync}>
              {sync.isPending ? "Sincronizando…" : "Sincronizar"}
            </Button>
          )}

          {connected && !confirmDisconnect && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setConfirmDisconnect(true)}
            >
              Desconectar
            </Button>
          )}
          {connected && confirmDisconnect && (
            <>
              <Button
                variant="destructive"
                size="sm"
                disabled={disconnect.isPending}
                onClick={handleDisconnect}
              >
                {disconnect.isPending ? "Desconectando…" : "Confirmar"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(false)}>
                Cancelar
              </Button>
            </>
          )}
        </div>

        {!configured && (
          <p className="text-xs text-muted-foreground">
            «Conectar» está deshabilitado hasta que la app tenga credenciales OAuth.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
