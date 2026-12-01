import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useAthleteDocumentLink, useUserDocuments } from "../hooks/useAthleteDocuments";

function fmtSize(bytes: number) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Vista de solo lectura de los documentos de un atleta (perfil y vista de entrenador). */
export default function AthleteDocumentsView({ userId }: { userId: number }) {
  const { data, isLoading } = useUserDocuments(userId);
  const link = useAthleteDocumentLink();

  async function openDoc(id: number) {
    const url = await link.mutateAsync(id);
    window.open(url, "_blank", "noopener");
  }

  const docs = data?.items ?? [];
  const grouped = Array.from(new Set(docs.map((d) => d.category)));

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Cargando documentos…</p>;
  }

  if (docs.length === 0) {
    return <p className="text-sm text-muted-foreground">Este atleta todavía no tiene documentos.</p>;
  }

  return (
    <div className="space-y-4">
      {grouped.map((category) => {
        const items = docs.filter((d) => d.category === category);
        return (
          <Card key={category}>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-medium">
                {category}{" "}
                <span className="text-xs font-normal text-muted-foreground">({items.length})</span>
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
                    <Button size="sm" onClick={() => openDoc(doc.id)} disabled={link.isPending}>
                      Abrir PDF
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
