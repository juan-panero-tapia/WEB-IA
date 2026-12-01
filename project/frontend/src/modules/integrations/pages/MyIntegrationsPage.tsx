import { FormEvent, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useCancelSync,
  useCompleteGarminMfa,
  useDisconnectCredential,
  useMyCredentials,
  useMySyncConfig,
  useMySyncJobs,
  useSaveGarminCredentials,
  useSaveInstagramCredentials,
  useSaveIntervalsCredentials,
  useSaveTrainingPeaksCredentials,
  useTriggerSync,
  useVerifyCredential,
  useVerifyGarmin,
} from "../hooks/useIntegrations";
import type { CredentialStatus, SyncJob } from "../types";

// ── Shared helpers ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ok: "bg-green-100 text-green-800",
    error: "bg-red-100 text-red-800",
    unchecked: "bg-muted text-muted-foreground",
  };
  const label: Record<string, string> = { ok: "Verified", error: "Error", unchecked: "Not verified" };
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${map[status] ?? map.unchecked}`}>
      {label[status] ?? status}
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
  return new Date(ts).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

// ── Garmin credentials card ────────────────────────────────────────────────────

function GarminCard({ cred }: { cred: CredentialStatus }) {
  const [editing, setEditing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  // MFA state
  const [mfaSessionId, setMfaSessionId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");

  const save = useSaveGarminCredentials();
  const verify = useVerifyGarmin();
  const completeMfa = useCompleteGarminMfa();
  const disconnect = useDisconnectCredential();

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await save.mutateAsync({ email, password });
      setEmail("");
      setPassword("");
      setEditing(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to save credentials");
    }
  }

  async function handleVerify() {
    setError("");
    try {
      const result = await verify.mutateAsync();
      if ("mfa_required" in result && result.mfa_required) {
        setMfaSessionId(result.session_id);
        setMfaCode("");
      }
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError((typeof detail === "string" && detail !== "") ? detail : "Verification failed");
    }
  }

  async function handleMfaSubmit(e: FormEvent) {
    e.preventDefault();
    if (!mfaSessionId) return;
    setError("");
    try {
      await completeMfa.mutateAsync({ session_id: mfaSessionId, code: mfaCode });
      setMfaSessionId(null);
      setMfaCode("");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "MFA verification failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Garmin Connect</CardTitle>
          {cred.is_configured && <StatusBadge status={cred.verification_status} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!cred.is_configured && !editing && (
          <p className="text-sm text-muted-foreground">No credentials configured.</p>
        )}
        {cred.is_configured && !editing && !mfaSessionId && (
          <div className="space-y-1 text-sm">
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
            <div className="space-y-1">
              <Label htmlFor="g-email">Garmin email</Label>
              <Input
                id="g-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                required
                autoComplete="email"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="g-password">Garmin password</Label>
              <Input
                id="g-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your Garmin Connect password"
                required
                autoComplete="current-password"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {/* MFA challenge dialog */}
        {mfaSessionId && (
          <form onSubmit={handleMfaSubmit} className="space-y-3 rounded border p-3 bg-muted/40">
            <p className="text-sm font-medium">Two-factor authentication required</p>
            <p className="text-xs text-muted-foreground">
              Enter the code from your authenticator app or the one sent to your email/phone.
            </p>
            <div className="space-y-1">
              <Label htmlFor="g-mfa">Authentication code</Label>
              <Input
                id="g-mfa"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
                required
                autoFocus
                autoComplete="one-time-code"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={completeMfa.isPending}>
                {completeMfa.isPending ? "Verifying…" : "Submit code"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => { setMfaSessionId(null); setMfaCode(""); setError(""); }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}

        {!editing && !mfaSessionId && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {cred.is_configured ? "Update credentials" : "Set up"}
            </Button>
            {cred.is_configured && (
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={handleVerify}>
                {verify.isPending ? "Verifying…" : "Verify connection"}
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
                  onClick={() => { disconnect.mutate("garmin"); setConfirmDisconnect(false); }}
                >
                  {disconnect.isPending ? "Removing…" : "Confirm disconnect"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(false)}>Cancel</Button>
              </>
            )}
          </div>
        )}
        {!editing && !mfaSessionId && error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

// ── Intervals.icu credentials card ────────────────────────────────────────────

function IntervalsCard({ cred }: { cred: CredentialStatus }) {
  const [editing, setEditing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [athleteId, setAthleteId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState("");

  const save = useSaveIntervalsCredentials();
  const verify = useVerifyCredential("intervals_icu");
  const disconnect = useDisconnectCredential();

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await save.mutateAsync({ athlete_id: athleteId, api_key: apiKey });
      setAthleteId("");
      setApiKey("");
      setEditing(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to save credentials");
    }
  }

  async function handleVerify() {
    setError("");
    try {
      await verify.mutateAsync();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError((typeof detail === "string" && detail !== "") ? detail : "Verification failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Intervals.icu</CardTitle>
          {cred.is_configured && <StatusBadge status={cred.verification_status} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!cred.is_configured && !editing && (
          <p className="text-sm text-muted-foreground">No credentials configured.</p>
        )}
        {cred.is_configured && !editing && (
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">API key stored securely.</p>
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
            <div className="space-y-1">
              <Label htmlFor="i-id">Athlete ID</Label>
              <Input
                id="i-id"
                value={athleteId}
                onChange={(e) => setAthleteId(e.target.value)}
                placeholder="i12345"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="i-key">API key</Label>
              <Input
                id="i-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Found in Settings → API Access"
                required
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {!editing && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {cred.is_configured ? "Update credentials" : "Set up"}
            </Button>
            {cred.is_configured && (
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={handleVerify}>
                {verify.isPending ? "Verifying…" : "Verify connection"}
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
                  onClick={() => { disconnect.mutate("intervals_icu"); setConfirmDisconnect(false); }}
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

// ── Sync job row ───────────────────────────────────────────────────────────────

// ── Instagram credentials card ────────────────────────────────────────────────

function InstagramCard({ cred }: { cred: CredentialStatus }) {
  const [editing, setEditing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const save = useSaveInstagramCredentials();
  const verify = useVerifyCredential("instagram");
  const disconnect = useDisconnectCredential();

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await save.mutateAsync({ email, password });
      setEmail("");
      setPassword("");
      setEditing(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to save credentials");
    }
  }

  async function handleVerify() {
    setError("");
    try {
      await verify.mutateAsync();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError((typeof detail === "string" && detail !== "") ? detail : "Verification failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Instagram</CardTitle>
          {cred.is_configured && <StatusBadge status={cred.verification_status} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!cred.is_configured && !editing && (
          <p className="text-sm text-muted-foreground">No credentials configured.</p>
        )}
        {cred.is_configured && !editing && (
          <div className="space-y-1 text-sm">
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
            <div className="space-y-1">
              <Label htmlFor="ig-email">Instagram email</Label>
              <Input
                id="ig-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                required
                autoComplete="email"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ig-password">Instagram password</Label>
              <Input
                id="ig-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your Instagram password"
                required
                autoComplete="current-password"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {!editing && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {cred.is_configured ? "Update credentials" : "Set up"}
            </Button>
            {cred.is_configured && (
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={handleVerify}>
                {verify.isPending ? "Verifying…" : "Verify connection"}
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
                  onClick={() => { disconnect.mutate("instagram"); setConfirmDisconnect(false); }}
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

function TrainingPeaksCard({ cred }: { cred: CredentialStatus }) {
  const [editing, setEditing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const save = useSaveTrainingPeaksCredentials();
  const disconnect = useDisconnectCredential();

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await save.mutateAsync({ username, password });
      setUsername("");
      setPassword("");
      setEditing(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to save credentials");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">TrainingPeaks</CardTitle>
          {cred.is_configured && <StatusBadge status={cred.verification_status} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!cred.is_configured && !editing && (
          <p className="text-sm text-muted-foreground">No credentials configured.</p>
        )}
        {cred.is_configured && !editing && (
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">Credentials stored securely.</p>
            <p className="text-xs text-muted-foreground">
              Se usarán para leer el detalle de tus entrenos de TrainingPeaks.
            </p>
            {cred.verification_message && (
              <p className={cred.verification_status === "error" ? "text-destructive" : "text-muted-foreground"}>
                {cred.verification_message}
              </p>
            )}
          </div>
        )}

        {editing && (
          <form onSubmit={handleSave} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="tp-username">TrainingPeaks email o usuario</Label>
              <Input
                id="tp-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="tu@email.com"
                required
                autoComplete="username"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tp-password">TrainingPeaks password</Label>
              <Input
                id="tp-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tu contraseña de TrainingPeaks"
                required
                autoComplete="current-password"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {!editing && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {cred.is_configured ? "Update credentials" : "Set up"}
            </Button>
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
                  onClick={() => { disconnect.mutate("trainingpeaks"); setConfirmDisconnect(false); }}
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

function JobRow({ job }: { job: SyncJob }) {
  const cancel = useCancelSync();
  const isActive = job.status === "pending" || job.status === "running";

  return (
    <tr className="border-b last:border-0 text-sm">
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
      <td className="py-2 text-muted-foreground text-xs max-w-[200px] truncate">
        {job.error_message ?? ""}
      </td>
    </tr>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

interface IntegrationsSectionProps {
  /** Render without the top-level page heading (used when embedded in profile). */
  embedded?: boolean;
}

export function IntegrationsSection({ embedded = false }: IntegrationsSectionProps = {}) {
  const { data: creds, isLoading: credsLoading } = useMyCredentials();
  const { data: config } = useMySyncConfig();
  const { data: jobs } = useMySyncJobs();

  const triggerSync = useTriggerSync();
  const [syncError, setSyncError] = useState("");

  const garmin = creds?.find((c) => c.service === "garmin") ?? {
    service: "garmin" as const,
    is_configured: false,
    verification_status: "unchecked" as const,
    verification_message: null,
    last_verified_at: null,
  };
  const intervals = creds?.find((c) => c.service === "intervals_icu") ?? {
    service: "intervals_icu" as const,
    is_configured: false,
    verification_status: "unchecked" as const,
    verification_message: null,
    last_verified_at: null,
  };
  const instagram = creds?.find((c) => c.service === "instagram") ?? {
    service: "instagram" as const,
    is_configured: false,
    verification_status: "unchecked" as const,
    verification_message: null,
    last_verified_at: null,
  };
  const trainingpeaks = creds?.find((c) => c.service === "trainingpeaks") ?? {
    service: "trainingpeaks" as const,
    is_configured: false,
    verification_status: "unchecked" as const,
    verification_message: null,
    last_verified_at: null,
  };

  const hasRunningJob = jobs?.some((j) => j.status === "pending" || j.status === "running") ?? false;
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

  if (credsLoading) {
    return (
      <div className="space-y-4">
        {!embedded && <h2 className="text-2xl font-bold">Integraciones</h2>}
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!embedded && <h2 className="text-2xl font-bold">Integraciones</h2>}

      {/* Credential cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <GarminCard cred={garmin} />
        <IntervalsCard cred={intervals} />
        <InstagramCard cred={instagram} />
        <TrainingPeaksCard cred={trainingpeaks} />
      </div>

      {/* Sync control */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sync Data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Intervals.icu last sync</p>
              <p>{formatTs(config?.last_intervals_sync_at ?? null)}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Garmin last sync</p>
              <p>{formatTs(config?.last_garmin_sync_at ?? null)}</p>
            </div>
          </div>
          {config && (
            <p className="text-xs text-muted-foreground">
              Rate limit: {config.max_syncs_per_hour} syncs/hour · {config.cooldown_seconds}s cooldown
            </p>
          )}
          {syncError && <p className="text-sm text-destructive">{syncError}</p>}
          <Button
            size="sm"
            disabled={!anyConfigured || triggerSync.isPending || hasRunningJob}
            onClick={handleSync}
          >
            {hasRunningJob ? "Sync in progress…" : triggerSync.isPending ? "Queuing…" : "Sync Now"}
          </Button>
          {!anyConfigured && (
            <p className="text-xs text-muted-foreground">Configure at least one integration above to sync.</p>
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
                {jobs.map((job) => (
                  <JobRow key={job.id} job={job} />
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Data summary */}
      {(config?.last_intervals_sync_at || config?.last_garmin_sync_at) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Synced Data</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Data is synced incrementally — each sync picks up only new records since the last run.
              View your activities and wellness data in the respective modules as they become available.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function MyIntegrationsPage() {
  return <IntegrationsSection />;
}
