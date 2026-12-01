import { Suspense, lazy, useEffect, useRef } from "react";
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
const WellnessPage = lazy(() => import("@/modules/wellness/pages/WellnessPage"));
const WeightPage = lazy(() => import("@/modules/weight/pages/WeightPage"));
const SleepPage = lazy(() => import("@/modules/sleep/pages/SleepPage"));
const SleepNightDetailPage = lazy(() => import("@/modules/sleep/pages/SleepNightDetailPage"));
const StressTestsPage = lazy(() => import("@/modules/stress_tests/pages/StressTestsPage"));
const StressTestUploadPage = lazy(() => import("@/modules/stress_tests/pages/StressTestUploadPage"));
const StressTestDetailPage = lazy(() => import("@/modules/stress_tests/pages/StressTestDetailPage"));
const DashboardPage = lazy(() => import("@/modules/dashboard/pages/DashboardPage"));
const TrainingPage = lazy(() => import("@/modules/training/pages/TrainingPage"));
const AdminAthleteTrainingPage = lazy(() => import("@/modules/training/pages/AdminAthleteTrainingPage"));
const ActivityDetailPage = lazy(() => import("@/modules/training/pages/ActivityDetailPage"));
const GarminWorkoutsPage = lazy(() => import("@/modules/training/pages/GarminWorkoutsPage"));
const StrengthTrainingPage = lazy(() => import("@/modules/strength/pages/StrengthTrainingPage"));
const CalendarioPage = lazy(() => import("@/modules/calendar/pages/CalendarioPage"));
const ReportsPage = lazy(() => import("@/modules/reports/pages/ReportsPage"));
const AcademyPage = lazy(() => import("@/modules/academy/pages/AcademyPage"));
const AcademyAdminPage = lazy(() => import("@/modules/academy/pages/AcademyAdminPage"));
const ArticlePage = lazy(() => import("@/modules/academy/pages/ArticlePage"));
const InstaPage = lazy(() => import("@/modules/academy/pages/InstaPage"));
const AdminAiKeysPage = lazy(() => import("@/modules/ai_chat/pages/AdminAiKeysPage"));
const ExternalVariablesPage = lazy(() => import("@/modules/analysis/pages/ExternalVariablesPage"));

const queryClient = new QueryClient();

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
                <Route path="/workouts" element={<GarminWorkoutsPage />} />
                <Route path="/strength" element={<StrengthTrainingPage />} />
                <Route path="/sleep" element={<SleepPage />} />
                <Route path="/sleep/:date" element={<SleepNightDetailPage />} />
                <Route path="/wellness" element={<WellnessPage />} />
                <Route path="/weight" element={<WeightPage />} />
                <Route path="/calendario" element={<CalendarioPage />} />
                <Route path="/stress-tests" element={<StressTestsPage />} />
                <Route path="/stress-tests/upload" element={<StressTestUploadPage />} />
                <Route path="/stress-tests/:testId" element={<StressTestDetailPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/analysis" element={<ExternalVariablesPage />} />
                <Route path="/academy" element={<AcademyPage />} />
                <Route path="/academy/insta" element={<InstaPage />} />
                <Route path="/academy/admin" element={<AcademyAdminPage />} />
                <Route path="/academy/web-:articleId" element={<ArticlePage />} />
                <Route path="/academy/:articleId" element={<ArticlePage />} />
                <Route path="/profile" element={<MyProfilePage />} />
                {/* Admin-only routes (page-level guard in each component) */}
                <Route path="/athletes" element={<AthletesPage />} />
                <Route path="/athletes/new" element={<AthleteFormPage />} />
                <Route path="/athletes/:userId" element={<AthleteFormPage />} />
                <Route path="/athletes/:userId/overview" element={<AdminAthleteDashboardPage />} />
                <Route path="/athletes/:userId/integrations" element={<AdminAthleteIntegrationsPage />} />
                <Route path="/athletes/:userId/training" element={<AdminAthleteTrainingPage />} />
                <Route path="/athletes/:userId/training/:activityId" element={<ActivityDetailPage />} />
                <Route path="/athletes/:userId/sleep/:date" element={<SleepNightDetailPage />} />
                <Route path="/ai-keys" element={<AdminAiKeysPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
