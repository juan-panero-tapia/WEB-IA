import { useEffect, useState, type ReactNode } from "react";
import { Outlet, NavLink, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  ClipboardList,
  Dumbbell,
  FileText,
  GraduationCap,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Menu,
  Share2,
  Timer,
  UserCog,
  UserRound,
  Users,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import AiChatBot from "@/modules/ai_chat/components/AiChatBot";
import { useMyCoachAthletes } from "@/modules/coach/hooks/useCoaches";
import { ActiveAthleteContext, ActiveAthleteReadOnlyContext } from "@/shared/activeAthlete";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `block px-3 py-2 rounded-xl text-sm transition-colors ${isActive ? "bg-white/80 text-foreground font-medium shadow-sm" : "text-muted-foreground hover:bg-white/50 hover:text-foreground"}`;

function NavSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-foreground/70">
        {label}
      </p>
      {children}
    </div>
  );
}

function NavItem({
  to,
  icon: Icon,
  onNavigate,
  children,
}: {
  to: string;
  icon: LucideIcon;
  onNavigate: () => void;
  children: ReactNode;
}) {
  return (
    <NavLink to={to} className={navClass} onClick={onNavigate}>
      <span className="flex items-center gap-2">
        <Icon className="h-4 w-4 shrink-0" />
        {children}
      </span>
    </NavLink>
  );
}

function TrialBanner({ expiresAt }: { expiresAt: string }) {
  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000)
  );
  return (
    <div className="shrink-0 bg-orange-50 border-b border-orange-200 px-4 py-2 text-sm text-orange-800 flex items-center justify-between gap-2">
      <span>
        Acceso de prueba:{" "}
        {daysLeft > 0 ? (
          <>te quedan <strong>{daysLeft} día{daysLeft !== 1 ? "s" : ""}</strong>.</>
        ) : (
          <strong>periodo expirado.</strong>
        )}{" "}
        Contacta al administrador para acceso permanente.
      </span>
    </div>
  );
}

