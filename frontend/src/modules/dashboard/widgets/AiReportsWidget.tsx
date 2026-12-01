import { Bot, FileDown, Loader2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { useAiReports, useDownloadAiReport } from "@/modules/ai_chat/hooks/useAiChat";
import { useTrainingAthleteId } from "@/modules/training/athleteContext";

function AiReportItem({ report }: { report: { id: number; title: string; filename: string; created_at: string } }) {
  const { download, isLoading } = useDownloadAiReport();

  return (
    <div className="flex items-center justify-between gap-2 py-1.5 border-b last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{report.title}</p>
        <p className="text-xs text-muted-foreground">
          {new Date(report.created_at).toLocaleDateString("es-ES", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      </div>
      <button
        onClick={() => download(report.id, report.filename)}
        disabled={isLoading}
        className="shrink-0 p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-primary transition-colors"
        aria-label="Descargar"
      >
        {isLoading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <FileDown className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}

export default function AiReportsWidget() {
  const { data: reports, isLoading } = useAiReports(useTrainingAthleteId());

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          Informes IA
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando…
          </div>
        ) : !reports?.length ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            Sin informes IA. Usa el chatbot para generar uno.
          </p>
        ) : (
          <div>
            {reports.slice(0, 5).map((r) => (
              <AiReportItem key={r.id} report={r} />
            ))}
            {reports.length > 5 && (
              <p className="text-xs text-muted-foreground text-center pt-2">
                +{reports.length - 5} más en Informes
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
