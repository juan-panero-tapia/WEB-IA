import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import type { TrainingZone } from "../types";
import {
  HR_ZONE_LABELS,
  POWER_ZONE_LABELS,
  buildHrZones,
  buildPowerZones,
} from "../trainingZones";

function ZoneEditor({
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
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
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
            onChange={(e) => update(i, { to_value: e.target.value === "" ? null : Number(e.target.value) })}
            className="h-8 text-xs tabular-nums"
          />
        </div>
      ))}
    </div>
  );
}
import {
  useAthlete,
  useAthleteFullProfile,
  useAthletePermissions,
  useCreateAthlete,
  useDeleteAthlete,
  useResetAthletePassword,
  useSetAthleteActive,
  useSetPermissions,
  useUpdateAthlete,
} from "../hooks/useAthletes";

export default function AthleteFormPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const { userId } = useParams<{ userId: string }>();
  const athleteId = userId ? parseInt(userId, 10) : null;
  const isEdit = athleteId !== null;

  // Form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [ftpWatts, setFtpWatts] = useState("");
  const [cpWatts, setCpWatts] = useState("");
  const [frcJoules, setFrcJoules] = useState("");
  const [maxHr, setMaxHr] = useState("");
  const [powerZones, setPowerZones] = useState<TrainingZone[]>([]);
  const [hrZones, setHrZones] = useState<TrainingZone[]>([]);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiLimit, setAiLimit] = useState("100000");
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset password state
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState(false);

  // Delete confirmation state
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Queries — all called unconditionally (enabled flag handles create mode)
  const { data: athlete } = useAthlete(athleteId);
  const { data: fullProfile } = useAthleteFullProfile(athleteId);
  const { data: permissions } = useAthletePermissions(athleteId);

  // Mutations
  const createAthlete = useCreateAthlete();
  const updateAthlete = useUpdateAthlete();
  const setActive = useSetAthleteActive();
  const setPermissions = useSetPermissions();
  const resetPassword = useResetAthletePassword();
  const deleteAthlete = useDeleteAthlete();

  // Populate form when editing
  useEffect(() => {
    if (athlete) {
      setEmail(athlete.email ?? "");
      setFirstName(athlete.first_name);
      setLastName(athlete.last_name);
      setBirthDate(athlete.birth_date ?? "");
      setPhone(athlete.phone ?? "");
      setBio(athlete.bio ?? "");
      setFtpWatts(athlete.ftp_watts ? String(athlete.ftp_watts) : "");
      setCpWatts(athlete.cp_watts ? String(athlete.cp_watts) : "");
      setFrcJoules(athlete.frc_joules ? String(athlete.frc_joules) : "");
      setMaxHr(athlete.max_heart_rate ? String(athlete.max_heart_rate) : "");
      setPowerZones(
        athlete.power_zones?.length ? athlete.power_zones : buildPowerZones(athlete.ftp_watts ?? 250)
      );
      setHrZones(
        athlete.hr_zones?.length ? athlete.hr_zones : buildHrZones(athlete.max_heart_rate ?? 190)
      );
      setAiEnabled(Boolean(athlete.ai_enabled));
      setAiLimit(String(athlete.ai_daily_token_limit ?? 100000));
    }
  }, [athlete]);

  // Role guard — after all hooks
  if (user?.role !== "admin") return <Navigate to="/dashboard" replace />;

  function recalcZones() {
    setPowerZones(buildPowerZones(Number(ftpWatts) || 250));
    setHrZones(buildHrZones(Number(maxHr) || 190));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      if (isEdit && athleteId !== null) {
        await updateAthlete.mutateAsync({
          userId: athleteId,
            body: {
              email: email.trim() || undefined,
              first_name: firstName,
              last_name: lastName,
              birth_date: birthDate || null,
              phone: phone || null,
              bio: bio || null,
              ftp_watts: ftpWatts.trim() ? Number(ftpWatts) : null,
              cp_watts: cpWatts.trim() ? Number(cpWatts) : null,
              frc_joules: frcJoules.trim() ? Number(frcJoules) : null,
              max_heart_rate: maxHr.trim() ? Number(maxHr) : null,
              ai_enabled: aiEnabled,
              ai_daily_token_limit: aiLimit.trim() ? Number(aiLimit) : 100000,
            },
          });
      } else {
        await createAthlete.mutateAsync({
          email,
          password,
          first_name: firstName,
          last_name: lastName,
          birth_date: birthDate || null,
          phone: phone || null,
          ftp_watts: ftpWatts.trim() ? Number(ftpWatts) : null,
        });
      }
      navigate("/athletes");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        "Something went wrong";
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive() {
    if (athlete && athleteId !== null) {
      await setActive.mutateAsync({ userId: athleteId, isActive: !athlete.is_active });
      navigate("/athletes");
    }
  }

  async function handlePermissionToggle(key: string, current: boolean) {
    if (permissions && athleteId !== null) {
      await setPermissions.mutateAsync({
        userId: athleteId,
        features: { ...permissions.features, [key]: !current },
      });
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!athleteId) return;
    setPwdError("");
    setPwdSuccess(false);
    try {
      await resetPassword.mutateAsync({ userId: athleteId, newPassword: newPwd, confirmPassword: confirmPwd });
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

  async function handleDelete() {
    if (!athleteId) return;
    await deleteAthlete.mutateAsync(athleteId);
    navigate("/athletes");
  }

  async function handleSaveSport(e: FormEvent) {
    e.preventDefault();
    if (!athleteId) return;
    setError("");
    try {
      await updateAthlete.mutateAsync({
        userId: athleteId,
        body: {
          ftp_watts: ftpWatts.trim() ? Number(ftpWatts) : null,
          cp_watts: cpWatts.trim() ? Number(cpWatts) : null,
          frc_joules: frcJoules.trim() ? Number(frcJoules) : null,
          max_heart_rate: maxHr.trim() ? Number(maxHr) : null,
          power_zones: powerZones,
          hr_zones: hrZones,
        },
      });
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al guardar los datos deportivos");
    }
  }

  async function handleSaveAi(e: FormEvent) {
    e.preventDefault();
    if (!athleteId) return;
    setError("");
    try {
      await updateAthlete.mutateAsync({
        userId: athleteId,
        body: {
          ai_enabled: aiEnabled,
          ai_daily_token_limit: aiLimit.trim() ? Number(aiLimit) : 100000,
        },
      });
      setSavedMsg("Acceso IA guardado");
      setTimeout(() => setSavedMsg(""), 4000);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al guardar el acceso a la IA");
    }
  }

  async function handleSaveAll() {
    if (!isEdit || athleteId === null) return;
    setError("");
    setSaving(true);
    try {
      await updateAthlete.mutateAsync({
        userId: athleteId,
        body: {
          email: email.trim() || undefined,
          first_name: firstName,
          last_name: lastName,
          birth_date: birthDate || null,
          phone: phone || null,
          bio: bio || null,
          ftp_watts: ftpWatts.trim() ? Number(ftpWatts) : null,
          cp_watts: cpWatts.trim() ? Number(cpWatts) : null,
          frc_joules: frcJoules.trim() ? Number(frcJoules) : null,
          max_heart_rate: maxHr.trim() ? Number(maxHr) : null,
          power_zones: powerZones,
          hr_zones: hrZones,
          ai_enabled: aiEnabled,
          ai_daily_token_limit: aiLimit.trim() ? Number(aiLimit) : 100000,
        },
      });
      setSavedMsg("Todo guardado");
      setTimeout(() => setSavedMsg(""), 4000);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "No se pudo guardar todo");
    } finally {
      setSaving(false);
    }
  }

  const pageTitle = isEdit
    ? athlete
      ? `${athlete.first_name} ${athlete.last_name}`
      : "Edit Athlete"
    : "New Athlete";

  return (
    <div className="max-w-2xl space-y-6">
      {savedMsg && (
        <div className="rounded-xl border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
          {savedMsg}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <SectionHero
        badge="Athlete Admin"
        title={pageTitle}
        description={isEdit ? "Edita datos, permisos, seguridad e integraciones del atleta desde una sola vista." : "Crea un nuevo atleta y deja preparada su configuracion inicial."}
        chips={["Perfil", "FTP", "Permisos", "Integraciones"]}
        actions={<><Button variant="ghost" size="sm" asChild><Link to="/athletes"><ArrowLeft className="h-4 w-4 mr-1" />Athletes</Link></Button>{isEdit && athlete && <><span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${athlete.is_active ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>{athlete.is_active ? "Active" : "Inactive"}</span><Button variant="outline" size="sm" asChild><Link to={`/athletes/${athleteId}/overview`}>Ver datos</Link></Button><Button variant="outline" size="sm" asChild><Link to={`/athletes/${athleteId}/integrations`}>Integraciones</Link></Button><Button size="sm" onClick={handleSaveAll} disabled={saving || updateAthlete.isPending}>{saving || updateAthlete.isPending ? "Guardando…" : "Guardar todo"}</Button></>}</>}
      />

      {/* Profile form */}
      <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Create-only fields */}
            {!isEdit && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="athlete@example.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="Min. 8 characters"
                    minLength={8}
                  />
                </div>
              </div>
            )}

            {/* Edit-mode: email editable (solo admin, con comprobación de duplicado en backend) */}
            {isEdit && athlete && (
              <div className="space-y-2">
                <Label htmlFor="editEmail">Email</Label>
                <Input
                  id="editEmail"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Cambiarlo afecta al acceso del atleta: deberá usarlo para entrar.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First name</Label>
                <Input
                  id="firstName"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Last name</Label>
                <Input
                  id="lastName"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="birthDate">Birth date</Label>
                <Input
                  id="birthDate"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+34 600 000 000"
                />
              </div>
            </div>

            {!isEdit && (
              <div className="space-y-2 max-w-xs">
                <Label htmlFor="ftpWatts">FTP (W)</Label>
                <Input
                  id="ftpWatts"
                  type="number"
                  min={50}
                  max={800}
                  value={ftpWatts}
                  onChange={(e) => setFtpWatts(e.target.value)}
                  placeholder="Ej: 285"
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              <textarea
                id="bio"
                className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Athlete biography…"
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : isEdit ? "Save changes" : "Create athlete"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate("/athletes")}
              >
                Cancel
              </Button>
              {isEdit && athlete && (
                <Button
                  type="button"
                  variant={athlete.is_active ? "destructive" : "outline"}
                  className="ml-auto"
                  disabled={setActive.isPending}
                  onClick={handleToggleActive}
                >
                  {athlete.is_active ? "Deactivate" : "Activate"}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Datos deportivos — only in edit mode */}
      {isEdit && athlete && (
        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Zonas y métricas</CardTitle>
            <p className="text-sm text-muted-foreground">
              FTP, CP, FRC y FC máxima definen las zonas de potencia y pulso del atleta.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSport} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="ftpWatts">FTP (vatios)</Label>
                  <Input
                    id="ftpWatts"
                    type="number"
                    min={50}
                    max={800}
                    value={ftpWatts}
                    onChange={(e) => setFtpWatts(e.target.value)}
                    placeholder="Ej: 285"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cpWatts">CP (vatios)</Label>
                  <Input id="cpWatts" type="number" min={50} max={800} value={cpWatts} onChange={(e) => setCpWatts(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="frcJoules">FRC (julios)</Label>
                  <Input id="frcJoules" type="number" min={0} max={200000} value={frcJoules} onChange={(e) => setFrcJoules(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="maxHr">FC máxima (ppm)</Label>
                  <Input id="maxHr" type="number" min={100} max={230} value={maxHr} onChange={(e) => setMaxHr(e.target.value)} />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="button" variant="outline" size="sm" onClick={recalcZones}>
                  Recalcular zonas desde FTP y FC máx
                </Button>
              </div>

              <div className="grid gap-4 border-t border-border/60 pt-3 sm:grid-cols-2">
                <ZoneEditor
                  title="Zonas de potencia"
                  unit="W"
                  zones={powerZones}
                  labels={POWER_ZONE_LABELS}
                  onChange={setPowerZones}
                />
                <ZoneEditor
                  title="Zonas de pulso"
                  unit="ppm"
                  zones={hrZones}
                  labels={HR_ZONE_LABELS}
                  onChange={setHrZones}
                />
              </div>

              <Button type="submit" size="sm" disabled={updateAthlete.isPending}>
                {updateAthlete.isPending ? "Guardando…" : "Guardar datos deportivos"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Acceso IA + integraciones — only in edit mode */}
      {isEdit && athlete && (
        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Acceso IA</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSaveAi} className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 px-3 py-2">
                <div>
                  <p className="text-sm font-medium">IA activada</p>
                  <p className="text-xs text-muted-foreground">
                    Sin activar, un atleta no puede usar el Coach IA.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAiEnabled((v) => !v)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${aiEnabled ? "bg-primary" : "bg-input"}`}
                  aria-checked={aiEnabled}
                  role="switch"
                >
                  <span
                    className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${aiEnabled ? "translate-x-4" : "translate-x-0.5"}`}
                  />
                </button>
              </div>

              <div className="space-y-2 max-w-xs">
                <Label htmlFor="aiLimit">Límite diario de tokens</Label>
                <Input
                  id="aiLimit"
                  type="number"
                  min={1000}
                  step={1000}
                  value={aiLimit}
                  onChange={(e) => setAiLimit(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Por defecto 100.000 tokens/día.</p>
              </div>

              {fullProfile && (
                <div className="rounded-xl border border-border/70 px-3 py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Consumo de hoy</span>
                    <span className="font-medium tabular-nums">
                      {fullProfile.ai.tokens_used_today.toLocaleString("es-ES")} / {fullProfile.ai.daily_token_limit.toLocaleString("es-ES")}
                      {" "}({fullProfile.ai.daily_token_limit > 0
                        ? Math.round((fullProfile.ai.tokens_used_today / fullProfile.ai.daily_token_limit) * 100)
                        : 0}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${fullProfile.ai.daily_token_limit > 0
                          ? Math.min(100, Math.round((fullProfile.ai.tokens_used_today / fullProfile.ai.daily_token_limit) * 100))
                          : 0}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fullProfile.ai.requests_today} peticiones · in {fullProfile.ai.tokens_in_today} / out {fullProfile.ai.tokens_out_today}
                  </p>
                </div>
              )}

              <Button type="submit" size="sm" disabled={updateAthlete.isPending}>
                {updateAthlete.isPending ? "Guardando…" : "Guardar acceso IA"}
              </Button>
            </form>

            <div className="border-t border-border/60 pt-3">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Integraciones</p>
              <div className="flex flex-wrap gap-2">
                {fullProfile ? (
                  <>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${fullProfile.integrations.garmin ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>Garmin {fullProfile.integrations.garmin ? "✓" : "—"}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${fullProfile.integrations.intervals_icu ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>Intervals.icu {fullProfile.integrations.intervals_icu ? "✓" : "—"}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Strava —</span>
                    {user?.role === "admin" && fullProfile.integrations.instagram !== undefined && (
                      <span className={`rounded-full px-2 py-0.5 text-xs ${fullProfile.integrations.instagram ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>Instagram {fullProfile.integrations.instagram ? "✓" : "—"}</span>
                    )}
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">Cargando integraciones…</span>
                )}
              </div>
              <Button variant="outline" size="sm" className="mt-3" asChild>
                <Link to={`/athletes/${athleteId}/integrations`}>Gestionar integraciones</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Reset password card — only in edit mode */}
      {isEdit && (
        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Reset Password</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Set a new password for this athlete. The current password is not required.
              </p>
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
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPwd">Confirm password</Label>
                  <Input
                    id="confirmPwd"
                    type="password"
                    value={confirmPwd}
                    onChange={(e) => { setConfirmPwd(e.target.value); setPwdSuccess(false); }}
                    placeholder="Repeat new password"
                    required
                  />
                </div>
              </div>
              {pwdError && <p className="text-sm text-destructive">{pwdError}</p>}
              {pwdSuccess && <p className="text-sm text-green-600">Password updated successfully.</p>}
              <Button type="submit" variant="outline" size="sm" disabled={resetPassword.isPending}>
                {resetPassword.isPending ? "Saving…" : "Reset password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Permissions card — only in edit mode */}
      {isEdit && permissions && (
        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Permissions</CardTitle>
          </CardHeader>
          <CardContent>
            {Object.keys(permissions.features).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No feature permissions configured for this athlete.
              </p>
            ) : (
              <div className="space-y-3">
                {Object.entries(permissions.features).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between">
                    <span className="text-sm capitalize">{key}</span>
                    <button
                      type="button"
                      onClick={() => handlePermissionToggle(key, value)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                        value ? "bg-primary" : "bg-input"
                      }`}
                      aria-checked={value}
                      role="switch"
                    >
                      <span
                        className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          value ? "translate-x-4" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Danger zone — only in edit mode */}
      {isEdit && (
        <Card className="rounded-2xl border-destructive/50 bg-background/85 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base text-destructive">Danger Zone</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              Permanently deletes this athlete and all their data. This action cannot be undone.
            </p>
            {!confirmDelete ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                Delete Athlete
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium text-destructive">
                  Are you sure? This cannot be undone.
                </p>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleteAthlete.isPending}
                  onClick={handleDelete}
                >
                  {deleteAthlete.isPending ? "Deleting…" : "Yes, delete"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
