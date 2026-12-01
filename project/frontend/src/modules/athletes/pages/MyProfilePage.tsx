import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import SectionHero from "@/shared/components/SectionHero";
import { IntegrationsSection } from "@/modules/integrations/pages/MyIntegrationsPage";
import { AiSettingsSection } from "@/modules/ai_chat/components/AiSettingsSection";
import { useChangePassword, useMyProfile, useUpdateMyProfile } from "../hooks/useAthletes";
import TrainingImportDialog from "../components/TrainingImportDialog";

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
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function MyProfilePage() {
  const { data: profile, isLoading, isError } = useMyProfile();
  const changePassword = useChangePassword();
  const updateProfile = useUpdateMyProfile();

  const [ftpWatts, setFtpWatts] = useState("");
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
      });
      setProfileSuccess(true);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      if (Array.isArray(detail)) {
        setProfileError(detail[0]?.msg ?? "Error al guardar FTP");
      } else {
        setProfileError(typeof detail === "string" ? detail : "Error al guardar FTP");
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

  return (
    <div className="max-w-2xl space-y-6">
      <SectionHero
        badge="Profile"
        title="Mi perfil"
        description="Actualiza FTP, seguridad, integraciones y configuracion de IA desde un espacio unificado."
        chips={["FTP", "Password", "Integraciones", "IA"]}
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

      {isLoading && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}

      {!isLoading && (isError || !profile) && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Your profile has not been set up yet. Contact your coach to get started.
            </p>
          </CardContent>
        </Card>
      )}

      {profile && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {profile.first_name} {profile.last_name}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label="Email" value={profile.email} />
              <Field label="Phone" value={profile.phone} />
              <Field label="Date of birth" value={formatDate(profile.birth_date)} />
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
              <CardTitle className="text-base">Rendimiento</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSavePerformance} className="space-y-4">
                <div className="space-y-2 max-w-xs">
                  <Label htmlFor="ftpWatts">FTP (vatios)</Label>
                  <Input
                    id="ftpWatts"
                    type="number"
                    min={100}
                    max={600}
                    step={1}
                    value={ftpWatts}
                    onChange={(e) => {
                      setFtpWatts(e.target.value);
                      setProfileSuccess(false);
                    }}
                    placeholder="Ej: 285"
                  />
                  <p className="text-xs text-muted-foreground">
                    Se usa como referencia para zonas y para crear entrenamientos con el Coach IA.
                  </p>
                </div>
                {profileError && <p className="text-sm text-destructive">{profileError}</p>}
                {profileSuccess && <p className="text-sm text-green-600">FTP actualizada correctamente.</p>}
                <Button type="submit" size="sm" disabled={updateProfile.isPending}>
                  {updateProfile.isPending ? "Guardando…" : "Guardar FTP"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Change Password</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="currentPwd">Current password</Label>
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
                <Label htmlFor="newPwd">New password</Label>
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
                <Label htmlFor="confirmPwd">Confirm new password</Label>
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
            {pwdSuccess && <p className="text-sm text-green-600">Password updated successfully.</p>}
            <Button type="submit" size="sm" disabled={changePassword.isPending}>
              {changePassword.isPending ? "Saving…" : "Update password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Integraciones inline (Garmin, Intervals.icu, sync, history) */}
      <div className="pt-2 border-t">
        <h3 className="text-lg font-semibold mb-4">Integraciones</h3>
        <IntegrationsSection embedded />
      </div>

      {/* Configuración de IA */}
      <div className="pt-2 border-t">
        <h3 className="text-lg font-semibold mb-4">Configuración de IA</h3>
        <AiSettingsSection />
      </div>

      {profile && <TrainingImportDialog open={importOpen} onClose={() => setImportOpen(false)} />}
    </div>
  );
}
