import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FileText, FolderInput, FolderTree, Instagram, Sparkles, Trash2 } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import SectionHero from "@/shared/components/SectionHero";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useCategories,
  useCreateCategory,
  useCreateInstagramPost,
  useDeleteDocument,
  useDocuments,
  useDocumentLink,
  useMoveDocument,
  useReindexDocuments,
  useUploadDocuments,
  useDeleteCategory,
  useDeleteInstagramPost,
  useImportInstagramPost,
  useInstagramPost,
  useInstagramPosts,
  usePublishInstagramPost,
  useUnpublishInstagramPost,
  useUpdateCategory,
  useUpdateInstagramPost,
} from "../hooks/useAcademy";
import type { AcademyCategory, AcademyDocument, InstagramPostSummary, InstagramSlideNote } from "../types";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

function normalizeMultilineList(value: string): string[] {
  return value.split("\n").map((item) => item.trim()).filter(Boolean);
}

function parseSlideNotes(value: string): InstagramSlideNote[] {
  return value
    .split("\n\n")
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block, index) => {
      const [firstLine, ...rest] = block.split("\n");
      const title = firstLine.trim() || `Diapositiva ${index + 1}`;
      const text = rest.join("\n").trim();
      return { title, text };
    });
}

function formatSlideNotes(notes: InstagramSlideNote[]): string {
  return notes
    .map((note) => [note.title, note.text].filter(Boolean).join("\n"))
    .join("\n\n");
}

// ── Category form ─────────────────────────────────────────────────────────────

