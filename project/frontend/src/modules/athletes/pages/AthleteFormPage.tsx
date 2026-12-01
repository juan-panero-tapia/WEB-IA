import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import {
  useAthlete,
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
  const [error, setError] = useState("");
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
      setFirstName(athlete.first_name);
      setLastName(athlete.last_name);
      setBirthDate(athlete.birth_date ?? "");
      setPhone(athlete.phone ?? "");
      setBio(athlete.bio ?? "");
      setFtpWatts(athlete.ftp_watts ? String(athlete.ftp_watts) : "");
    }
  }, [athlete]);

  // Role guard — after all hooks
  if (user?.role !== "admin") return <Navigate to="/dashboard" replace />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      if (isEdit && athleteId !== null) {
        await updateAthlete.mutateAsync({
          userId: athleteId,
            body: {
              first_name: firstName,
              last_name: lastName,
              birth_date: birthDate || null,
              phone: phone || null,
              bio: bio || null,
              ftp_watts: ftpWatts.trim() ? Number(ftpWatts) : null,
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

  const pageTitle = isEdit
    ? athlete
      ? `${athlete.first_name} ${athlete.last_name}`
      : "Edit Athlete"
    : "New Athlete";

  return (
    <div className="max-w-2xl space-y-6">
      <SectionHero
        badge="Athlete Admin"
        title={pageTitle}
        description={isEdit ? "Edita datos, permisos, seguridad e integraciones del atleta desde una sola vista." : "Crea un nuevo atleta y deja preparada su configuracion inicial."}
        chips={["Perfil", "FTP", "Permisos", "Integraciones"]}
        actions={<><Button variant="ghost" size="sm" asChild><Link to="/athletes"><ArrowLeft className="h-4 w-4 mr-1" />Athletes</Link></Button>{isEdit && athlete && <><span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${athlete.is_active ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>{athlete.is_active ? "Active" : "Inactive"}</span><Button variant="outline" size="sm" asChild><Link to={`/athletes/${athleteId}/overview`}>Ver datos</Link></Button><Button variant="outline" size="sm" asChild><Link to={`/athletes/${athleteId}/integrations`}>Integraciones</Link></Button></>}</>}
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

            {/* Edit-mode: show email as read-only */}
            {isEdit && athlete && (
              <div className="space-y-2">
                <Label>Email</Label>
                <p className="text-sm font-medium text-muted-foreground">{athlete.email}</p>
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

            <div className="space-y-2 max-w-xs">
              <Label htmlFor="ftpWatts">FTP (W)</Label>
              <Input
                id="ftpWatts"
                type="number"
                min={100}
                max={600}
                value={ftpWatts}
                onChange={(e) => setFtpWatts(e.target.value)}
                placeholder="Ej: 285"
              />
            </div>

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
