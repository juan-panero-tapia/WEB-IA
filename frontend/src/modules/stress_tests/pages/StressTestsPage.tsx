import { useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import { useDeleteStressTest, useMyStressTests } from "../hooks/useStressTests";
import type { StressTest } from "../types";

const TYPE_LABEL: Record<string, string> = {
  ramp: "Ramp", step: "Step / Lactate", incremental: "Incremental", field: "Field", custom: "Custom",
};

function formatDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function TestRow({ test, onView, onDelete }: { test: StressTest; onView: () => void; onDelete: () => void }) {
  return (
    <div className="flex items-center gap-4 py-3 border-b last:border-0">
      <div className="flex-1 min-w-0">
        <button onClick={onView} className="text-sm font-medium hover:underline text-left truncate block">
          {test.name}
        </button>
        <p className="text-xs text-muted-foreground mt-0.5">
          {formatDate(test.date)} · {TYPE_LABEL[test.test_type] ?? test.test_type} · {test.point_count} points
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {test.has_analysis && (
          <span className="text-xs rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-2 py-0.5 font-medium">
            CPET ✓
          </span>
        )}
        {test.expected_values.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {test.expected_values.length} target{test.expected_values.length !== 1 ? "s" : ""}
          </span>
        )}
        <Button variant="outline" size="sm" onClick={onView}>View</Button>
        <button
          onClick={onDelete}
          className="text-xs text-muted-foreground hover:text-destructive transition-colors px-1"
          title="Delete test"
        >
          ×
        </button>
      </div>
    </div>
  );
}

export default function StressTestsPage() {
  const navigate = useNavigate();
  const { data, isLoading } = useMyStressTests();
  const deleteTest = useDeleteStressTest();

  const tests = data?.data ?? [];

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Stress Lab"
        title="Tests de esfuerzo"
        description="Sube, revisa y compara pruebas de esfuerzo dentro de un entorno visual alineado con el resto del panel."
        chips={["CPET", "Ramp", "Lactato", "Analisis"]}
        actions={<Button onClick={() => navigate("/stress-tests/upload")}>Upload test</Button>}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Test History</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : tests.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-muted-foreground">No tests uploaded yet.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => navigate("/stress-tests/upload")}>
                Upload your first test
              </Button>
            </div>
          ) : (
            tests.map((t) => (
              <TestRow
                key={t.id}
                test={t}
                onView={() => navigate(`/stress-tests/${t.id}`)}
                onDelete={() => {
                  if (confirm(`Delete "${t.name}"?`)) deleteTest.mutate(t.id);
                }}
              />
            ))
          )}
        </CardContent>
      </Card>

      {data && data.meta.total > data.meta.per_page && (
        <p className="text-xs text-muted-foreground text-center">
          Showing {tests.length} of {data.meta.total} tests
        </p>
      )}
    </div>
  );
}
