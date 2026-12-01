import { useMemo, useState } from "react";
import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, FileText, Menu, X } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import PageDesignUpdateFooter from "@/shared/components/PageDesignUpdateFooter";
import AiChatBot from "@/modules/ai_chat/components/AiChatBot";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `block px-3 py-2 rounded-xl text-sm whitespace-nowrap overflow-hidden text-ellipsis transition-colors ${isActive ? "bg-white/80 text-foreground font-medium shadow-sm" : "text-muted-foreground hover:bg-white/50 hover:text-foreground"}`;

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
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = user?.role === "admin";
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(true);

  const trackingPaths = useMemo(() => ["/wellness", "/analysis", "/stress-tests"], []);

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  function closeSidebar() {
    setSidebarOpen(false);
  }

  return (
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
        <div className="p-4 border-b border-border/70">
          <div className="rounded-2xl border border-border/70 bg-background/75 p-4 shadow-sm">
            <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">
              Performance Hub
            </span>
            <h1 className="mt-3 font-semibold text-sm">Performance Platform</h1>
            <p className="text-xs text-muted-foreground mt-1 break-all">{user?.email}</p>
          {isAdmin && (
            <span className="mt-2 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              Admin
            </span>
          )}
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1.5">
          <NavLink to="/dashboard" className={navClass} onClick={closeSidebar}>
            Dashboard
          </NavLink>
          <NavLink to="/training" className={navClass} onClick={closeSidebar}>
            Entrenamiento
          </NavLink>
          <NavLink to="/weight" className={navClass} onClick={closeSidebar}>
            Peso
          </NavLink>
          <NavLink to="/sleep" className={navClass} onClick={closeSidebar}>
            Sueño
          </NavLink>
          <NavLink to="/calendario" className={navClass} onClick={closeSidebar}>
            Calendario
          </NavLink>
          <NavLink to="/workouts" className={navClass} onClick={closeSidebar}>
            Series Garmin
          </NavLink>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setTrackingOpen((value) => !value)}
              className={`w-full px-3 py-2 rounded-xl text-sm transition-colors text-left ${trackingPaths.some((path) => location.pathname.startsWith(path)) ? "bg-white/80 text-foreground font-medium shadow-sm" : "text-muted-foreground hover:bg-white/50 hover:text-foreground"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span>Seguimiento</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${trackingOpen ? "rotate-180" : ""}`} />
              </span>
            </button>
            {trackingOpen && (
              <div className="space-y-1 pl-3">
                <NavLink to="/wellness" className={navClass} onClick={closeSidebar}>
                  Seguimiento diario
                </NavLink>
                <NavLink to="/analysis" className={navClass} onClick={closeSidebar}>
                  Variables externas
                </NavLink>
                <NavLink to="/stress-tests" className={navClass} onClick={closeSidebar}>
                  Tests de esfuerzo
                </NavLink>
              </div>
            )}
          </div>
          <NavLink to="/reports" className={navClass} onClick={closeSidebar}>
            <span className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Informes
            </span>
          </NavLink>
          <NavLink to="/strength" className={navClass} onClick={closeSidebar}>
            Fuerza
          </NavLink>
          <NavLink to="/academy" className={navClass} onClick={closeSidebar}>
            Academia
          </NavLink>
          {isAdmin && (
            <>
              <div className="px-3 pb-1 pt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Admin
                </p>
              </div>
              <NavLink to="/athletes" className={navClass} onClick={closeSidebar}>
                Atletas
              </NavLink>
              <NavLink to="/ai-keys" className={navClass} onClick={closeSidebar}>
                Claves de IA
              </NavLink>
            </>
          )}
          <NavLink to="/profile" className={navClass} onClick={closeSidebar}>
            Mi perfil
          </NavLink>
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
          <span className="text-sm font-semibold">Performance Platform</span>
        </div>
        {/* Trial banner — shown when access_expires_at is set */}
        {user?.access_expires_at && <TrialBanner expiresAt={user.access_expires_at} />}
        <main className="flex-1 overflow-auto bg-[linear-gradient(180deg,_rgba(248,250,252,0.92),_rgba(241,245,249,0.96))] dark:bg-[linear-gradient(180deg,_rgba(2,6,23,0.96),_rgba(15,23,42,0.98))] p-3 sm:p-6">
          <PageDesignUpdateFooter />
          <Outlet />
        </main>
      </div>

      {/* AI Coach floating chatbot */}
      <AiChatBot />
    </div>
  );
}
