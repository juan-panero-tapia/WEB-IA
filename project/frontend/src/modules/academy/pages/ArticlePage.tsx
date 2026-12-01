import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, ExternalLink, Globe, Images } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import {
  useArticle,
  useCategories,
  useDeleteWebLink,
  useInstagramPost,
  usePublishArticle,
  usePublishInstagramPost,
  usePublishWebLink,
  useUnpublishArticle,
  useUnpublishInstagramPost,
  useUnpublishWebLink,
  useDeleteArticle,
  useDeleteInstagramPost,
  useWebLink,
} from "../hooks/useAcademy";

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString("es-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

function MarkdownBody({ body }: { body: string }) {
  const lines = body.split("\n");
  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith("### ")) {
      elements.push(<h3 key={i} className="text-base font-semibold mt-5 mb-1.5">{line.slice(4)}</h3>);
    } else if (line.startsWith("## ")) {
      elements.push(<h2 key={i} className="text-lg font-semibold mt-6 mb-2">{line.slice(3)}</h2>);
    } else if (line.startsWith("# ")) {
      elements.push(<h1 key={i} className="text-xl font-bold mt-6 mb-2">{line.slice(2)}</h1>);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].startsWith("- ") || lines[i].startsWith("* "))) {
        items.push(lines[i].slice(2));
        i++;
      }
      elements.push(
        <ul key={i} className="list-disc list-inside space-y-1 my-3 text-sm text-foreground">
          {items.map((item, j) => <li key={j}>{item}</li>)}
        </ul>
      );
      continue;
    } else if (/^\d+\. /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\. /, ""));
        i++;
      }
      elements.push(
        <ol key={i} className="list-decimal list-inside space-y-1 my-3 text-sm text-foreground">
          {items.map((item, j) => <li key={j}>{item}</li>)}
        </ol>
      );
      continue;
    } else if (line.startsWith("---")) {
      elements.push(<hr key={i} className="my-4 border-border" />);
    } else if (line.trim() === "") {
      elements.push(<div key={i} className="h-2" />);
    } else {
      elements.push(
        <p key={i} className="text-sm leading-relaxed text-foreground">{line}</p>
      );
    }
    i++;
  }

  return <div className="space-y-0.5">{elements}</div>;
}

