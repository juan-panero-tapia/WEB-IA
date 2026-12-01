import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { useMyStressTests } from "@/modules/stress_tests/hooks/useStressTests";

const TYPE_LABEL: Record<string, string> = {
  ramp: "Ramp", step: "Step / Lactate", incremental: "Incremental", field: "Field", custom: "Custom",
};

function formatDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("es-ES", { month: "short", day: "numeric", year: "numeric" });
}

export default function StressTestsWidget() {
  const navigate = useNavigate();
  const { data, isLoading } = useMyStressTests();
  const tests = (data?.data ?? []).slice(0, 5);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Tests de esfuerzo</CardTitle>
          <Button variant="outline" size="sm" onClick={() => navigate("/stress-tests/upload")}>
            + Subir test
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : tests.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm text-muted-foreground">Sin tests subidos aún.</p>
            <Button variant="outline" size="sm" onClick={() => navigate("/stress-tests/upload")}>
              Subir primer test
            </Button>
          </div>
        ) : (
          <div className="space-y-1">
            {tests.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-3 py-2.5 border-b last:border-0 cursor-pointer hover:bg-accent/30 rounded -mx-1 px-1 transition-colors"
                onClick={() => navigate(`/stress-tests/${t.id}`)}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{t.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(t.date)} · {TYPE_LABEL[t.test_type] ?? t.test_type}
                  </p>
                </div>
                {t.expected_values.length > 0 && (
                  <span className="text-xs text-muted-foreground shrink-0">
                    {t.expected_values.length} zonas
                  </span>
                )}
              </div>
            ))}
            {(data?.meta.total ?? 0) > 5 && (
              <button
                onClick={() => navigate("/stress-tests")}
                className="w-full text-xs text-muted-foreground hover:text-foreground pt-2 transition-colors"
              >
                Ver todos ({data?.meta.total} tests) →
              </button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
