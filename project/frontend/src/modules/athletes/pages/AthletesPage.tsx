import { useState, type ChangeEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Search, UserPlus } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import SectionHero from "@/shared/components/SectionHero";
import { useAthletes, useSetAthleteActive, useApproveAthlete } from "../hooks/useAthletes";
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

function AthleteRow({ athlete }: { athlete: AthleteProfile }) {
  const toggle = useSetAthleteActive();
  const approve = useApproveAthlete();

  return (
    <tr className="border-b last:border-0 hover:bg-muted/30 transition-colors">
      <td className="px-4 py-3 font-medium">
        <div className="flex items-center flex-wrap gap-1">
          <Link
            to={`/athletes/${athlete.user_id}/overview`}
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
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          {athlete.is_trial && (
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
          <Button variant="ghost" size="sm" asChild>
            <Link to={`/athletes/${athlete.user_id}`}>Editar</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={athlete.is_active ? "text-destructive hover:text-destructive" : ""}
            disabled={toggle.isPending}
            onClick={() =>
              toggle.mutate({ userId: athlete.user_id, isActive: !athlete.is_active })
            }
          >
            {athlete.is_active ? "Desactivar" : "Activar"}
          </Button>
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

  if (user?.role !== "admin") return <Navigate to="/dashboard" replace />;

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
              <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground text-sm">
                  Cargando…
                </td>
              </tr>
            )}
            {!isLoading && !data?.data?.length && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground text-sm">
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
