import { useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useAthleteDocumentLink,
  useDeleteMyDocument,
  useMyDocuments,
  useUploadMyDocuments,
} from "../hooks/useAthleteDocuments";

function fmtSize(bytes: number) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function AthleteDocumentsSection() {
  const { data, isLoading } = useMyDocuments();
  const upload = useUploadMyDocuments();
  const link = useAthleteDocumentLink();
  const remove = useDeleteMyDocument();
  const inputRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState("Pruebas de esfuerzo");
  const [documentDate, setDocumentDate] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const docs = data?.items ?? [];
  const categories = data?.categories ?? [];
  const grouped = Array.from(new Set(docs.map((d) => d.category)));

  async function handleUpload() {
    setMessage("");
    setError("");
    if (files.length === 0) {
      setError("Selecciona al menos un PDF.");
      return;
    }
    try {
      const result = await upload.mutateAsync({ category, files, documentDate: documentDate || undefined });
      setMessage(
        `Subidos ${result.created + result.updated} PDF(s)${result.skipped.length ? ` · omitidos: ${result.skipped.join(", ")}` : ""}.`,
      );
      setFiles([]);
      if (inputRef.current) inputRef.current.value = "";
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "No se pudieron subir los documentos.");
    }
  }

  async function openDoc(id: number) {
    const url = await link.mutateAsync(id);
    window.open(url, "_blank", "noopener");
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Subir documentos de atleta</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Agrupa por temática (por ejemplo «Pruebas de esfuerzo») y sube varios PDF a la vez.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="doc-category">Temática</Label>
              <Input
                id="doc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                list="doc-categories"
                placeholder="Pruebas de esfuerzo"
              />
              <datalist id="doc-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="doc-date">Fecha (opcional)</Label>
              <Input
                id="doc-date"
                type="date"
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="doc-files">PDFs</Label>
            <Input
              id="doc-files"
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
            {files.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">{files.length} fichero(s) seleccionado(s).</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Button size="sm" onClick={handleUpload} disabled={upload.isPending}>
              {upload.isPending ? "Subiendo…" : "Subir PDFs"}
            </Button>
            {message && <p className="text-xs text-emerald-600">{message}</p>}
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando documentos…</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay documentos en tu ficha.</p>
      ) : (
        grouped.map((cat) => {
          const items = docs.filter((d) => d.category === cat);
          return (
            <Card key={cat}>
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="text-sm font-medium">
                  {cat} <span className="text-xs font-normal text-muted-foreground">({items.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="pb-3 px-4">
                <div className="divide-y">
                  {items.map((doc) => (
                    <div key={doc.id} className="flex items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-snug truncate">{doc.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {doc.document_date ? `${doc.document_date} · ` : ""}
                          {fmtSize(doc.size_bytes)} · PDF
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => openDoc(doc.id)} disabled={link.isPending}>
                        Abrir PDF
                      </Button>
                      <button
                        type="button"
                        onClick={() => remove.mutate(doc.id)}
                        disabled={remove.isPending}
                        className="text-muted-foreground hover:text-destructive text-sm px-1"
                        title="Eliminar"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
