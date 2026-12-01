import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import { useSleepReport } from "@/modules/reports/hooks/useReports";
import SleepPhasesWidget from "@/modules/dashboard/widgets/SleepPhasesWidget";
import { SleepTableWidget, SleepHrvWidget } from "@/modules/dashboard/widgets/SleepDetailWidget";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

const PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

export default function SleepPage() {
  const [days, setDays] = useState(30);
  const { download: downloadPdf, isLoading: pdfLoading } = useSleepReport(days);

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Recovery"
        title="Sueño y recuperacion"
        description="Analiza fases de sueno, score y HRV con el mismo lenguaje visual del resto de la plataforma."
        chips={["Sueno", "HRV", "Recuperacion", "Score"]}
        actions={<div className="flex items-center gap-2">
          <div className="flex gap-1">
            {PERIOD_OPTIONS.map((o) => (
              <button
                key={o.value}
                onClick={() => setDays(o.value)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  days === o.value
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={downloadPdf} disabled={pdfLoading}>
            {pdfLoading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <FileDown className="h-4 w-4 mr-1.5" />
            )}
            PDF
          </Button>
        </div>}
      />

      {/* Phase distribution chart — controlled by page period */}
      <SleepPhasesWidget days={days} onDaysChange={setDays} />

      {/* HRV 2-week colored bar chart */}
      <SleepHrvWidget />

      {/* Daily detailed sleep table */}
      <SleepTableWidget days={days} onDaysChange={setDays} />
    </div>
  );
}
