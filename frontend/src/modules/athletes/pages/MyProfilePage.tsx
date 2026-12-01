import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import SectionHero from "@/shared/components/SectionHero";
import { IntegrationsSection } from "@/modules/integrations/pages/MyIntegrationsPage";
import { AiSettingsSection } from "@/modules/ai_chat/components/AiSettingsSection";
import { useTokenUsage } from "@/modules/ai_chat/hooks/useAiChat";
import { useChangePassword, useMyProfile, useUpdateMyProfile } from "../hooks/useAthletes";
import TrainingImportDialog from "../components/TrainingImportDialog";
import AthleteDocumentsSection from "../components/AthleteDocumentsSection";
import type { TrainingZone } from "../types";

type Tab = "personal" | "sport" | "documents" | "integrations" | "ai";

const TABS: { id: Tab; label: string }[] = [
  { id: "personal", label: "Datos personales" },
  { id: "sport", label: "Datos deportivos" },
  { id: "documents", label: "Documentos" },
  { id: "integrations", label: "Integraciones" },
  { id: "ai", label: "Acceso IA" },
];

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{label}</p>
      <p className="text-sm font-medium">{value}</p>
    </div>
  );
}

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("es-ES", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function ZonesList({ title, zones }: { title: string; zones: TrainingZone[] | null }) {
  if (!zones?.length) {
    return (
      <div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{title}</p>
        <p className="text-sm text-muted-foreground">Sin zonas definidas.</p>
      </div>
    );
  }
  return (
    <div>
      <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {zones.map((z) => (
          <span
            key={z.zone}
            className="rounded-md border border-border bg-muted/40 px-2 py-1 text-xs tabular-nums"
          >
            Z{z.zone}: {z.from_value}
            {z.to_value != null ? `–${z.to_value}` : "+"}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function MyProfilePage() {
  const { data: profile, isLoading, isError } = useMyProfile();
  const { data: tokenUsage } = useTokenUsage();
  const changePassword = useChangePassword();
  const updateProfile = useUpdateMyProfile();

  const [tab, setTab] = useState<Tab>("personal");

  const [ftpWatts, setFtpWatts] = useState("");
  const [cpWatts, setCpWatts] = useState("");
  const [frcJoules, setFrcJoules] = useState("");
  const [maxHr, setMaxHr] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState(false);

  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFtpWatts(profile.ftp_watts ? String(profile.ftp_watts) : "");
    setCpWatts(profile.cp_watts ? String(profile.cp_watts) : "");
    setFrcJoules(profile.frc_joules ? String(profile.frc_joules) : "");
    setMaxHr(profile.max_heart_rate ? String(profile.max_heart_rate) : "");
  }, [profile]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#import-history") return;
    setImportOpen(true);
  }, []);

  async function handleSavePerformance(e: FormEvent) {
    e.preventDefault();
    setProfileError("");
    setProfileSuccess(false);
    try {
      await updateProfile.mutateAsync({
        ftp_watts: ftpWatts.trim() ? Number(ftpWatts) : null,
        cp_watts: cpWatts.trim() ? Number(cpWatts) : null,
        frc_joules: frcJoules.trim() ? Number(frcJoules) : null,
        max_heart_rate: maxHr.trim() ? Number(maxHr) : null,
      });
      setProfileSuccess(true);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      if (Array.isArray(detail)) {
        setProfileError(detail[0]?.msg ?? "Error al guardar los datos deportivos");
      } else {
        setProfileError(typeof detail === "string" ? detail : "Error al guardar los datos deportivos");
      }
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwdError("");
    setPwdSuccess(false);
    try {
      await changePassword.mutateAsync({
        currentPassword: currentPwd,
        newPassword: newPwd,
        confirmPassword: confirmPwd,
      });
      setCurrentPwd("");
      setNewPwd("");
      setConfirmPwd("");
      setPwdSuccess(true);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      if (Array.isArray(detail)) {
        setPwdError(detail[0]?.msg ?? "Error updating password");
      } else {
        setPwdError(typeof detail === "string" ? detail : "Error updating password");
      }
    }
  }

  const aiUsed = tokenUsage?.used_today ?? 0;
  const aiLimit = tokenUsage?.daily_limit ?? profile?.ai_daily_token_limit ?? 100000;
  const aiPct = aiLimit > 0 ? Math.min(100, Math.round((aiUsed / aiLimit) * 100)) : 0;
  const aiEnabled = tokenUsage?.ai_enabled ?? profile?.ai_enabled ?? false;

  return (
    <div className="max-w-2xl space-y-6">
      <SectionHero
        badge="Profile"
        title="Mi perfil"
        description="Datos personales, umbrales deportivos, integraciones y acceso a la IA."
        chips={["Personal", "Deportivo", "Documentos", "Integraciones", "IA"]}
        actions={
          profile ? (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                Importar historico
              </Button>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                  profile.is_active ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"
                }`}
              >
                {profile.is_active ? "Active" : "Inactive"}
              </span>
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border/70 bg-background/80 p-1.5 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3 py-1.5 text-sm transition-colors ${
              tab === t.id
                ? "bg-primary text-primary-foreground font-medium shadow-sm"
                : "text-muted-foreground hover:bg-accent"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}

      {!isLoading && (isError || !profile) && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Your profile has not been set up yet. Contact your coach to get started.
            </p>
          </CardContent>
        </Card>
      )}

      {profile && tab === "personal" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {profile.first_name} {profile.last_name}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label="Email" value={profile.email} />
              <Field label="Teléfono" value={profile.phone} />
              <Field label="Fecha de nacimiento" value={formatDate(profile.birth_date)} />
              <Field label="Rol" value={profile.role} />
              {profile.bio && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Bio</p>
                  <p className="text-sm">{profile.bio}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cambiar contraseña</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="currentPwd">Contraseña actual</Label>
                  <Input
                    id="currentPwd"
                    type="password"
                    value={currentPwd}
                    onChange={(e) => { setCurrentPwd(e.target.value); setPwdSuccess(false); }}
                    required
                    autoComplete="current-password"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="newPwd">Nueva contraseña</Label>
                    <Input
                      id="newPwd"
                      type="password"
                      value={newPwd}
                      onChange={(e) => { setNewPwd(e.target.value); setPwdSuccess(false); }}
                      placeholder="Min. 8 characters"
                      minLength={8}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirmPwd">Confirmar</Label>
                    <Input
                      id="confirmPwd"
                      type="password"
                      value={confirmPwd}
                      onChange={(e) => { setConfirmPwd(e.target.value); setPwdSuccess(false); }}
                      placeholder="Repeat new password"
                      required
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                {pwdError && <p className="text-sm text-destructive">{pwdError}</p>}
                {pwdSuccess && <p className="text-sm text-green-600">Contraseña actualizada.</p>}
                <Button type="submit" size="sm" disabled={changePassword.isPending}>
                  {changePassword.isPending ? "Guardando…" : "Cambiar contraseña"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </>
      )}

      {profile && tab === "sport" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Umbrales y zonas</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSavePerformance} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="ftpWatts">FTP (vatios)</Label>
                  <Input
                    id="ftpWatts"
                    type="number"
                    min={100}
                    max={600}
                    value={ftpWatts}
                    onChange={(e) => { setFtpWatts(e.target.value); setProfileSuccess(false); }}
                    placeholder="Ej: 285"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cpWatts">CP (vatios)</Label>
                  <Input
                    id="cpWatts"
                    type="number"
                    min={50}
                    max={800}
                    value={cpWatts}
                    onChange={(e) => { setCpWatts(e.target.value); setProfileSuccess(false); }}
                    placeholder="Critical Power"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="frcJoules">FRC (julios)</Label>
                  <Input
                    id="frcJoules"
                    type="number"
                    min={0}
                    max={200000}
                    value={frcJoules}
                    onChange={(e) => { setFrcJoules(e.target.value); setProfileSuccess(false); }}
                    placeholder="Funcional reserve capacity"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="maxHr">FC máxima (ppm)</Label>
                  <Input
                    id="maxHr"
                    type="number"
                    min={100}
                    max={230}
                    value={maxHr}
                    onChange={(e) => { setMaxHr(e.target.value); setProfileSuccess(false); }}
                    placeholder="Ej: 188"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-border/60 pt-3">
                <ZonesList title="Zonas de potencia" zones={profile.power_zones} />
                <ZonesList title="Zonas de pulso" zones={profile.hr_zones} />
              </div>

              {profileError && <p className="text-sm text-destructive">{profileError}</p>}
              {profileSuccess && <p className="text-sm text-green-600">Datos deportivos actualizados.</p>}
              <Button type="submit" size="sm" disabled={updateProfile.isPending}>
                {updateProfile.isPending ? "Guardando…" : "Guardar datos deportivos"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {profile && tab === "documents" && <AthleteDocumentsSection />}

      {profile && tab === "integrations" && (
        <IntegrationsSection embedded />
      )}

      {profile && tab === "ai" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Acceso a la IA</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 px-3 py-2">
                <span className="text-sm">IA activada</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    aiEnabled ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {aiEnabled ? "Sí" : "No"}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Límite diario</span>
                <span className="font-medium tabular-nums">{aiLimit.toLocaleString("es-ES")} tokens</span>
              </div>
              <div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Consumo de hoy</span>
                  <span className="tabular-nums">
                    {aiUsed.toLocaleString("es-ES")} · {aiPct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${
                      aiPct >= 100 ? "bg-destructive" : aiPct >= 80 ? "bg-amber-500" : "bg-primary"
                    }`}
                    style={{ width: `${Math.min(100, aiPct)}%` }}
                  />
                </div>
              </div>
              {!aiEnabled && (
                <p className="text-sm text-muted-foreground">
                  Tu acceso a la IA está desactivado. Pide al administrador que lo active en tu perfil.
                </p>
              )}
              {aiEnabled && aiPct >= 100 && (
                <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  Has agotado tus tokens de IA de hoy. Se renueva mañana a las 00:00.
                </p>
              )}
            </CardContent>
          </Card>
          <div className="pt-2">
            <AiSettingsSection />
          </div>
        </>
      )}

      {profile && <TrainingImportDialog open={importOpen} onClose={() => setImportOpen(false)} />}
    </div>
  );
}
