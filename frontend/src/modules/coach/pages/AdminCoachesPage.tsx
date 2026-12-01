import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import SectionHero from "@/shared/components/SectionHero";
import { useAthletes } from "@/modules/athletes/hooks/useAthletes";
import {
  useCoaches,
  useCoachAthletes,
  useCreateCoach,
  useSetCoachAthletes,
} from "../hooks/useCoaches";
import type { CreateCoachBody } from "../types";

const EMPTY_FORM: CreateCoachBody = {
  email: "",
  password: "",
  first_name: "",
  last_name: "",
};

export default function AdminCoachesPage() {
  const user = useAuthStore((s) => s.user);
  const { data: coaches, isLoading } = useCoaches();
  const { data: athletesResponse } = useAthletes("", 1, 100);
  const athletes = athletesResponse?.data ?? [];

  const [form, setForm] = useState<CreateCoachBody>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [selectedCoachId, setSelectedCoachId] = useState<number | null>(null);
  const [filter, setFilter] = useState("");
  const [checked, setChecked] = useState<Set<number>>(new Set());

  const { data: assigned } = useCoachAthletes(selectedCoachId);
  const createCoach = useCreateCoach();
  const setAthletes = useSetCoachAthletes(selectedCoachId ?? 0);

  useEffect(() => {
    if (assigned) setChecked(new Set(assigned.map((a) => a.user_id)));
  }, [assigned]);

  if (user?.role !== "admin") return <Navigate to={user?.role === "coach" ? "/coach" : "/dashboard"} replace />;

  const selectedCoach = coaches?.find((c) => c.id === selectedCoachId) ?? null;
  const visibleAthletes = athletes.filter((a) => {
    const term = filter.trim().toLowerCase();
    if (!term) return true;
    return `${a.first_name} ${a.last_name} ${a.email}`.toLowerCase().includes(term);
  });

  function toggleAthlete(athleteId: number) {
    setChecked((prev) => {
      const next = new Set(prev);
      next.has(athleteId) ? next.delete(athleteId) : next.add(athleteId);
      return next;
    });
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    try {
      await createCoach.mutateAsync(form);
      setForm(EMPTY_FORM);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setFormError(detail ?? "No se pudo crear el entrenador.");
    }
  }

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Admin Coaches"
        title="Entrenadores"
        description="Crea entrenadores y asigna los atletas que cada uno puede consultar en modo solo lectura. Los administradores también aparecen aquí para poder recibir atletas."
        chips={["Entrenadores", "Asignaciones", "Solo lectura", "Admin"]}
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-background/80 shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/30">
              <tr>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground">Entrenador</th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground">Email</th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground">Atletas</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Cargando…
                  </td>
                </tr>
              )}
              {!isLoading && !coaches?.length && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Todavía no hay entrenadores.
                  </td>
                </tr>
              )}
              {coaches?.map((coach) => (
                <tr key={coach.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">
                    {coach.first_name} {coach.last_name}
                    {coach.role === "admin" && (
                      <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                        Admin
                      </span>
                    )}
                    {!coach.is_active && (
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{coach.email}</td>
                  <td className="px-4 py-3 tabular-nums">{coach.athlete_count}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant={selectedCoachId === coach.id ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCoachId(coach.id)}
                    >
                      Asignar atletas
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-border/70 bg-background/80 p-4 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="h-4 w-4" />
            Nuevo entrenador
          </h3>
          <form className="mt-3 space-y-2" onSubmit={handleCreate}>
            <Input
              placeholder="Nombre"
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              required
            />
            <Input
              placeholder="Apellidos"
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              required
            />
            <Input
              type="email"
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
            <Input
              type="password"
              placeholder="Contraseña (mínimo 8)"
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
            {formError && <p className="text-xs text-destructive">{formError}</p>}
            <Button type="submit" size="sm" disabled={createCoach.isPending}>
              Crear entrenador
            </Button>
          </form>
        </div>
      </div>

      {selectedCoach && (
        <div className="rounded-2xl border border-border/70 bg-background/80 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                Atletas de {selectedCoach.first_name} {selectedCoach.last_name}
              </h3>
              <p className="text-xs text-muted-foreground">
                Marca los atletas que este entrenador puede consultar. Máximo 8.
              </p>
              <p className={`mt-1 text-xs font-medium tabular-nums ${checked.size > 8 ? "text-destructive" : "text-muted-foreground"}`}>
                {checked.size}/8 seleccionados
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                className="h-8 w-52"
                placeholder="Filtrar atletas…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Button
                size="sm"
                disabled={setAthletes.isPending || checked.size > 8}
                onClick={() => setAthletes.mutate(Array.from(checked))}
              >
                Guardar asignación
              </Button>
            </div>
          </div>

          {setAthletes.isSuccess && (
            <p className="mt-2 text-xs text-green-700">Asignación guardada.</p>
          )}
          {setAthletes.isError && (
            <p className="mt-2 text-xs text-destructive">
              {((setAthletes.error as { response?: { data?: { detail?: unknown } } })?.response
                ?.data?.detail as string) ||
                "No se pudo guardar la asignación (máximo 8 atletas por entrenador)."}
            </p>
          )}

          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {visibleAthletes.map((athlete) => (
              <label
                key={athlete.user_id}
                className="flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={checked.has(athlete.user_id)}
                  onChange={() => toggleAthlete(athlete.user_id)}
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {athlete.first_name} {athlete.last_name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{athlete.email}</span>
                </span>
              </label>
            ))}
            {!visibleAthletes.length && (
              <p className="text-sm text-muted-foreground">No hay atletas que coincidan.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