async function fetchAuthedAsset(assetId: number): Promise<Blob> {
  const token = localStorage.getItem("access_token");
  const res = await fetch(`/api/v1/academy/instagram-assets/${assetId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`No se pudo cargar el recurso (${res.status})`);
  }
  return res.blob();
}

function useAuthedAssetUrl(assetId: number | null) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;

    async function load() {
      if (!assetId) {
        setUrl(null);
        return;
      }
      try {
        const blob = await fetchAuthedAsset(assetId);
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setUrl(objectUrl);
        }
      } catch {
        if (!cancelled) {
          setUrl(null);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [assetId]);

  return url;
}

function InstagramSlideCard({ assetId, title, text }: { assetId: number; title: string; text?: string }) {
  const imageUrl = useAuthedAssetUrl(assetId);

  return (
    <div className="overflow-hidden rounded-[1.5rem] border border-border/70 bg-background/80 shadow-sm">
      {imageUrl ? (
        <img src={imageUrl} alt={title} className="aspect-square w-full object-cover bg-muted" />
      ) : (
        <div className="flex aspect-square w-full items-center justify-center bg-muted text-sm text-muted-foreground">
          Cargando imagen…
        </div>
      )}
      <div className="space-y-2 p-4">
        <p className="text-sm font-semibold">{title}</p>
        {text && <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>}
      </div>
    </div>
  );
}

async function downloadAuthedAsset(assetId: number, filename: string) {
  const blob = await fetchAuthedAsset(assetId);
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export default function ArticlePage() {
  const { articleId } = useParams<{ articleId: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const isInstagram = !!articleId?.startsWith("ig-");
  const isWeb = !!articleId?.startsWith("web-");
  const numericId = articleId ? parseInt(articleId.replace(/^(ig-|web-)/, ""), 10) : null;

  const { data: article, isLoading } = useArticle(!isInstagram && !isWeb ? numericId : null);
  const { data: instagramPost, isLoading: isLoadingInstagram } = useInstagramPost(isInstagram ? numericId : null);
  const { data: webLink, isLoading: isLoadingWebLink } = useWebLink(isWeb ? numericId : null);
  const { data: categories = [] } = useCategories();
  const publish = usePublishArticle();
  const unpublish = useUnpublishArticle();
  const publishInstagram = usePublishInstagramPost();
  const unpublishInstagram = useUnpublishInstagramPost();
  const publishWebLink = usePublishWebLink();
  const unpublishWebLink = useUnpublishWebLink();
  const deleteArticle = useDeleteArticle();
  const deleteInstagramPost = useDeleteInstagramPost();
  const deleteWebLink = useDeleteWebLink();

  const item = isInstagram ? instagramPost : isWeb ? webLink : article;
  const category = item?.category_id
    ? categories.find((c) => c.id === item.category_id)
    : null;

  if (isLoading || isLoadingInstagram || isLoadingWebLink) {
    return (
      <div className="max-w-3xl space-y-4">
        <SectionHero badge="Academy Detail" title="Recurso" description="Cargando contenido de academia." chips={["Academy", "Articulo", "Insta", "Web"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate("/academy")}>← Academia</Button>} />
        <p className="text-sm text-muted-foreground">Cargando recurso…</p>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="max-w-3xl space-y-4">
        <SectionHero badge="Academy Detail" title="Recurso no encontrado" description="No se pudo localizar este contenido de academia." chips={["Academy", "Articulo", "Insta", "Web"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate("/academy")}><ArrowLeft className="h-4 w-4 mr-1.5" />Volver</Button>} />
        <p className="text-sm text-muted-foreground">Recurso no encontrado.</p>
      </div>
    );
  }

  const publishAction = isInstagram ? publishInstagram : isWeb ? publishWebLink : publish;
  const unpublishAction = isInstagram ? unpublishInstagram : isWeb ? unpublishWebLink : unpublish;
  const editTarget = isInstagram
    ? `/academy/admin?edit-instagram=${item.id}`
    : isWeb
      ? `/academy/admin?edit-web=${item.id}`
      : `/academy/admin?edit=${item.id}`;
  const deleteAction = isInstagram ? deleteInstagramPost : isWeb ? deleteWebLink : deleteArticle;
  const deleteBackTarget = "/academy";
  const kindLabel = isInstagram ? "Instagram" : isWeb ? "Web" : "Articulo";
  const sourceText = isInstagram ? instagramPost?.source_url : isWeb ? webLink?.url : article?.source_info;

  return (
    <div className="max-w-3xl space-y-6">
      <SectionHero badge="Academy Detail" title={item.title} description={item.published_at ? `Publicado el ${fmtDate(item.published_at)}` : `Creado el ${fmtDate(item.created_at)}`} chips={[kindLabel, ...(category ? [category.name] : []), ...item.tags.slice(0, 3)]} actions={<><Button variant="ghost" size="sm" onClick={() => navigate("/academy")}><ArrowLeft className="h-4 w-4 mr-1.5" />Academia</Button>{isWeb && webLink?.url && <Button variant="outline" size="sm" onClick={() => window.open(webLink.url, "_blank", "noopener,noreferrer")}><ExternalLink className="h-4 w-4 mr-1.5" />Abrir web</Button>}{isAdmin && <div className="flex items-center gap-2"><Button variant="outline" size="sm" onClick={() => navigate(editTarget)}>Editar</Button>{item.status === "draft" ? <Button size="sm" onClick={() => publishAction.mutate(item.id)} disabled={publishAction.isPending}>{publishAction.isPending ? "Publicando…" : "Publicar"}</Button> : <Button variant="outline" size="sm" onClick={() => unpublishAction.mutate(item.id)} disabled={unpublishAction.isPending}>{unpublishAction.isPending ? "Despublicando…" : "Volver a borrador"}</Button>}<Button variant="outline" size="sm" className="text-destructive hover:text-destructive border-destructive/30 hover:border-destructive/60" disabled={deleteAction.isPending} onClick={() => { if (!window.confirm("¿Borrar esta publicación? Esta acción no se puede deshacer.")) return; deleteAction.mutate(item.id, { onSuccess: () => navigate(deleteBackTarget) }); }}>{deleteAction.isPending ? "Borrando…" : "Borrar"}</Button></div>}</>} />

      <article className="space-y-4">
        <header className="space-y-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-5 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {category && (
              <span className="rounded bg-accent/60 px-2 py-0.5 text-accent-foreground font-medium">
                {category.name}
              </span>
            )}
            <span className={`rounded px-2 py-0.5 font-medium ${
              isInstagram ? "bg-orange-100 text-orange-700" : isWeb ? "bg-cyan-100 text-cyan-700" : "bg-slate-100 text-slate-700"
            }`}>
              {isInstagram ? "Instagram" : isWeb ? "Web" : "Articulo"}
            </span>
            {isAdmin && item.status === "draft" && (
              <span className="rounded bg-yellow-100 text-yellow-700 border border-yellow-200 px-2 py-0.5 font-medium">
                Borrador
              </span>
            )}
            {item.tags.map((tag) => (
              <span key={tag} className="rounded border px-1.5 py-0.5">{tag}</span>
            ))}
          </div>
          <h1 className="text-2xl font-bold leading-tight">{item.title}</h1>
          <p className="text-xs text-muted-foreground">
            {item.published_at
              ? `Publicado el ${fmtDate(item.published_at)}`
              : `Creado el ${fmtDate(item.created_at)}`}
          </p>
          {sourceText && (
            <p className="text-xs text-muted-foreground italic">{isWeb ? "Origen" : "Fuente"}: {sourceText}</p>
          )}
        </header>

        <div className="rounded-[1.5rem] border border-border/70 bg-background/80 p-5 shadow-sm backdrop-blur">
          {isInstagram && instagramPost ? (
            <div className="space-y-5">
              {instagramPost.caption && (
                <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
                  <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">{instagramPost.caption}</p>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/70 p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-orange-100 p-2 text-orange-700">
                    <Images className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Carrusel de Instagram</p>
                    <p className="text-xs text-muted-foreground">{instagramPost.slide_count} diapositivas y PDF resumen</p>
                  </div>
                </div>
                {instagramPost.pdf_asset && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => downloadAuthedAsset(instagramPost.pdf_asset!.id, instagramPost.pdf_asset!.filename)}
                  >
                    <Download className="mr-1.5 h-4 w-4" />PDF
                  </Button>
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {instagramPost.slides.map((slide, index) => {
                  const note = instagramPost.slide_notes[index];
                  return (
                    <InstagramSlideCard
                      key={slide.id}
                      assetId={slide.id}
                      title={note?.title || `Diapositiva ${index + 1}`}
                      text={note?.text}
                    />
                  );
                })}
              </div>
            </div>
          ) : article?.body ? (
            <div className="rounded-[1.25rem] bg-background/40 p-1">
              <MarkdownBody body={article.body} />
            </div>
          ) : isWeb && webLink ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/70 p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-cyan-100 p-2 text-cyan-700">
                    <Globe className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Referencia web de Academia</p>
                    <p className="text-xs text-muted-foreground">
                      {webLink.read_status === "ready"
                        ? "Contenido leido y disponible para la IA"
                        : webLink.read_status === "error"
                          ? "La lectura necesita revision"
                          : "Pendiente de lectura automatica"}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(webLink.url, "_blank", "noopener,noreferrer")}
                >
                  <ExternalLink className="mr-1.5 h-4 w-4" />Abrir fuente
                </Button>
              </div>

              {webLink.notes && (
                <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
                  <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">{webLink.notes}</p>
                </div>
              )}

              {webLink.read_error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                  {webLink.read_error}
                </div>
              )}

              {webLink.content_text ? (
                <div className="rounded-[1.25rem] bg-background/40 p-1">
                  <div className="space-y-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {webLink.content_text}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic">Sin contenido leido todavia.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground italic">Sin contenido todavía.</p>
          )}
        </div>
      </article>
    </div>
  );
}
