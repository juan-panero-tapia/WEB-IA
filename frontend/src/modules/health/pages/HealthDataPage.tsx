import { Suspense, lazy } from "react";
import { useSearchParams } from "react-router-dom";
import { Moon, Scale, ClipboardList } from "lucide-react";

const SleepPage = lazy(() => import("@/modules/sleep/pages/SleepPage"));
const WeightPage = lazy(() => import("@/modules/weight/pages/WeightPage"));
const WellnessPage = lazy(() => import("@/modules/wellness/pages/WellnessPage"));

type HealthTab = "sleep" | "weight" | "wellness";

const TABS: { id: HealthTab; label: string; icon: typeof Moon }[] = [
  { id: "sleep", label: "Sueño", icon: Moon },
  { id: "weight", label: "Peso", icon: Scale },
  { id: "wellness", label: "Seguimiento", icon: ClipboardList },
];

function TabFallback() {
  return (
    <div className="flex min-h-[220px] items-center justify-center rounded-[1.5rem] border border-border/70 bg-background/80 px-5 py-4 text-sm text-muted-foreground shadow-sm backdrop-blur">
      Cargando datos de salud...
    </div>
  );
}

export default function HealthDataPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("tab");
  const tab: HealthTab =
    requested === "weight" ? "weight" : requested === "wellness" ? "wellness" : "sleep";

  function setTab(next: HealthTab) {
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-700 dark:text-cyan-300">
            Salud
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">Salud</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Sueño, recuperación y peso corporal unificados en un solo apartado.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Apartados de datos de salud"
          className="flex items-center gap-1 rounded-xl border border-border bg-muted/30 p-1"
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setTab(id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <Suspense fallback={<TabFallback />}>
        {tab === "sleep" ? <SleepPage /> : tab === "weight" ? <WeightPage /> : <WellnessPage />}
      </Suspense>
    </div>
  );
}