function CategoryForm({
  initial,
  categories,
  onDone,
}: {
  initial?: AcademyCategory;
  categories: AcademyCategory[];
  onDone: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [parentId, setParentId] = useState<string>(initial?.parent_id ? String(initial.parent_id) : "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [order, setOrder] = useState(String(initial?.order ?? 0));
  const [slugManual, setSlugManual] = useState(!!initial);
  const [error, setError] = useState("");

  const create = useCreateCategory();
  const update = useUpdateCategory();

  function handleNameChange(val: string) {
    setName(val);
    if (!slugManual) setSlug(slugify(val));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const body = {
      name, slug,
      parent_id: parentId ? parseInt(parentId, 10) : null,
      description: description || null,
      order: parseInt(order, 10) || 0,
    };
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, ...body });
      } else {
        await create.mutateAsync(body);
      }
      onDone();
    } catch {
      setError("Error al guardar la categoría");
    }
  }

  const isPending = create.isPending || update.isPending;
  const eligible = categories.filter((c) => !initial || c.id !== initial.id);

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Nombre *</Label>
          <Input value={name} onChange={(e) => handleNameChange(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label>Slug *</Label>
          <Input
            value={slug}
            onChange={(e) => { setSlug(e.target.value); setSlugManual(true); }}
            required pattern="[a-z0-9-]+"
            placeholder="mi-categoria"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Categoría padre</Label>
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Sin padre (nivel raíz)</option>
            {eligible.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label>Orden</Label>
          <Input type="number" value={order} onChange={(e) => setOrder(e.target.value)} min={0} />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Descripción (opcional)</Label>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Guardando…" : (initial ? "Actualizar" : "Crear categoría")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}

function InstagramPostForm({
  postId,
  categories,
  onDone,
}: {
  postId?: number;
  categories: AcademyCategory[];
  onDone: () => void;
}) {
  const { data: existing } = useInstagramPost(postId ?? null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [caption, setCaption] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tags, setTags] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceInfo, setSourceInfo] = useState("");
  const [domDump, setDomDump] = useState("");
  const [slideUrls, setSlideUrls] = useState("");
  const [slideNotes, setSlideNotes] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setSlug(existing.slug);
      setCaption(existing.caption ?? "");
      setCategoryId(existing.category_id ? String(existing.category_id) : "");
      setTags(existing.tags.join(", "));
      setSourceUrl(existing.source_url);
      setSourceInfo(existing.source_info ?? "");
      setSlideUrls(existing.slides.map((slide) => slide.source_url ?? "").filter(Boolean).join("\n"));
      setSlideNotes(formatSlideNotes(existing.slide_notes));
      setSlugManual(true);
    }
  }, [existing]);

  const create = useCreateInstagramPost();
  const update = useUpdateInstagramPost();

  function handleTitleChange(val: string) {
    setTitle(val);
    if (!slugManual) setSlug(slugify(val));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    const parsedSlideUrls = normalizeMultilineList(slideUrls);
    const parsedSlideNotes = parseSlideNotes(slideNotes);

    try {
      if (postId) {
        await update.mutateAsync({
          id: postId,
          title,
          slug,
          caption: caption || null,
          category_id: categoryId ? parseInt(categoryId, 10) : null,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          source_url: sourceUrl,
          source_info: sourceInfo || null,
          dom_dump: domDump || undefined,
          slide_urls: parsedSlideUrls.length ? parsedSlideUrls : undefined,
          slide_notes: parsedSlideNotes.length ? parsedSlideNotes : undefined,
        });
      } else {
        await create.mutateAsync({
          title,
          slug,
          caption: caption || null,
          category_id: categoryId ? parseInt(categoryId, 10) : null,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          source_url: sourceUrl,
          source_info: sourceInfo || null,
          dom_dump: domDump || null,
          slide_urls: parsedSlideUrls,
          slide_notes: parsedSlideNotes,
        });
      }
      onDone();
    } catch {
      setError("Error al guardar la publicación de Instagram");
    }
  }

  const isPending = create.isPending || update.isPending;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Título *</Label>
          <Input value={title} onChange={(e) => handleTitleChange(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label>Slug *</Label>
          <Input
            value={slug}
            onChange={(e) => { setSlug(e.target.value); setSlugManual(true); }}
            required
            pattern="[a-z0-9-]+"
            placeholder="post-instagram"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Categoría</Label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label>Etiquetas</Label>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="fuerza, academia, instagram" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>URL original *</Label>
          <Input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://www.instagram.com/p/..." required />
        </div>
        <div className="space-y-1">
          <Label>Fuente (opcional)</Label>
          <Input value={sourceInfo} onChange={(e) => setSourceInfo(e.target.value)} placeholder="Instagram Academia" />
        </div>
      </div>

      <div className="space-y-1">
        <Label>Caption</Label>
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={4}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>URLs de slides</Label>
          <textarea
            value={slideUrls}
            onChange={(e) => setSlideUrls(e.target.value)}
            rows={8}
            placeholder="Una URL por línea"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <Label>DOM dump Instagram</Label>
          <textarea
            value={domDump}
            onChange={(e) => setDomDump(e.target.value)}
            rows={8}
            placeholder='Pega aquí el HTML/DOM exportado si quieres extraer las imágenes automáticamente'
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label>Notas por diapositiva</Label>
        <textarea
          value={slideNotes}
          onChange={(e) => setSlideNotes(e.target.value)}
          rows={10}
          placeholder={"Titulo diapositiva 1\nTexto diapositiva 1\n\nTitulo diapositiva 2\nTexto diapositiva 2"}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <p className="text-xs text-muted-foreground">Separa cada diapositiva con una línea en blanco.</p>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Guardando…" : (postId ? "Actualizar publicación" : "Crear borrador Instagram")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}

function InstagramImportForm({
  categories,
  onImported,
}: {
  categories: AcademyCategory[];
  onImported: (postId: number) => void;
}) {
  const importer = useImportInstagramPost();
  const [sourceUrl, setSourceUrl] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tags, setTags] = useState("");
  const [sourceInfo, setSourceInfo] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!sourceUrl.trim()) {
      setError("La URL de Instagram es obligatoria");
      return;
    }
    try {
      const post = await importer.mutateAsync({
        source_url: sourceUrl.trim(),
        category_id: categoryId ? Number(categoryId) : null,
        tags: tags.trim() ? tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
        source_info: sourceInfo.trim() || null,
      });
      setSourceUrl("");
      setCategoryId("");
      setTags("");
      setSourceInfo("");
      onImported(post.id);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        (err as Error)?.message ??
        "No se pudo importar la publicación";
      setError(String(msg));
    }
  }

  const isPending = importer.isPending;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <Label>URL de Instagram *</Label>
        <Input
          value={sourceUrl}
          onChange={(e) => setSourceUrl(e.target.value)}
          placeholder="https://www.instagram.com/p/..."
          required
        />
        <p className="text-xs text-muted-foreground">
          El servidor extrae las diapositivas automáticamente (vía instagrapi si hay credenciales configuradas, o scraping como alternativa).
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <Label>Categoría</Label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label>Etiquetas</Label>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="academia, técnica" />
        </div>
        <div className="space-y-1">
          <Label>Fuente</Label>
          <Input value={sourceInfo} onChange={(e) => setSourceInfo(e.target.value)} placeholder="Instagram Academia" />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-4">
        <Button type="submit" size="sm" disabled={isPending || !sourceUrl.trim()}>
          {isPending ? "Importando…" : "Importar"}
        </Button>
      </div>
    </form>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AcademyAdminPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const [tab, setTab] = useState<"instagram" | "categories" | "documents">("documents");
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<AcademyCategory | null>(null);
  const [showInstagramForm, setShowInstagramForm] = useState(false);
  const [editingInstagramId, setEditingInstagramId] = useState<number | null>(null);

  const { data: categories = [] } = useCategories();
  const { data: instagramResp } = useInstagramPosts({ per_page: 50 });
  const instagramPosts = instagramResp?.data ?? [];

  const deleteCategory = useDeleteCategory();
  const deleteInstagram = useDeleteInstagramPost();
  const publishInstagram = usePublishInstagramPost();
  const unpublishInstagram = useUnpublishInstagramPost();

  useEffect(() => {
    const editInstagramId = searchParams.get("edit-instagram");
    if (editInstagramId) {
      setEditingInstagramId(parseInt(editInstagramId, 10));
      setShowInstagramForm(true);
      setTab("instagram");
      setSearchParams({});
      return;
    }

    const requestedTab = searchParams.get("tab");
    if (
      requestedTab === "instagram" ||
      requestedTab === "categories" ||
      requestedTab === "documents"
    ) {
      setTab(requestedTab);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  if (!isAdmin) {
    return <p className="text-sm text-muted-foreground">Acceso restringido.</p>;
  }

  function categoryName(id: number | null) {
    if (!id) return "—";
    return categories.find((c) => c.id === id)?.name ?? "—";
  }

  const tabConfig = {
    documents: { label: "Documentos", icon: FileText },
    instagram: { label: "Insta", icon: Instagram },
    categories: { label: "Categorias", icon: FolderTree },
  } as const;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Academy Control Room"
        title="Gestion de contenido"
        description="Panel editorial para gestionar los documentos de la biblioteca y las piezas de Instagram."
        chips={[
          `${instagramPosts.length} piezas Insta`,
          `${categories.length} categorias`,
          "Publicacion y borradores",
        ]}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate("/academy")}>
            Ver Academia
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="flex items-center gap-3 p-5">
            <div className="rounded-2xl bg-amber-500/10 p-3 text-amber-700 dark:text-amber-300">
              <Instagram className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Instagram</p>
              <p className="text-2xl font-semibold">{instagramPosts.length}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="flex items-center gap-3 p-5">
            <div className="rounded-2xl bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300">
              <FolderTree className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Categorias</p>
              <p className="text-2xl font-semibold">{categories.length}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-[1.5rem] border border-border/70 bg-background/80 p-2 shadow-sm backdrop-blur">
        {(["documents", "instagram", "categories"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-medium transition-colors ${
              tab === t
                ? "bg-accent text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            }`}
          >
            {(() => {
              const Icon = tabConfig[t].icon;
              return <Icon className="h-4 w-4" />;
            })()}
            {tabConfig[t].label}
          </button>
        ))}
      </div>

      {tab === "instagram" && (
        <div className="space-y-4">
          <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Importar publicacion
              </CardTitle>
            </CardHeader>
            <CardContent>
              <InstagramImportForm
                categories={categories}
                onImported={(postId) => {
                  setEditingInstagramId(postId);
                  setShowInstagramForm(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </CardContent>
          </Card>

          {!showInstagramForm ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
              <div>
                <p className="text-sm font-semibold">Pipeline de Instagram</p>
                <p className="text-xs text-muted-foreground">Importa, edita y publica carruseles con PDF y notas por diapositiva.</p>
              </div>
              <Button
                size="sm"
                onClick={() => { setEditingInstagramId(null); setShowInstagramForm(true); }}
              >
                + Nueva publicacion Instagram
              </Button>
            </div>
          ) : (
            <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">
                  {editingInstagramId ? "Editar publicación Instagram" : "Nueva publicación Instagram"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <InstagramPostForm
                  postId={editingInstagramId ?? undefined}
                  categories={categories}
                  onDone={() => { setShowInstagramForm(false); setEditingInstagramId(null); }}
                />
              </CardContent>
            </Card>
          )}

          {instagramPosts.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              Sin publicaciones de Instagram. Crea la primera.
            </div>
          ) : (
            <div className="space-y-2">
              {instagramPosts.map((post: InstagramPostSummary) => (
                <div key={post.id} className="rounded-2xl border border-border/70 bg-background/80 p-4 flex items-start justify-between gap-3 shadow-sm">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-medium rounded px-1.5 py-0.5 ${
                          post.status === "published"
                            ? "bg-green-100 text-green-700"
                            : "bg-yellow-100 text-yellow-700"
                        }`}
                      >
                        {post.status === "published" ? "Publicado" : "Borrador"}
                      </span>
                      <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[11px] font-medium text-orange-700">
                        Insta
                      </span>
                      <span className="text-xs text-muted-foreground">{categoryName(post.category_id)}</span>
                    </div>
                    <p
                      className="text-sm font-medium cursor-pointer hover:underline"
                      onClick={() => navigate(`/academy/ig-${post.id}`)}
                    >
                      {post.title}
                    </p>
                    <div className="flex flex-wrap gap-1 items-center">
                      {post.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="text-[11px] border rounded px-1.5 py-0 text-muted-foreground">{tag}</span>
                      ))}
                      <span className="text-[11px] text-muted-foreground">{post.slide_count} slides</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{fmtDate(post.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {post.status === "published" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => navigate(`/academy/ig-${post.id}`)}
                      >
                        Ver
                      </Button>
                    )}
                    {post.status === "draft" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => publishInstagram.mutate(post.id)}
                        disabled={publishInstagram.isPending}
                      >
                        Publicar
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs h-7"
                        onClick={() => unpublishInstagram.mutate(post.id)}
                        disabled={unpublishInstagram.isPending}
                      >
                        A borrador
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7"
                      onClick={() => {
                        setEditingInstagramId(post.id);
                        setShowInstagramForm(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Editar
                    </Button>
                    <button
                      onClick={() => deleteInstagram.mutate(post.id)}
                      disabled={deleteInstagram.isPending}
                      className="text-muted-foreground hover:text-destructive text-sm leading-none px-1"
                    >×</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Documents tab */}
      {tab === "documents" && <DocumentsAdminTab />}

      {/* Categories tab */}
      {tab === "categories" && (
        <div className="space-y-4">
          {!showCategoryForm && !editingCategory ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
              <div>
                <p className="text-sm font-semibold">Mapa editorial</p>
                <p className="text-xs text-muted-foreground">Ordena jerarquias y descripciones para que toda la academia conserve contexto y estructura.</p>
              </div>
              <Button size="sm" onClick={() => setShowCategoryForm(true)}>
                + Nueva categoria
              </Button>
            </div>
          ) : (
            <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">
                  {editingCategory ? "Editar categoría" : "Nueva categoría"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CategoryForm
                  initial={editingCategory ?? undefined}
                  categories={categories}
                  onDone={() => { setShowCategoryForm(false); setEditingCategory(null); }}
                />
              </CardContent>
            </Card>
          )}

          {categories.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              Sin categorias. Crea la primera.
            </div>
          ) : (
            <div className="space-y-1.5">
              {categories.map((cat) => {
                const parent = categories.find((c) => c.id === cat.parent_id);
                return (
                  <div key={cat.id} className="rounded-2xl border border-border/70 bg-background/80 p-4 flex items-center justify-between gap-3 shadow-sm">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{cat.name}</p>
                      <p className="text-xs text-muted-foreground">
                        /{cat.slug}
                        {parent ? ` · bajo ${parent.name}` : ""}
                        {cat.description ? ` · ${cat.description}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => {
                          setEditingCategory(cat);
                          setShowCategoryForm(false);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        Editar
                      </Button>
                      <button
                        onClick={() => deleteCategory.mutate(cat.id)}
                        disabled={deleteCategory.isPending}
                        className="text-muted-foreground hover:text-destructive text-sm leading-none px-1"
                      >×</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ── Documentos: pasarela de subida múltiple por temática ─────────────────────

function DocumentsAdminTab() {
  const { data, isLoading } = useDocuments();
  const upload = useUploadDocuments();
  const reindex = useReindexDocuments();
  const link = useDocumentLink();
  const moveDocument = useMoveDocument();
  const deleteDocument = useDeleteDocument();
  const inputRef = useRef<HTMLInputElement>(null);

  const [course, setCourse] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [movingDoc, setMovingDoc] = useState<AcademyDocument | null>(null);
  const [moveTarget, setMoveTarget] = useState("");
  const [moveError, setMoveError] = useState("");

  const docs = data?.items ?? [];
  const courses = Array.from(new Set(docs.map((d) => d.course)));

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    if (!course.trim()) {
      setError("Escribe una temática (por ejemplo «resistencia»).");
      return;
    }
    if (files.length === 0) {
      setError("Selecciona al menos un PDF.");
      return;
    }
    try {
      const result = await upload.mutateAsync({ course, files });
      setMessage(
        `Temática «${result.course}»: ${result.created + result.updated} PDF(s) subidos` +
          (result.skipped.length ? ` · omitidos: ${result.skipped.join(", ")}` : "."),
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

  async function handleReindex() {
    setMessage("");
    setError("");
    try {
      const result = await reindex.mutateAsync();
      setMessage(`Reindexado: ${result.total} PDF(s) en la carpeta.`);
    } catch {
      setError("No se pudo reindexar la carpeta de documentos.");
    }
  }

  function openMove(doc: AcademyDocument) {
    setMoveError("");
    setMovingDoc(doc);
    setMoveTarget(doc.course);
  }

  async function confirmMove() {
    if (!movingDoc) return;
    const target = moveTarget.trim();
    if (!target) {
      setMoveError("Indica la carpeta de destino.");
      return;
    }
    setMoveError("");
    try {
      const result = await moveDocument.mutateAsync({ id: movingDoc.id, course: target });
      setMessage(
        result.moved
          ? `«${movingDoc.title}» movido a «${result.course}».`
          : "El documento ya estaba en esa carpeta.",
      );
      setMovingDoc(null);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setMoveError(typeof detail === "string" ? detail : "No se pudo mover el documento.");
    }
  }

  async function handleDelete(doc: AcademyDocument) {
    setMessage("");
    setError("");
    if (!window.confirm(`¿Eliminar «${doc.title}»? Se borrará el PDF de la biblioteca.`)) return;
    try {
      await deleteDocument.mutateAsync(doc.id);
      setMessage(`«${doc.title}» eliminado de la biblioteca.`);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "No se pudo eliminar el documento.");
    }
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-[1.5rem] border-border/70 bg-background/85 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Pasarela de subida múltiple</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpload} className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Sube varios PDF a la vez dentro de una misma temática. La temática se crea si no existe.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="bulk-course">Temática</Label>
                <Input
                  id="bulk-course"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  list="bulk-courses"
                  placeholder="resistencia"
                />
                <datalist id="bulk-courses">
                  {courses.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <Label htmlFor="bulk-files">PDFs (varios)</Label>
                <Input
                  id="bulk-files"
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
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={upload.isPending}>
                {upload.isPending ? "Subiendo…" : "Subir PDFs"}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleReindex} disabled={reindex.isPending}>
                Reindexar carpeta
              </Button>
              {message && <p className="text-xs text-emerald-600">{message}</p>}
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          </form>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando biblioteca…</p>
      ) : docs.length === 0 ? (
        <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
          Todavía no hay documentos indexados.
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((c) => {
            const items = docs.filter((d) => d.course === c);
            return (
              <Card key={c} className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
                <CardHeader className="pb-2 pt-4 px-4">
                  <CardTitle className="text-sm font-medium">
                    {c} <span className="text-xs font-normal text-muted-foreground">({items.length})</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="pb-3 px-4">
                  <div className="divide-y">
                    {items.map((doc) => (
                      <div key={doc.id} className="flex items-start gap-3 py-2">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{doc.title}</p>
                          {doc.summary && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{doc.summary}</p>
                          )}
                          {doc.tags.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {doc.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => openDoc(doc.id)} disabled={link.isPending}>
                            Abrir
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openMove(doc)}
                            title="Mover a otra carpeta"
                          >
                            <FolderInput className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Mover</span>
                          </Button>
                          <button
                            type="button"
                            onClick={() => handleDelete(doc)}
                            disabled={deleteDocument.isPending}
                            title="Eliminar documento"
                            className="rounded-md border border-red-200 p-1.5 text-red-500 transition-colors hover:border-red-400 hover:text-red-600 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {movingDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setMovingDoc(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-background p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-semibold">Mover documento</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{movingDoc.title}</p>
            <div className="mt-3 space-y-1">
              <Label htmlFor="move-course">Carpeta de destino</Label>
              <Input
                id="move-course"
                value={moveTarget}
                onChange={(e) => setMoveTarget(e.target.value)}
                list="move-courses"
                placeholder="Congresos Florencia 2024"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") void confirmMove();
                }}
              />
              <datalist id="move-courses">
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
              <Button size="sm" variant="outline" onClick={() => setMovingDoc(null)}>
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
