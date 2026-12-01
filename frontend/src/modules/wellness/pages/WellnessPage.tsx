import { useState } from "react";
import { FileDown, Loader2, Settings } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import { useWellnessReport } from "@/modules/reports/hooks/useReports";
import WellnessConfigDialog from "../components/WellnessConfigDialog";
import WellnessSurveyWidget from "@/modules/dashboard/widgets/WellnessSurveyWidget";
import TrainingCommentsWidget from "@/modules/dashboard/widgets/TrainingCommentsWidget";
import PerformanceFactorsWidget from "@/modules/dashboard/widgets/PerformanceFactorsWidget";
import MeasurementsWidget from "@/modules/dashboard/widgets/MeasurementsWidget";
import { useAthleteWellness, useMyWellness, useMyWellnessConfig, useWellnessConfig } from "../hooks/useWellness";
import { useActiveAthleteId } from "@/shared/activeAthlete";

function fmtDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", {
    weekday: "short", day: "numeric", month: "short",
  });
}

function WellnessHistoryCard() {
  const { data: globalConfig } = useWellnessConfig();
  const { data: myConfig } = useMyWellnessConfig();
  const activeAthleteId = useActiveAthleteId();
  const ownData = useMyWellness(1, 30, !activeAthleteId);
  const athleteData = useAthleteWellness(activeAthleteId ?? 0, 1, 30, !!activeAthleteId);
  const data = activeAthleteId ? athleteData.data : ownData.data;

  const resolvedFields = (myConfig ?? globalConfig)?.fields ?? [];
  const activeFields = resolvedFields.filter((f) => f.is_active).sort((a, b) => a.order - b.order);

  if (!data || data.data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Historial de encuestas</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide">
                <th className="pb-2 pr-4 font-medium">Fecha</th>
                {activeFields.map((f) => (
                  <th key={f.key} className="pb-2 pr-3 font-medium">{f.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.data.map((entry) => (
                <tr key={entry.id} className="border-b last:border-0">
                  <td className="py-2 pr-4 text-muted-foreground">{fmtDate(entry.date)}</td>
                  {activeFields.map((f) => (
                    <td key={f.key} className="py-2 pr-3 tabular-nums">
                      {f.type === "scale"
                        ? entry.values[f.key] ?? "—"
                        : f.type === "boolean"
                        ? (entry.values[f.key] ? "✓" : "✗")
                        : String(entry.values[f.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export default function WellnessPage() {
  const [configOpen, setConfigOpen] = useState(false);
  const activeAthleteId = useActiveAthleteId();
  const readOnly = activeAthleteId != null;
  const { download: downloadPdf, isLoading: pdfLoading } = useWellnessReport(30);

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Seguimiento"
        title="Seguimiento del deportista"
        description="Centraliza encuesta diaria, comentarios de entrenamiento, factores externos y mediciones personalizadas."
        chips={["Wellness", "Comentarios", "Factores", "Mediciones"]}
        actions={<div className="flex items-center gap-2">
          {!readOnly && (
            <>
              <Button variant="outline" size="sm" onClick={downloadPdf} disabled={pdfLoading}>
                {pdfLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <FileDown className="h-4 w-4 mr-1.5" />}
                PDF
              </Button>
              <Button
                variant="ghost" size="sm"
                onClick={() => setConfigOpen(true)}
                title="Configurar encuesta"
                className="text-white hover:text-white/90"
              >
                <Settings className="h-4 w-4 mr-1.5" />
                Configurar
              </Button>
            </>
          )}
        </div>}
      />

      {!readOnly && <WellnessSurveyWidget />}
      <TrainingCommentsWidget />
      <PerformanceFactorsWidget />
      {!readOnly && <MeasurementsWidget />}
      <WellnessHistoryCard />
      {!readOnly && <WellnessConfigDialog open={configOpen} onClose={() => setConfigOpen(false)} />}
    </div>
  );
}
