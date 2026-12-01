import { Suspense, lazy, useEffect, useRef, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/shared/auth.store";
import ProtectedRoute from "@/shared/components/ProtectedRoute";
import AdminLayout from "@/layouts/AdminLayout";

const LandingPage = lazy(() => import("@/modules/athletes/pages/LandingPage"));
const LoginPage = lazy(() => import("@/modules/athletes/pages/LoginPage"));
const AthletesPage = lazy(() => import("@/modules/athletes/pages/AthletesPage"));
const AthleteFormPage = lazy(() => import("@/modules/athletes/pages/AthleteFormPage"));
const MyProfilePage = lazy(() => import("@/modules/athletes/pages/MyProfilePage"));
const AdminAthleteIntegrationsPage = lazy(() => import("@/modules/integrations/pages/AdminAthleteIntegrationsPage"));
const AdminAthleteDashboardPage = lazy(() => import("@/modules/athletes/pages/AdminAthleteDashboardPage"));
const HealthDataPage = lazy(() => import("@/modules/health/pages/HealthDataPage"));
const SleepNightDetailPage = lazy(() => import("@/modules/sleep/pages/SleepNightDetailPage"));
const DashboardPage = lazy(() => import("@/modules/dashboard/pages/DashboardPage"));
const TrainingPage = lazy(() => import("@/modules/training/pages/TrainingPage"));
const AdminAthleteTrainingPage = lazy(() => import("@/modules/training/pages/AdminAthleteTrainingPage"));
const ActivityDetailPage = lazy(() => import("@/modules/training/pages/ActivityDetailPage"));
const GarminWorkoutsPage = lazy(() => import("@/modules/training/pages/GarminWorkoutsPage"));
const CalendarioPage = lazy(() => import("@/modules/calendar/pages/CalendarioPage"));
const StrengthTrainingPage = lazy(() => import("@/modules/strength/pages/StrengthTrainingPage"));
const ReportsPage = lazy(() => import("@/modules/reports/pages/ReportsPage"));
const CriticalPowerPage = lazy(() => import("@/modules/critical_power/pages/CriticalPowerPage"));
const DocumentsPage = lazy(() => import("@/modules/academy/pages/DocumentsPage"));
const AcademyAdminPage = lazy(() => import("@/modules/academy/pages/AcademyAdminPage"));
const ArticlePage = lazy(() => import("@/modules/academy/pages/ArticlePage"));
const InstaPage = lazy(() => import("@/modules/academy/pages/InstaPage"));
const AdminAiKeysPage = lazy(() => import("@/modules/ai_chat/pages/AdminAiKeysPage"));
const DurabilityPage = lazy(() => import("@/modules/durability/pages/DurabilityPage"));
const CoachPage = lazy(() => import("@/modules/coach/pages/CoachPage"));
const AdminCoachesPage = lazy(() => import("@/modules/coach/pages/AdminCoachesPage"));
const SocialManagerPage = lazy(() => import("@/modules/social/pages/SocialManagerPage"));

const queryClient = new QueryClient();

function RoleGuard({ roles, children }: { roles: string[]; children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function DocumentsGuard({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "admin" || user.id === 91) return <>{children}</>;
  return <Navigate to="/dashboard" replace />;
}

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center px-4 py-10">
      <div className="rounded-[1.5rem] border border-border/70 bg-background/80 px-5 py-4 text-sm text-muted-foreground shadow-sm backdrop-blur">
        Cargando vista...
      </div>
    </div>
  );
}

function CacheResetOnUserChange() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const qc = useQueryClient();
  const prevIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (prevIdRef.current !== null && prevIdRef.current !== userId) {
      qc.clear();
    }
    prevIdRef.current = userId;
  }, [userId, qc]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <CacheResetOnUserChange />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AdminLayout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/training" element={<TrainingPage />} />
                <Route path="/training/:activityId" element={<ActivityDetailPage />} />
                <Route path="/calendario" element={<CalendarioPage />} />
                {/* Único calendario de planificación: /workouts redirige allí */}
                <Route path="/workouts" element={<Navigate to="/calendario" replace />} />
                <Route path="/biblioteca-workouts" element={<RoleGuard roles={["admin", "coach", "self_coached"]}><GarminWorkoutsPage /></RoleGuard>} />
                <Route path="/strength" element={<RoleGuard roles={["admin", "coach", "self_coached"]}><StrengthTrainingPage /></RoleGuard>} />
                <Route path="/health" element={<HealthDataPage />} />
                <Route path="/sleep" element={<Navigate to="/health?tab=sleep" replace />} />
                <Route path="/sleep/:date" element={<SleepNightDetailPage />} />
                <Route path="/wellness" element={<Navigate to="/health?tab=wellness" replace />} />
                <Route path="/weight" element={<Navigate to="/health?tab=weight" replace />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/critical-power" element={<CriticalPowerPage />} />
                <Route path="/durability" element={<DurabilityPage />} />
                {/* El simulador privado y las series W' viven dentro de Critical Power */}
                <Route path="/race-sim" element={<Navigate to="/critical-power?tab=simulador" replace />} />
                <Route path="/workout-lab" element={<Navigate to="/critical-power?tab=series" replace />} />
                <Route path="/academy" element={<DocumentsGuard><DocumentsPage /></DocumentsGuard>} />
                <Route path="/academy/documentos" element={<Navigate to="/academy" replace />} />
                <Route
                  path="/academy/fuerza"
                  element={
                    <RoleGuard roles={["admin", "coach", "self_coached"]}>
                      <StrengthTrainingPage />
                    </RoleGuard>
                  }
                />
                <Route path="/academy/insta" element={<RoleGuard roles={["admin"]}><InstaPage /></RoleGuard>} />
                <Route path="/academy/:articleId" element={<ArticlePage />} />
                <Route path="/academy/admin" element={<RoleGuard roles={["admin"]}><AcademyAdminPage /></RoleGuard>} />
                <Route path="/profile" element={<MyProfilePage />} />
                {/* Coach-only routes (page-level guard in each component) */}
                <Route path="/coach" element={<RoleGuard roles={["admin", "coach"]}><CoachPage /></RoleGuard>} />
                <Route path="/coach/:userId" element={<RoleGuard roles={["admin", "coach"]}><CoachPage /></RoleGuard>} />
                <Route path="/coach/:userId/activity/:activityId" element={<RoleGuard roles={["admin", "coach"]}><ActivityDetailPage readOnly /></RoleGuard>} />
                <Route path="/coach/:userId/sleep/:date" element={<RoleGuard roles={["admin", "coach"]}><SleepNightDetailPage /></RoleGuard>} />
                {/* Admin-only routes (page-level guard in each component) */}
                <Route path="/admin/coaches" element={<RoleGuard roles={["admin"]}><AdminCoachesPage /></RoleGuard>} />
                <Route path="/athletes" element={<RoleGuard roles={["admin"]}><AthletesPage /></RoleGuard>} />
                <Route path="/athletes/new" element={<RoleGuard roles={["admin"]}><AthleteFormPage /></RoleGuard>} />
                <Route path="/athletes/:userId" element={<RoleGuard roles={["admin"]}><AthleteFormPage /></RoleGuard>} />
                <Route path="/athletes/:userId/overview" element={<RoleGuard roles={["admin"]}><AdminAthleteDashboardPage /></RoleGuard>} />
                <Route path="/athletes/:userId/integrations" element={<RoleGuard roles={["admin"]}><AdminAthleteIntegrationsPage /></RoleGuard>} />
                <Route path="/athletes/:userId/training" element={<RoleGuard roles={["admin"]}><AdminAthleteTrainingPage /></RoleGuard>} />
                <Route path="/athletes/:userId/training/:activityId" element={<RoleGuard roles={["admin"]}><ActivityDetailPage /></RoleGuard>} />
                <Route path="/athletes/:userId/sleep/:date" element={<RoleGuard roles={["admin"]}><SleepNightDetailPage /></RoleGuard>} />
                <Route path="/ai-keys" element={<RoleGuard roles={["admin"]}><AdminAiKeysPage /></RoleGuard>} />
                <Route path="/admin/social" element={<RoleGuard roles={["admin"]}><SocialManagerPage /></RoleGuard>} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
