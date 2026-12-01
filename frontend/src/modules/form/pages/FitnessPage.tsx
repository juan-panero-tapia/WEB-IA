import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import { useFitnessReport } from "@/modules/reports/hooks/useReports";
import FormTrendsWidget from "@/modules/dashboard/widgets/FormTrendsWidget";
import FormTSBWidget from "@/modules/dashboard/widgets/FormTSBWidget";
import PowerCurveWidget from "@/modules/dashboard/widgets/PowerCurveWidget";
import { TIME_RANGE_OPTIONS } from "@/shared/timeRanges";

const PERIOD_OPTIONS = TIME_RANGE_OPTIONS.map((o) => ({ label: o.label, value: o.days }));

export default function FitnessPage() {
  const [period, setPeriod] = useState(90);
  const { download: downloadPdf, isLoading: pdfLoading } = useFitnessReport(period >= 9999 ? 730 : period);

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Forma"
        title="Estado de forma y curva de potencia"
        description="Revisa PMC, TSB y potencia maxima con una lectura visual coherente con el resto del panel."
        chips={["PMC", "TSB", "Potencia", "HRV"]}
        actions={
          <div className="flex items-center gap-2">
          <div className="flex gap-1">
            {PERIOD_OPTIONS.map((o) => (
              <button
                key={o.value}
                onClick={() => setPeriod(o.value)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  period === o.value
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
          </div>
        }
      />

      {/* Charts — each widget receives the shared period so only one selector is shown */}
      <FormTrendsWidget period={period} onPeriodChange={setPeriod} />
      <FormTSBWidget period={period} onPeriodChange={setPeriod} />
      <PowerCurveWidget compact />
    </div>
  );
}
