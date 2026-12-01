import { FormEvent, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useAdminCancelSync,
  useAdminDisconnectCredential,
  useAdminSaveGarmin,
  useAdminSaveInstagram,
  useAdminSaveIntervals,
  useAdminSyncConfig,
  useAdminVerifyCredential,
  useAthleteCredentials,
  useAthleteSyncJobs,
  useTriggerAthleteDirectSync,
  useUpdateSyncConfig,
} from "../hooks/useIntegrations";
import type { CredentialStatus, SyncJob } from "../types";

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ok: "bg-green-100 text-green-800",
    error: "bg-red-100 text-red-800",
    unchecked: "bg-muted text-muted-foreground",
  };
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${map[status] ?? map.unchecked}`}>
      {status === "ok" ? "Verified" : status === "error" ? "Error" : "Not verified"}
    </span>
  );
}

function SyncStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    completed: "bg-green-100 text-green-800",
    failed: "bg-red-100 text-red-800",
    running: "bg-blue-100 text-blue-800",
    pending: "bg-yellow-100 text-yellow-800",
    cancelled: "bg-muted text-muted-foreground",
  };
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${map[status] ?? "bg-muted text-muted-foreground"}`}>
      {status}
    </span>
  );
}

function formatTs(ts: string | null) {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

// ── Credential edit card ───────────────────────────────────────────────────────

function AdminCredentialCard({
  cred,
  userId,
}: {
  cred: CredentialStatus;
  userId: number;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [error, setError] = useState("");
  const disconnect = useAdminDisconnectCredential(userId);

  const saveGarmin = useAdminSaveGarmin(userId);
  const saveIntervals = useAdminSaveIntervals(userId);
  const saveInstagram = useAdminSaveInstagram(userId);
  const verifyGarmin = useAdminVerifyCredential(userId, "garmin");
  const verifyIntervals = useAdminVerifyCredential(userId, "intervals_icu");
  const verifyInstagram = useAdminVerifyCredential(userId, "instagram");

  const isGarmin = cred.service === "garmin";
  const isInstagram = cred.service === "instagram";
  const isIntervals = cred.service === "intervals_icu";
  const save = isGarmin ? saveGarmin : isInstagram ? saveInstagram : saveIntervals;
  const verify = isGarmin ? verifyGarmin : isInstagram ? verifyInstagram : verifyIntervals;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [athleteId, setAthleteId] = useState("");
  const [apiKey, setApiKey] = useState("");

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (isGarmin) {
        await (saveGarmin as ReturnType<typeof useAdminSaveGarmin>).mutateAsync({ email, password });
        setEmail(""); setPassword("");
      } else if (isInstagram) {
        await (saveInstagram as ReturnType<typeof useAdminSaveInstagram>).mutateAsync({ email, password });
        setEmail(""); setPassword("");
      } else {
        await (saveIntervals as ReturnType<typeof useAdminSaveIntervals>).mutateAsync({
          athlete_id: athleteId,
          api_key: apiKey,
        });
        setAthleteId(""); setApiKey("");
      }
      setEditing(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to save");
    }
  }

  async function handleVerify() {
    setError("");
    try {
      await verify.mutateAsync();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Verification failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold">
            {isGarmin ? "Garmin Connect" : isInstagram ? "Instagram" : "Intervals.icu"}
          </CardTitle>
          {cred.is_configured && <StatusBadge status={cred.verification_status} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!cred.is_configured && !editing && (
          <p className="text-sm text-muted-foreground">Not configured.</p>
        )}
        {cred.is_configured && !editing && (
          <div className="text-sm space-y-1">
            <p className="text-muted-foreground">Credentials stored securely.</p>
            {cred.verification_message && (
              <p className={cred.verification_status === "error" ? "text-destructive" : "text-muted-foreground"}>
                {cred.verification_message}
              </p>
            )}
            {cred.last_verified_at && (
              <p className="text-xs text-muted-foreground">Last verified: {formatTs(cred.last_verified_at)}</p>
            )}
          </div>
        )}

        {editing && (
          <form onSubmit={handleSave} className="space-y-3">
            {(isGarmin || isInstagram) ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor={`email-${userId}-${cred.service}`}>Email</Label>
                  <Input id={`email-${userId}-${cred.service}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`pwd-${userId}-${cred.service}`}>Password</Label>
                  <Input id={`pwd-${userId}-${cred.service}`} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <Label htmlFor={`aid-${userId}`}>Athlete ID</Label>
                  <Input id={`aid-${userId}`} value={athleteId} onChange={(e) => setAthleteId(e.target.value)} placeholder="i12345" required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`akey-${userId}`}>API Key</Label>
                  <Input id={`akey-${userId}`} type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} required />
                </div>
              </>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        )}

        {!editing && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {cred.is_configured ? "Update" : "Set up"}
            </Button>
            {cred.is_configured && (
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={handleVerify}>
                {verify.isPending ? "Verifying…" : "Verify"}
              </Button>
            )}
            {cred.is_configured && !confirmDisconnect && (
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDisconnect(true)}>
                Disconnect
              </Button>
            )}
            {confirmDisconnect && (
              <>
                <Button
                  variant="destructive" size="sm"
                  disabled={disconnect.isPending}
                  onClick={() => { disconnect.mutate(cred.service); setConfirmDisconnect(false); }}
                >
                  {disconnect.isPending ? "Removing…" : "Confirm disconnect"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(false)}>Cancel</Button>
              </>
            )}
          </div>
        )}
        {!editing && error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

// ── Admin sync job row ─────────────────────────────────────────────────────────

function AdminJobRow({ job, userId }: { job: SyncJob; userId: number }) {
  const cancel = useAdminCancelSync(userId);
  const isActive = job.status === "pending" || job.status === "running";

  return (
    <tr className="border-b last:border-0">
      <td className="py-2 pr-4 text-muted-foreground">{formatTs(job.created_at)}</td>
      <td className="py-2 pr-4">{job.service ?? "all"}</td>
      <td className="py-2 pr-4">
        <div className="flex items-center gap-2">
          <SyncStatusBadge status={job.status} />
          {isActive && (
            <button
              onClick={() => cancel.mutate(job.id)}
              disabled={cancel.isPending}
              className="text-[10px] text-muted-foreground hover:text-destructive disabled:opacity-40 underline-offset-2 hover:underline"
            >
              {cancel.isPending ? "…" : "Cancelar"}
            </button>
          )}
        </div>
      </td>
      <td className="py-2 pr-4 text-right">{job.records_synced > 0 ? job.records_synced : "—"}</td>
      <td className="py-2 text-muted-foreground text-xs max-w-[200px] truncate">{job.error_message ?? ""}</td>
    </tr>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function AdminAthleteIntegrationsPage() {
  const user = useAuthStore((s) => s.user);
  const { userId } = useParams<{ userId: string }>();
  const athleteId = userId ? parseInt(userId, 10) : null;

  const { data: creds } = useAthleteCredentials(athleteId ?? 0);
  const { data: config } = useAdminSyncConfig(athleteId ?? 0);
  const { data: jobs } = useAthleteSyncJobs(athleteId ?? 0);
  const triggerSync = useTriggerAthleteDirectSync(athleteId ?? 0);
  const updateConfig = useUpdateSyncConfig(athleteId ?? 0);

  const [syncError, setSyncError] = useState("");
  const [configEditing, setConfigEditing] = useState(false);
  const [maxPerHour, setMaxPerHour] = useState("");
  const [cooldown, setCooldown] = useState("");
  const [intervalsFrom, setIntervalsFrom] = useState("");
  const [garminFrom, setGarminFrom] = useState("");

  if (user?.role !== "admin") return <Navigate to="/dashboard" replace />;
  if (!athleteId) return <Navigate to="/athletes" replace />;

  const garmin = creds?.find((c) => c.service === "garmin") ?? {
    service: "garmin" as const, is_configured: false, verification_status: "unchecked" as const,
    verification_message: null, last_verified_at: null,
  };
  const intervals = creds?.find((c) => c.service === "intervals_icu") ?? {
    service: "intervals_icu" as const, is_configured: false, verification_status: "unchecked" as const,
    verification_message: null, last_verified_at: null,
  };
  const instagram = creds?.find((c) => c.service === "instagram") ?? {
    service: "instagram" as const, is_configured: false, verification_status: "unchecked" as const,
    verification_message: null, last_verified_at: null,
  };

  const anyConfigured = garmin.is_configured || intervals.is_configured;

  async function handleSync() {
    setSyncError("");
    try {
      await triggerSync.mutateAsync({ services: null });
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setSyncError(typeof detail === "string" ? detail : "Sync failed");
    }
  }

  function startEditConfig() {
    setMaxPerHour(String(config?.max_syncs_per_hour ?? 5));
    setCooldown(String(config?.cooldown_seconds ?? 300));
    setIntervalsFrom(config?.intervals_sync_from ?? "");
    setGarminFrom(config?.garmin_sync_from ?? "");
    setConfigEditing(true);
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    await updateConfig.mutateAsync({
      max_syncs_per_hour: parseInt(maxPerHour, 10) || undefined,
      cooldown_seconds: parseInt(cooldown, 10) || undefined,
      intervals_sync_from: intervalsFrom || null,
      garmin_sync_from: garminFrom || null,
    });
    setConfigEditing(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to={`/athletes/${athleteId}`}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back to athlete
          </Link>
        </Button>
        <h2 className="text-2xl font-bold">Integrations</h2>
      </div>

      {/* Credentials */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AdminCredentialCard cred={garmin} userId={athleteId} />
        <AdminCredentialCard cred={intervals} userId={athleteId} />
        <AdminCredentialCard cred={instagram} userId={athleteId} />
      </div>

      {/* Sync control */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sincronización manual</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Intervals.icu</p>
              <p>{formatTs(config?.last_intervals_sync_at ?? null)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Garmin</p>
              <p>{formatTs(config?.last_garmin_sync_at ?? null)}</p>
            </div>
          </div>
          {triggerSync.isPending && (
            <p className="text-sm text-blue-600">Sincronizando datos… esto puede tardar unos segundos.</p>
          )}
          {triggerSync.isSuccess && (
            <p className="text-sm text-green-600">
              Sincronización completada — {triggerSync.data?.records_synced ?? 0} registros importados.
            </p>
          )}
          {syncError && <p className="text-sm text-destructive">{syncError}</p>}
          <Button
            size="sm"
            disabled={!anyConfigured || triggerSync.isPending}
            onClick={handleSync}
          >
            {triggerSync.isPending ? "Sincronizando…" : "Sincronizar ahora"}
          </Button>
        </CardContent>
      </Card>

      {/* Rate limit config */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Rate Limit Config</CardTitle>
            {!configEditing && (
              <Button variant="outline" size="sm" onClick={startEditConfig}>Edit</Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!configEditing ? (
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Max syncs / hour</p>
                <p>{config?.max_syncs_per_hour ?? 5}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Cooldown (seconds)</p>
                <p>{config?.cooldown_seconds ?? 300}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Intervals sync from</p>
                <p>{config?.intervals_sync_from ?? "90 days ago (default)"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Garmin sync from</p>
                <p>{config?.garmin_sync_from ?? "30 days ago (default)"}</p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="mph">Max syncs / hour</Label>
                  <Input id="mph" type="number" min={1} max={60} value={maxPerHour} onChange={(e) => setMaxPerHour(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cd">Cooldown (seconds)</Label>
                  <Input id="cd" type="number" min={0} value={cooldown} onChange={(e) => setCooldown(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="if">Intervals sync from</Label>
                  <Input id="if" type="date" value={intervalsFrom} onChange={(e) => setIntervalsFrom(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gf">Garmin sync from</Label>
                  <Input id="gf" type="date" value={garminFrom} onChange={(e) => setGarminFrom(e.target.value)} />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={updateConfig.isPending}>
                  {updateConfig.isPending ? "Saving…" : "Save"}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setConfigEditing(false)}>Cancel</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Sync history */}
      {jobs && jobs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sync History</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                  <th className="pb-2 pr-4 font-medium">Started</th>
                  <th className="pb-2 pr-4 font-medium">Service</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 pr-4 text-right font-medium">Records</th>
                  <th className="pb-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job: SyncJob) => (
                  <AdminJobRow key={job.id} job={job} userId={athleteId} />
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
