import { useState, type ChangeEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Search, UserCog, UserPlus } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import SectionHero from "@/shared/components/SectionHero";
import { useAthletes, useSetAthleteActive, useApproveAthlete, useUpdateAthlete, useUpdateAthleteRole } from "../hooks/useAthletes";
import type { AthleteProfile } from "../types";

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${
        isActive ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"
      }`}
    >
      {isActive ? "Activo" : "Inactivo"}
    </span>
  );
}

function TrialBadge({ expiresAt }: { expiresAt: string }) {
  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000)
  );
  const expired = daysLeft === 0;
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ml-1 ${
        expired ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700"
      }`}
    >
      {expired ? "Prueba expirada" : `Prueba (${daysLeft}d)`}
    </span>
  );
}

function RoleSelect({ athlete }: { athlete: AthleteProfile }) {
  const currentUser = useAuthStore((s) => s.user);
  const updateRole = useUpdateAthleteRole();
  const role = athlete.role ?? "athlete";
  const labels: Record<string, string> = {
    athlete: "Atleta",
    analyst: "Analista",
    self_coached: "Autoentrenado",
    coach: "Entrenador",
    admin: "Admin",
  };
  const isSelf = currentUser?.id === athlete.user_id;

  if (isSelf) {
    return <span className="text-xs text-muted-foreground">{labels[role]} (tú)</span>;
  }

  return (
    <select
      value={role}
      disabled={updateRole.isPending}
      aria-label={`Rol de ${athlete.first_name} ${athlete.last_name}`}
      onChange={(e) => {
        const next = e.target.value as "athlete" | "analyst" | "self_coached" | "coach" | "admin";
        if (next === "admin") {
          const ok = window.confirm(
            `¿Convertir a ${athlete.first_name} ${athlete.last_name} en administrador?\n\nTendrá acceso total. El cambio se aplica cuando vuelva a iniciar sesión.`
          );
          if (!ok) {
            e.target.value = role;
            return;
          }
        }
        if (next === "coach") {
          const ok = window.confirm(
            `¿Convertir a ${athlete.first_name} ${athlete.last_name} en entrenador?\n\nPodrá ver su propio entrenamiento y los atletas que le asignes. El cambio se aplica cuando vuelva a iniciar sesión.`
          );
          if (!ok) {
            e.target.value = role;
            return;
          }
        }
        updateRole.mutate({ userId: athlete.user_id, role: next });
      }}
      className="rounded-lg border border-border bg-background px-2 py-1 text-xs shadow-sm disabled:opacity-50"
    >
      <option value="athlete">Atleta</option>
      <option value="analyst">Analista</option>
      <option value="self_coached">Autoentrenado</option>
      <option value="coach">Entrenador</option>
      <option value="admin">Admin</option>
    </select>
  );
}

function CoachToggleButton({ athlete }: { athlete: AthleteProfile }) {
  const currentUser = useAuthStore((s) => s.user);
  const updateRole = useUpdateAthleteRole();
  if (currentUser?.id === athlete.user_id || athlete.role === "admin") return null;

  const isCoach = athlete.role === "coach";
  const name = `${athlete.first_name} ${athlete.last_name}`.trim();

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={updateRole.isPending}
      className="border-border bg-white text-slate-900 hover:bg-slate-100"
      onClick={() => {
        const ok = window.confirm(
          isCoach
            ? `¿Quitar el rol de entrenador a ${name}?\n\nVolverá a ser atleta y perderá los atletas que tuviera asignados.`
            : `¿Convertir a ${name} en entrenador?\n\nPodrá ver su propio entrenamiento y los atletas que le asignes desde la sección Entrenadores.\n\nEl cambio se aplica cuando vuelva a iniciar sesión.`
        );
        if (!ok) return;
        updateRole.mutate({ userId: athlete.user_id, role: isCoach ? "athlete" : "coach" });
      }}
    >
      <UserCog className="mr-1 h-3.5 w-3.5" />
      {isCoach ? "Quitar entrenador" : "Hacer entrenador"}
    </Button>
  );
}