export default function AdminLayout() {
  const { user, logout } = useAuthStore();
  const canUseAcademy = user?.role === "admin" || user?.id === 91;
  const navigate = useNavigate();
  const isAdmin = user?.role === "admin";
  const isCoach = user?.role === "coach";
  const isSelfCoached = user?.role === "self_coached";
  const isAthlete = user?.role === "athlete";
  const canViewAthletes = isAdmin || isCoach;
  const canUseLibrary = isAdmin || isCoach || isSelfCoached;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: assignedAthletes = [] } = useMyCoachAthletes(canViewAthletes);
  const [activeAthleteId, setActiveAthleteId] = useState<number | null>(() => {
    if (!user) return null;
    const raw = localStorage.getItem(`active-athlete-v1-${user.id}`);
    return raw ? Number(raw) : null;
  });

  useEffect(() => {
    if (!user || !canViewAthletes) {
      setActiveAthleteId(null);
      return;
    }
    const raw = localStorage.getItem(`active-athlete-v1-${user.id}`);
    setActiveAthleteId(raw ? Number(raw) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  function selectAthlete(value: string) {
    const id = value ? Number(value) : null;
    setActiveAthleteId(id);
    if (!user) return;
    if (id == null) localStorage.removeItem(`active-athlete-v1-${user.id}`);
    else localStorage.setItem(`active-athlete-v1-${user.id}`, String(id));
  }

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  function closeSidebar() {
    setSidebarOpen(false);
  }

  return (
    <ActiveAthleteContext.Provider value={activeAthleteId}>
    <ActiveAthleteReadOnlyContext.Provider value={activeAthleteId != null}>
    <div className="h-screen flex overflow-hidden relative">
      {/* Mobile backdrop overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-20 md:hidden"
          onClick={closeSidebar}
        />
      )}

      {/* Sidebar — off-screen on mobile, static on md+ */}
      <aside
        className={[
          "fixed md:static inset-y-0 left-0 z-30 h-full",
          "w-64 border-r border-border/70 bg-[radial-gradient(circle_at_top_left,_rgba(34,211,238,0.08),_transparent_28%),linear-gradient(180deg,_rgba(255,255,255,0.92),_rgba(248,250,252,0.98))] dark:bg-[radial-gradient(circle_at_top_left,_rgba(34,211,238,0.12),_transparent_28%),linear-gradient(180deg,_rgba(15,23,42,0.96),_rgba(2,6,23,0.98))] flex flex-col overflow-y-auto backdrop-blur",
          "transition-transform duration-300",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
          "md:translate-x-0",
        ].join(" ")}
      >
        {canViewAthletes && (
          <div className="border-b border-border/70 p-3">
            <div className="rounded-xl border border-border/60 bg-background/75 p-3 shadow-sm">
              <label
                htmlFor="active-athlete"
                className="text-[10px] font-bold uppercase tracking-wide text-foreground/70"
              >
                Viendo datos de
              </label>
              <select
                id="active-athlete"
                value={activeAthleteId ?? ""}
                onChange={(e) => selectAthlete(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs shadow-sm"
              >
                <option value="">Yo ({user?.email})</option>
                {assignedAthletes.map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.first_name} {a.last_name} · {a.email}
                  </option>
                ))}
              </select>
              {activeAthleteId != null ? (
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                    Solo lectura
                  </span>
                  <button
                    onClick={() => selectAthlete("")}
                    className="text-[10px] font-medium text-cyan-700 hover:underline dark:text-cyan-300"
                  >
                    Volver a mí
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {assignedAthletes.length > 0
                    ? "Elige un atleta para ver sus datos con estos mismos menús."
                    : "Sin atletas asignados."}
                </p>
              )}
            </div>
          </div>
        )}
        <nav className="flex-1 space-y-5 p-3">
          <NavSection label="Principal">
            <NavItem to="/dashboard" icon={LayoutDashboard} onNavigate={closeSidebar}>
              Dashboard
            </NavItem>
            <NavItem to="/training" icon={Dumbbell} onNavigate={closeSidebar}>
              Entrenamiento
            </NavItem>
            <NavItem to="/calendario" icon={CalendarDays} onNavigate={closeSidebar}>
              Calendario
            </NavItem>
            <NavItem to="/health" icon={HeartPulse} onNavigate={closeSidebar}>
              Salud
            </NavItem>
            <NavItem to="/reports" icon={FileText} onNavigate={closeSidebar}>
              Informes
            </NavItem>
          </NavSection>

          {(!isAthlete || user?.id === 8 || user?.id === 91) && (
            <NavSection label="Análisis">
              {!isAthlete && (
                <NavItem to="/critical-power" icon={Zap} onNavigate={closeSidebar}>
                  Critical Power
                </NavItem>
              )}
              {(user?.id === 8 || user?.id === 91) && (
                <NavItem to="/durability" icon={Timer} onNavigate={closeSidebar}>
                  Durabilidad
                </NavItem>
              )}
              {canUseLibrary && (
                <NavItem to="/biblioteca-workouts" icon={ListChecks} onNavigate={closeSidebar}>
                  Creador de series
                </NavItem>
              )}
            </NavSection>
          )}

          {canUseAcademy && (
            <NavSection label="Academia">
              <NavItem to="/academy" icon={GraduationCap} onNavigate={closeSidebar}>
                Academia
              </NavItem>
            </NavSection>
          )}

          {/* Para el admin, "Atletas" ya cubre esta función: no duplicamos.
              Para un entrenador es su única entrada a sus atletas. */}
          {isCoach && (
            <NavSection label="Coaching">
              <NavItem to="/coach" icon={ClipboardList} onNavigate={closeSidebar}>
                Mis atletas
              </NavItem>
            </NavSection>
          )}

          {isAdmin && (
            <NavSection label="Administración">
              <NavItem to="/athletes" icon={Users} onNavigate={closeSidebar}>
                Atletas
              </NavItem>
              <NavItem to="/admin/coaches" icon={UserCog} onNavigate={closeSidebar}>
                Entrenadores
              </NavItem>
              <NavItem to="/ai-keys" icon={KeyRound} onNavigate={closeSidebar}>
                Claves de IA
              </NavItem>
              <NavItem to="/admin/social" icon={Share2} onNavigate={closeSidebar}>
                Gestor de redes
              </NavItem>
            </NavSection>
          )}

          <NavSection label="Cuenta">
            <NavItem to="/profile" icon={UserRound} onNavigate={closeSidebar}>
              Mi perfil
            </NavItem>
          </NavSection>
        </nav>
        <div className="p-4 border-t border-border/70">
          <Button variant="outline" size="sm" className="w-full justify-start rounded-xl" onClick={handleLogout}>
            Cerrar sesión
          </Button>
        </div>
      </aside>

      {/* Content column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Hamburger top bar — visible only on mobile */}
        <div className="md:hidden flex items-center gap-3 h-12 px-4 border-b border-border/70 bg-card/95 backdrop-blur shrink-0">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-1 rounded-md hover:bg-accent"
            aria-label="Abrir menú"
          >
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {/* Trial banner — shown when access_expires_at is set */}
        {user?.access_expires_at && <TrialBanner expiresAt={user.access_expires_at} />}
        <main className="flex-1 overflow-auto bg-[linear-gradient(180deg,_rgba(248,250,252,0.92),_rgba(241,245,249,0.96))] dark:bg-[linear-gradient(180deg,_rgba(2,6,23,0.96),_rgba(15,23,42,0.98))] p-3 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* AI Coach floating chatbot */}
      <AiChatBot />
    </div>
    </ActiveAthleteReadOnlyContext.Provider>
    </ActiveAthleteContext.Provider>
  );
}
