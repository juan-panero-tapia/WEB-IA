import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useCancelImportJob, useImportJobDetail, useImportTrainingFiles } from "@/modules/integrations/hooks/useIntegrations";

type Props = {
  open: boolean;
  onClose: () => void;
};

const ACCEPT = ".zip,.csv,.csv.gz,.fit,.fit.gz,.gpx,.gpx.gz";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function splitErrorLine(line: string) {
  const idx = line.indexOf(": ");
  if (idx === -1) return { file: "General", message: line };
  return {
    file: line.slice(0, idx),
    message: line.slice(idx + 2),
  };
}

export default function TrainingImportDialog({ open, onClose }: Props) {
  const importer = useImportTrainingFiles(null);
  const cancelImport = useCancelImportJob(null);
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [jobId, setJobId] = useState<number | null>(null);
  const [result, setResult] = useState<string>("");
  const [error, setError] = useState<string>("");
  const { data: job } = useImportJobDetail(null, jobId);

  const totalSize = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);

  useEffect(() => {
    if (!open) {
      setFiles([]);
      setJobId(null);
      setResult("");
      setError("");
    }
  }, [open]);

  useEffect(() => {
    if (!job) return;
    if (job.status === "completed") {
      const progress = job.progress;
      const parts = [
        `Importados: ${progress?.imported ?? job.records_synced ?? 0}`,
        `Streams: ${progress?.streams_written ?? 0}`,
      ];
      if ((progress?.skipped_old ?? 0) > 0) parts.push(`Antiguos omitidos: ${progress?.skipped_old}`);
      if ((progress?.skipped_invalid ?? 0) > 0) parts.push(`Invalidos: ${progress?.skipped_invalid}`);
      setResult(parts.join(" · "));
      setError(progress?.errors?.length ? progress.errors.slice(0, 5).join("\n") : "");
      queryClient.invalidateQueries({ queryKey: ["my-activities"] });
      queryClient.invalidateQueries({ queryKey: ["training-activities"] });
      queryClient.invalidateQueries({ queryKey: ["training-summary"] });
      queryClient.invalidateQueries({ queryKey: ["activity-detail"] });
      queryClient.invalidateQueries({ queryKey: ["activity-stream"] });
      queryClient.invalidateQueries({ queryKey: ["form-timeline"] });
      queryClient.invalidateQueries({ queryKey: ["form-summary"] });
      queryClient.invalidateQueries({ queryKey: ["power-curve"] });
    }
    if (job.status === "failed") {
      setError(job.progress?.errors?.join("\n") || job.error_message || "La importacion ha fallado.");
    }
    if (job.status === "cancelled") {
      setError(job.progress?.errors?.join("\n") || job.error_message || "Importacion cancelada.");
    }
  }, [job, queryClient]);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute("webkitdirectory", "");
      folderInputRef.current.setAttribute("directory", "");
    }
  }, [open]);

  const progress = job?.progress;
  const progressPercent = progress?.progress_percent ?? 0;
  const isRunning = job?.status === "pending" || job?.status === "running";
  const errorItems = useMemo(() => (progress?.errors ?? []).map(splitErrorLine), [progress?.errors]);

  if (!open) return null;

  function handlePicked(nextFiles: FileList | null) {
    if (!nextFiles) return;
    const picked = Array.from(nextFiles).filter((file) => file.size > 0);
    setFiles(picked);
    setResult("");
    setError("");
  }

  async function handleImport() {
    if (!files.length) {
      setError("Selecciona al menos un fichero CSV, FIT o GPX.");
      return;
    }
    setError("");
    setResult("");
    try {
      const queued = await importer.mutateAsync(files);
      setJobId(queued.job_id);
      setResult("Importacion lanzada. Preparando progreso...");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "No se pudo importar el historico.");
    }
  }

  async function handleCancel() {
    if (!jobId) return;
    try {
      await cancelImport.mutateAsync(jobId);
    } catch {
      setError("No se pudo cancelar la importacion.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl rounded-2xl border border-stone-200 bg-[linear-gradient(180deg,#fffdf8_0%,#fff 100%)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-stone-200 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">Training Archive</p>
              <h3 className="mt-1 text-xl font-semibold text-stone-900">Importar entrenamientos historicos</h3>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                Sube muchos archivos de golpe en formato CSV, FIT o GPX. La plataforma los integrara como actividades
                normales, con series segundo a segundo cuando el fichero lo permita.
              </p>
            </div>
            <button className="rounded-full px-3 py-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900" onClick={onClose}>
              x
            </button>
          </div>
        </div>

        <div className="space-y-5 px-6 py-6">
          <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50/80 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-stone-900">Archivos compatibles</p>
                <p className="text-sm text-stone-600">`.zip`, `.csv`, `.csv.gz`, `.fit`, `.fit.gz`, `.gpx`, `.gpx.gz`</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
                  Seleccionar ficheros
                </Button>
                <Button type="button" variant="outline" onClick={() => folderInputRef.current?.click()}>
                  Seleccionar carpeta
                </Button>
              </div>
            </div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => handlePicked(e.target.files)}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => handlePicked(e.target.files)}
            />
          </div>

          <div className="rounded-2xl bg-stone-900 px-4 py-3 text-stone-100">
            <p className="text-sm font-medium">Carga pensada para varios anos</p>
            <p className="mt-1 text-sm text-stone-300">
              Puedes subir una carpeta completa o un ZIP con cientos de entrenamientos. Se deduplican contra Garmin/Intervals
              y se conservan los streams mas ricos.
            </p>
          </div>

          {(jobId !== null || isRunning) && (
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-stone-900">Progreso de importacion</p>
                  <p className="text-sm text-stone-600">
                    Estado: {job?.status ?? "pending"}
                    {progress?.current_file ? ` · ${progress.current_file}` : ""}
                  </p>
                </div>
                <span className="text-sm font-semibold text-stone-700">{progressPercent}%</span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-stone-100">
                <div className="h-full rounded-full bg-[linear-gradient(90deg,#b45309_0%,#f59e0b_50%,#fcd34d_100%)] transition-all" style={{ width: `${progressPercent}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-stone-500">
                <span>Procesados: {progress?.processed_items ?? 0}/{progress?.total_items ?? 0}</span>
                <span>Importados: {progress?.imported ?? 0}</span>
                <span>Streams: {progress?.streams_written ?? 0}</span>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-stone-900">Resumen de seleccion</p>
                <p className="text-sm text-stone-600">
                  {files.length ? `${files.length} ficheros · ${formatSize(totalSize)}` : "Todavia no has seleccionado archivos"}
                </p>
              </div>
            </div>
            {files.length > 0 && (
              <div className="mt-4 max-h-52 space-y-2 overflow-y-auto pr-1">
                {files.slice(0, 120).map((file) => (
                  <div key={`${file.name}-${file.size}`} className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-sm">
                    <span className="truncate pr-3 text-stone-800">{file.webkitRelativePath || file.name}</span>
                    <span className="shrink-0 text-stone-500">{formatSize(file.size)}</span>
                  </div>
                ))}
                {files.length > 120 && <p className="text-xs text-stone-500">Mostrando 120 archivos. El resto tambien se importara.</p>}
              </div>
            )}
          </div>

          {result && <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{result}</div>}
          {error && <div className="whitespace-pre-wrap rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

          {errorItems.length > 0 && (
            <details className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
              <summary className="cursor-pointer list-none text-sm font-medium text-rose-800">
                Ver errores por fichero ({errorItems.length})
              </summary>
              <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
                {errorItems.map((item, index) => (
                  <div key={`${item.file}-${index}`} className="rounded-xl border border-rose-100 bg-white px-3 py-3 text-sm">
                    <p className="font-medium text-rose-900">{item.file}</p>
                    <p className="mt-1 whitespace-pre-wrap text-rose-700">{item.message}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 px-6 py-4">
          <p className="text-xs text-stone-500">Consejo: selecciona todos los archivos de la carpeta y deja terminar la importacion.</p>
          <div className="flex gap-3">
            {isRunning && jobId !== null && (
              <Button type="button" variant="outline" onClick={handleCancel} disabled={cancelImport.isPending}>
                {cancelImport.isPending ? "Cancelando..." : "Cancelar"}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose} disabled={importer.isPending || cancelImport.isPending}>
              Cerrar
            </Button>
            <Button type="button" onClick={handleImport} disabled={importer.isPending || cancelImport.isPending || isRunning || files.length === 0}>
              {importer.isPending || isRunning ? "Importando..." : "Integrar entrenamientos"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
