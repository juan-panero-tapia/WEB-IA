import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Images } from "lucide-react";

import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import SectionHero from "@/shared/components/SectionHero";
import DocumentDetailPage from "./DocumentDetailPage";
import {
  useCategories,
  useDeleteInstagramPost,
  useInstagramPost,
  usePublishInstagramPost,
  useUnpublishInstagramPost,
} from "../hooks/useAcademy";

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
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
        if (!cancelled) setUrl(objectUrl);
      } catch {
        if (!cancelled) setUrl(null);
      }
    }

    load();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);

  return url;
}

function InstagramSlideCard({ assetId, title, text }: { assetId: number; title: string; text?: string }) {
  const imageUrl = useAuthedAssetUrl(assetId);

  return (
    <div className="overflow-hidden rounded-[1.5rem] border border-border/70 bg-background/80 shadow-sm">
      {imageUrl ? (
        <img src={imageUrl} alt={title} className="aspect-square w-full bg-muted object-cover" />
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

/** /academy/{id} → ficha de Instagram (/academy/doc-{id} se delega al documento). */
export default function ArticlePage() {
  const { articleId } = useParams<{ articleId: string }>();

  if (articleId?.startsWith("doc-")) {
    const parsed = parseInt(articleId.replace(/^doc-/, ""), 10);
    return <DocumentDetailPage docId={Number.isFinite(parsed) ? parsed : null} />;
  }

  if (articleId?.startsWith("ig-")) {
    const parsed = parseInt(articleId.replace(/^ig-/, ""), 10);
    return <InstagramDetail postId={Number.isFinite(parsed) ? parsed : null} />;
  }

  return <Navigate to="/academy" replace />;
}

function InstagramDetail({ postId }: { postId: number | null }) {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const { data: instagramPost, isLoading } = useInstagramPost(postId);
  const { data: categories = [] } = useCategories();
  const publishInstagram = usePublishInstagramPost();
  const unpublishInstagram = useUnpublishInstagramPost();
  const deleteInstagramPost = useDeleteInstagramPost();

  if (isLoading) {
    return (
      <div className="max-w-3xl space-y-4">
        <SectionHero
          badge="Academia · Insta"
          title="Publicación"
          description="Cargando publicación de Instagram."
          actions={
            <Button variant="ghost" size="sm" onClick={() => navigate("/academy/insta")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Insta
            </Button>
          }
        />
        <p className="text-sm text-muted-foreground">Cargando publicación…</p>
      </div>
    );
  }

  if (!instagramPost) {
    return (
      <div className="max-w-3xl space-y-4">
        <SectionHero
          badge="Academia · Insta"
          title="Publicación no encontrada"
          description="No se pudo localizar esta publicación de Instagram."
          actions={
            <Button variant="ghost" size="sm" onClick={() => navigate("/academy/insta")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Volver
            </Button>
          }
        />
      </div>
    );
  }

  const category = instagramPost.category_id
    ? categories.find((c) => c.id === instagramPost.category_id)
    : null;

  return (
    <div className="max-w-3xl space-y-6">
      <SectionHero
        badge="Academia · Insta"
        title={instagramPost.title}
        description={
          instagramPost.published_at
            ? `Publicado el ${fmtDate(instagramPost.published_at)}`
            : `Creado el ${fmtDate(instagramPost.created_at)}`
        }
        chips={[
          "Instagram",
          ...(category ? [category.name] : []),
          ...instagramPost.tags.slice(0, 3),
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate("/academy/insta")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Insta
            </Button>
            {isAdmin && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate(`/academy/admin?edit-instagram=${instagramPost.id}`)}
                >
                  Editar
                </Button>
                {instagramPost.status === "draft" ? (
                  <Button
                    size="sm"
                    onClick={() => publishInstagram.mutate(instagramPost.id)}
                    disabled={publishInstagram.isPending}
                  >
                    {publishInstagram.isPending ? "Publicando…" : "Publicar"}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => unpublishInstagram.mutate(instagramPost.id)}
                    disabled={unpublishInstagram.isPending}
                  >
                    {unpublishInstagram.isPending ? "Despublicando…" : "Volver a borrador"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="border-destructive/30 text-destructive hover:border-destructive/60 hover:text-destructive"
                  disabled={deleteInstagramPost.isPending}
                  onClick={() => {
                    if (!window.confirm("¿Borrar esta publicación? Esta acción no se puede deshacer.")) return;
                    deleteInstagramPost.mutate(instagramPost.id, {
                      onSuccess: () => navigate("/academy/insta"),
                    });
                  }}
                >
                  {deleteInstagramPost.isPending ? "Borrando…" : "Borrar"}
                </Button>
              </>
            )}
          </div>
        }
      />

      <article className="space-y-4">
        <header className="space-y-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-5 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {category && (
              <span className="rounded bg-accent/60 px-2 py-0.5 font-medium text-accent-foreground">
                {category.name}
              </span>
            )}
            <span className="rounded bg-orange-100 px-2 py-0.5 font-medium text-orange-700">
              Instagram
            </span>
            {isAdmin && instagramPost.status === "draft" && (
              <span className="rounded border border-yellow-200 bg-yellow-100 px-2 py-0.5 font-medium text-yellow-700">
                Borrador
              </span>
            )}
            {instagramPost.tags.map((tag) => (
              <span key={tag} className="rounded border px-1.5 py-0.5">
                {tag}
              </span>
            ))}
          </div>
          <h1 className="text-2xl font-bold leading-tight">{instagramPost.title}</h1>
          <p className="text-xs text-muted-foreground">
            {instagramPost.published_at
              ? `Publicado el ${fmtDate(instagramPost.published_at)}`
              : `Creado el ${fmtDate(instagramPost.created_at)}`}
          </p>
        </header>

        <div className="space-y-5 rounded-[1.5rem] border border-border/70 bg-background/80 p-5 shadow-sm backdrop-blur">
          {instagramPost.caption && (
            <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {instagramPost.caption}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/70 p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="rounded-full bg-orange-100 p-2 text-orange-700">
                <Images className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-medium">Carrusel de Instagram</p>
                <p className="text-xs text-muted-foreground">
                  {instagramPost.slide_count} diapositivas y PDF resumen
                </p>
              </div>
            </div>
            {instagramPost.pdf_asset && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadAuthedAsset(instagramPost.pdf_asset!.id, instagramPost.pdf_asset!.filename)
                }
              >
                <Download className="mr-1.5 h-4 w-4" />
                PDF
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
      </article>
    </div>
  );
}
