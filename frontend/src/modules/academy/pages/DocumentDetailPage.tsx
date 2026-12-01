import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Download, FileText, FolderInput, Trash2 } from "lucide-react";

import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import SectionHero from "@/shared/components/SectionHero";
import {
  useDeleteDocument,
  useDocumentDetail,
  useDocumentLink,
  useDocuments,
  useMoveDocument,
} from "../hooks/useAcademy";

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function fmtSize(bytes: number) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Detalle de un documento con la misma estructura que /academy/ig-{id}. */
export default function DocumentDetailPage({ docId }: { docId: number | null }) {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const { data: doc, isLoading } = useDocumentDetail(docId);
  const { data: docsData } = useDocuments();
  const courses = useMemo(
    () =>
      Array.from(new Set((docsData?.items ?? []).map((d) => d.course))).sort((a, b) =>
        a.localeCompare(b, "es"),
      ),
    [docsData],
  );
  const link = useDocumentLink();
  const moveDocument = useMoveDocument();
  const deleteDocument = useDeleteDocument();

  const [openUrl, setOpenUrl] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveTarget, setMoveTarget] = useState("");
  const [moveError, setMoveError] = useState("");
  const [actionError, setActionError] = useState("");

  async function openPdf() {
    if (!doc) return;
    try {
      const url = await link.mutateAsync(doc.id);
      setOpenUrl(url);
      window.open(url, "_blank", "noopener");
    } catch {
      setActionError("No se pudo abrir el PDF.");
    }
  }

  async function downloadPdf() {
    if (!doc) return;
    try {
      const url = await link.mutateAsync(doc.id);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setActionError("No se pudo descargar el PDF.");
    }
  }

  function openMove() {
    if (!doc) return;
    setMoveError("");
    setMoveTarget(doc.course);
    setMoving(true);
  }

  async function confirmMove() {
    if (!doc) return;
    const target = moveTarget.trim();
    if (!target) {
      setMoveError("Indica la carpeta de destino.");
      return;
    }
    try {
      await moveDocument.mutateAsync({ id: doc.id, course: target });
      setMoving(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setMoveError(typeof detail === "string" ? detail : "No se pudo mover el documento.");
    }
  }

  function handleDelete() {
    if (!doc) return;
    if (!window.confirm(`¿Eliminar «${doc.title}»? Se borrará el PDF de la biblioteca.`)) return;
    deleteDocument.mutate(doc.id, { onSuccess: () => navigate("/academy") });
  }

  if (isLoading) {
    return (
      <div className="max-w-3xl space-y-4">
        <SectionHero
          badge="Academia · Documento"
          title="Documento"
          description="Cargando documento de la biblioteca."
          actions={
            <Button variant="ghost" size="sm" onClick={() => navigate("/academy")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Documentos
            </Button>
          }
        />
        <p className="text-sm text-muted-foreground">Cargando documento…</p>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="max-w-3xl space-y-4">
        <SectionHero
          badge="Academia · Documento"
          title="Documento no encontrado"
          description="No se pudo localizar este documento en la biblioteca."
          actions={
            <Button variant="ghost" size="sm" onClick={() => navigate("/academy")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Volver
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <SectionHero
        badge="Academia · Documento"
        title={doc.title}
        description={`${doc.course} · ${fmtSize(doc.size_bytes)} · PDF`}
        chips={[doc.course, "PDF", ...doc.tags.slice(0, 3)]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate("/academy")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Documentos
            </Button>
            <Button size="sm" onClick={openPdf} disabled={link.isPending}>
              Abrir PDF
            </Button>
            <Button variant="outline" size="sm" onClick={downloadPdf} disabled={link.isPending}>
              <Download className="mr-1.5 h-4 w-4" />
              Descargar
            </Button>
            {isAdmin && (
              <>
                <Button variant="outline" size="sm" onClick={openMove}>
                  <FolderInput className="mr-1.5 h-4 w-4" />
                  Mover
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-destructive/30 text-destructive hover:border-destructive/60 hover:text-destructive"
                  onClick={handleDelete}
                  disabled={deleteDocument.isPending}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  {deleteDocument.isPending ? "Borrando…" : "Borrar"}
                </Button>
              </>
            )}
          </div>
        }
      />

      <article className="space-y-4">
        <header className="space-y-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-5 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded bg-accent/60 px-2 py-0.5 font-medium text-accent-foreground">
              {doc.course}
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">PDF</span>
            {doc.tags.map((tag) => (
              <span key={tag} className="rounded border px-1.5 py-0.5">
                #{tag}
              </span>
            ))}
          </div>
          <h1 className="text-2xl font-bold leading-tight">{doc.title}</h1>
          <p className="text-xs text-muted-foreground">
            {fmtSize(doc.size_bytes)} · añadido el {fmtDate(doc.created_at)}
          </p>
        </header>

        {actionError && (
          <p className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-2 text-sm text-destructive">
            {actionError}
          </p>
        )}

        <div className="space-y-5 rounded-[1.5rem] border border-border/70 bg-background/80 p-5 shadow-sm backdrop-blur">
          {doc.summary && (
            <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
              <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">{doc.summary}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/70 p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="rounded-full bg-primary/10 p-2 text-primary">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-medium">{doc.filename}</p>
                <p className="text-xs text-muted-foreground">
                  {fmtSize(doc.size_bytes)} · documento PDF
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={openPdf} disabled={link.isPending}>
                Abrir PDF
              </Button>
              <Button variant="outline" size="sm" onClick={downloadPdf} disabled={link.isPending}>
                <Download className="mr-1.5 h-4 w-4" />
                Descargar
              </Button>
            </div>
          </div>

          {doc.tags.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Hashtags
              </p>
              <div className="flex flex-wrap gap-1.5">
                {doc.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {openUrl && (
          <p className="text-xs text-muted-foreground">
            Si el PDF no se ha abierto en otra pestaña,{" "}
            <a className="underline" href={openUrl} target="_blank" rel="noopener noreferrer">
              pulsa aquí
            </a>
            .
          </p>
        )}
      </article>

      {moving && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setMoving(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-background p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-semibold">Mover documento</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{doc.title}</p>
            <div className="mt-3 space-y-1">
              <Label htmlFor="detail-move-course">Carpeta de destino</Label>
              <Input
                id="detail-move-course"
                value={moveTarget}
                onChange={(e) => setMoveTarget(e.target.value)}
                list="detail-move-courses"
                placeholder="Congresos Florencia 2024"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") void confirmMove();
                }}
              />
              <datalist id="detail-move-courses">
                {courses.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <p className="text-[11px] text-muted-foreground">
                Elige una carpeta existente o escribe una nueva; se creará automáticamente.
              </p>
            </div>
            {moveError && <p className="mt-2 text-xs text-destructive">{moveError}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setMoving(false)}>
                Cancelar
              </Button>
              <Button size="sm" onClick={confirmMove} disabled={moveDocument.isPending}>
                {moveDocument.isPending ? "Moviendo…" : "Mover"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