function AiCell({ athlete }: { athlete: AthleteProfile }) {
  const update = useUpdateAthlete();
  const used = athlete.ai_tokens_used_today ?? 0;
  const limit = athlete.ai_daily_token_limit ?? 100000;
  const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={update.isPending}
        onClick={() =>
          update.mutate({ userId: athlete.user_id, body: { ai_enabled: !athlete.ai_enabled } })
        }
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          athlete.ai_enabled ? "bg-primary" : "bg-input"
        } disabled:opacity-50`}
        role="switch"
        aria-checked={athlete.ai_enabled}
        aria-label={`Activar IA para ${athlete.first_name}`}
      >
        <span
          className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
            athlete.ai_enabled ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
      <p className={`text-[11px] tabular-nums ${pct >= 100 ? "text-destructive" : "text-muted-foreground"}`}>
        {used.toLocaleString("es-ES")} usados
      </p>
      <input
        type="number"
        min={1000}
        step={1000}
        defaultValue={limit}
        title="Límite diario de tokens"
        aria-label={`Límite diario de IA de ${athlete.first_name}`}
        onBlur={(e) => {
          const value = Number(e.target.value);
          if (!value || value === limit) return;
          update.mutate({
            userId: athlete.user_id,
            body: { ai_daily_token_limit: value },
          });
        }}
        className="w-24 rounded-md border border-border bg-background px-1.5 py-0.5 text-[11px] tabular-nums shadow-sm"
      />
    </div>
  );
}

function AthleteRow({ athlete }: { athlete: AthleteProfile }) {
  const toggle = useSetAthleteActive();
  const approve = useApproveAthlete();

  return (
    <tr className="border-b last:border-0 hover:bg-muted/30 transition-colors">
      <td className="px-4 py-3 font-medium">
        <div className="flex items-center flex-wrap gap-1">
          <Link
            to={`/athletes/${athlete.user_id}`}
            className="hover:underline"
          >
            {athlete.first_name} {athlete.last_name}
          </Link>
          {athlete.is_trial && athlete.access_expires_at && (
            <TrialBadge expiresAt={athlete.access_expires_at} />
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground text-sm">{athlete.email}</td>
      <td className="px-4 py-3">
        <StatusBadge isActive={athlete.is_active} />
      </td>
      <td className="px-4 py-3">
        <RoleSelect athlete={athlete} />
      </td>
      <td className="px-4 py-3">
        <AiCell athlete={athlete} />
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          {athlete.role === "athlete" && athlete.is_trial && (
            <Button
              variant="outline"
              size="sm"
              className="text-orange-700 border-orange-300 hover:bg-orange-50"
              disabled={approve.isPending}
              onClick={() => approve.mutate(athlete.user_id)}
            >
              Aprobar acceso
            </Button>
          )}
          <CoachToggleButton athlete={athlete} />
          <Button variant="ghost" size="sm" asChild>
            <Link to={`/athletes/${athlete.user_id}`}>Editar</Link>
          </Button>
          {athlete.role !== "admin" && (
          <Button
            variant="ghost"
            size="sm"
            className={`border border-border bg-white text-slate-900 hover:bg-slate-100 ${athlete.is_active ? "text-red-600 hover:text-red-700" : ""}`}
            disabled={toggle.isPending}
            onClick={() =>
              toggle.mutate({ userId: athlete.user_id, isActive: !athlete.is_active })
            }
          >
            {athlete.is_active ? "Desactivar" : "Activar"}
          </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function AthletesPage() {
  const user = useAuthStore((s) => s.user);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const PER_PAGE = 20;

  const { data, isLoading } = useAthletes(search, page, PER_PAGE);
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  if (user?.role !== "admin") return <Navigate to={user?.role === "coach" ? "/coach" : "/dashboard"} replace />;

  function handleSearch(e: ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Admin Roster"
        title="Atletas"
        description="Gestiona altas, acceso, estado y periodos de prueba dentro del mismo lenguaje visual del resto del panel."
        chips={["Roster", "Accesos", "Trials", "Admin"]}
        actions={
          <Button asChild size="sm">
            <Link to="/athletes/new">
              <UserPlus className="h-4 w-4 mr-2" />
              Nuevo atleta
            </Link>
          </Button>
        }
      />

      <div className="relative max-w-sm rounded-2xl border border-border/70 bg-background/80 p-1 shadow-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          className="pl-9 border-0 shadow-none"
          placeholder="Buscar por nombre o email…"
          value={search}
          onChange={handleSearch}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-background/80 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/30 backdrop-blur">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Nombre</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Email</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Estado</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Rol</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">IA (hoy)</th>
              <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground text-sm">
                  Cargando…
                </td>
              </tr>
            )}
            {!isLoading && !data?.data?.length && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground text-sm">
                  {search ? "No se encontraron atletas." : "No hay atletas todavía."}
                </td>
              </tr>
            )}
            {data?.data?.map((athlete) => (
              <AthleteRow key={athlete.user_id} athlete={athlete} />
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        Cambiar el rol a <strong>Entrenador</strong> le permite ver su propio entrenamiento y los atletas que le asignes (máximo 8).
        <strong> Analista</strong> ve a todos los atletas en lectura. <strong>Autoentrenado</strong> crea sus propias plantillas.
        El nuevo rol se aplica cuando esa persona vuelva a iniciar sesión.
      </p>

      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-border/70 bg-background/80 px-4 py-3 text-sm text-muted-foreground shadow-sm">
          <span>
            {total} atleta{total !== 1 ? "s" : ""}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p - 1)}
              disabled={page <= 1}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>
              Página {page} de {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= totalPages}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
