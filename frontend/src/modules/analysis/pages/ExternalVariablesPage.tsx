import { useState, useEffect } from "react";
import { Thermometer, Loader2, TrendingDown, TrendingUp, AlertCircle, FileDown } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import { api } from "@/shared/api";

interface TemperatureAnalysisData {
  summary: string[];
  stats: {
    optimal_temp?: string;
    heat_loss?: string;
    correlation?: string;
  };
  image_url: string;
  report_path: string;
}

export default function ExternalVariablesPage() {
  const [data, setData] = useState<TemperatureAnalysisData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  useEffect(() => {
    async function loadAnalysis() {
      try {
        setIsLoading(true);
        const response = await api.get<{ status: string; data: TemperatureAnalysisData }>(
          "/analysis/temperature"
        );
        setData(response.data.data);
        setError(null);
      } catch (err: any) {
        setError(err?.response?.data?.detail || "Error loading temperature analysis");
        console.error("Temperature analysis error:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadAnalysis();
  }, []);

  async function handleGenerateReport() {
    try {
      setIsGeneratingReport(true);
      
      // Request to generate PDF
      const response = await api.post("/analysis/comprehensive-report", {
        start_date: null, // últimos 90 días por defecto
        end_date: null,
        include_temperature: true,
        include_weekly_summary: true,
        include_ftp_progression: true,
      }, {
        responseType: 'blob', // Important for file download
      });

      // Create download link
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      
      // Generate filename with current date
      const today = new Date().toISOString().split('T')[0];
      link.setAttribute('download', `informe-comprensivo-${today}.pdf`);
      
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
    } catch (err: any) {
      console.error("Error generating report:", err);
      alert("Error al generar el informe. Ver consola para detalles.");
    } finally {
      setIsGeneratingReport(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHero
        badge="External Variables"
        title="Análisis de Variables Externas"
        description="Impacto de temperatura y otras variables ambientales en el rendimiento de entrenamiento"
        chips={["Temperatura", "Rendimiento", "Análisis", "Correlaciones"]}
      />

      {/* Action Buttons */}
      <div className="flex justify-end gap-3">
        <Button
          onClick={handleGenerateReport}
          disabled={isGeneratingReport}
          className="gap-2"
        >
          {isGeneratingReport ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generando PDF...
            </>
          ) : (
            <>
              <FileDown className="h-4 w-4" />
              Generar Informe PDF
            </>
          )}
        </Button>
      </div>

      {/* Temperature Analysis Section */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Thermometer className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold tracking-tight">Temperatura y Rendimiento</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Análisis del impacto de la temperatura ambiente en sesiones de ~2 horas durante el último año.
          Incluye correlaciones con potencia normalizada, frecuencia cardíaca y factor de intensidad.
        </p>

        {isLoading && (
          <Card>
            <CardContent className="py-12 flex items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Cargando análisis de temperatura...
            </CardContent>
          </Card>
        )}

        {error && (
          <Card className="border-destructive/50">
            <CardContent className="py-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-destructive">Error al cargar el análisis</p>
                  <p className="text-sm text-muted-foreground mt-1">{error}</p>
                  <p className="text-sm text-muted-foreground mt-2">
                    Ejecuta el script de análisis primero:{" "}
                    <code className="bg-muted px-1.5 py-0.5 rounded text-xs">
                      python backend/scripts/temp_analysis.py
                    </code>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {data && (
          <div className="space-y-4">
            {/* Executive Summary */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Resumen Ejecutivo</CardTitle>
                <CardDescription>
                  Hallazgos principales del análisis de temperatura
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {data.summary.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm">
                      <span className="text-primary shrink-0 mt-0.5">•</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            {/* Key Statistics */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {data.stats.optimal_temp && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-green-500" />
                      Temperatura Óptima
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{data.stats.optimal_temp}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Mejor rendimiento observado
                    </p>
                  </CardContent>
                </Card>
              )}

              {data.stats.heat_loss && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <TrendingDown className="h-4 w-4 text-red-500" />
                      Pérdida en Calor
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{data.stats.heat_loss}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Reducción en temperaturas altas
                    </p>
                  </CardContent>
                </Card>
              )}

              {data.stats.correlation && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <Thermometer className="h-4 w-4 text-blue-500" />
                      Correlación Temp-NP
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{data.stats.correlation}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Tendencia negativa observada
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Visualization */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Visualizaciones</CardTitle>
                <CardDescription>
                  4 gráficas: dispersión Temp-NP/HR, distribución por rango, serie temporal
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border overflow-hidden bg-muted/30">
                  <img
                    src={import.meta.env.VITE_API_BASE_URL + data.image_url}
                    alt="Temperature Analysis Visualization"
                    className="w-full h-auto"
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Análisis basado en 45 sesiones con datos de temperatura durante el último año.
                  Las gráficas muestran la relación entre temperatura ambiente y métricas de rendimiento
                  (potencia normalizada, frecuencia cardíaca, factor de intensidad).
                </p>
              </CardContent>
            </Card>

            {/* Recommendations */}
            <Card className="border-amber-300/60 bg-amber-50/30 dark:border-amber-500/40 dark:bg-amber-500/5">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  Recomendaciones
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 shrink-0 mt-0.5">•</span>
                    <span>
                      <strong>Entrenamientos de calidad en días frescos (10-15°C):</strong> 
                      {" "}Planifica sesiones de intervalos y umbrales en estas condiciones óptimas.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 shrink-0 mt-0.5">•</span>
                    <span>
                      <strong>Ajusta expectativas en calor ({">"}25°C):</strong> 
                      {" "}Reduce objetivos de potencia en un 8-10% y enfócate en volumen aeróbico.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 shrink-0 mt-0.5">•</span>
                    <span>
                      <strong>Hidratación y nutrición:</strong> 
                      {" "}Incrementa la ingesta de líquidos y electrolitos en días calurosos.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 shrink-0 mt-0.5">•</span>
                    <span>
                      <strong>Aclimatación gradual:</strong> 
                      {" "}Si entrenas regularmente en calor, permite 10-14 días de adaptación progresiva.
                    </span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Future Variables Placeholder */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-muted-foreground">
          Próximos Análisis
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Card className="opacity-60">
            <CardHeader>
              <CardTitle className="text-sm">Altitud y Rendimiento</CardTitle>
              <CardDescription className="text-xs">
                Impacto de la elevación en potencia y FC
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">Próximamente...</p>
            </CardContent>
          </Card>

          <Card className="opacity-60">
            <CardHeader>
              <CardTitle className="text-sm">Viento y Velocidad</CardTitle>
              <CardDescription className="text-xs">
                Efecto del viento en velocidad y consumo energético
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">Próximamente...</p>
            </CardContent>
          </Card>

          <Card className="opacity-60">
            <CardHeader>
              <CardTitle className="text-sm">Calidad del Aire</CardTitle>
              <CardDescription className="text-xs">
                Correlación de polución con rendimiento cardíaco
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">Próximamente...</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
