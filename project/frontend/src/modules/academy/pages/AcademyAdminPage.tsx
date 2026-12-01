import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, ExternalLink, Eye, FolderTree, Globe, Instagram, Sparkles } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import SectionHero from "@/shared/components/SectionHero";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useArticle,
  useArticles,
  useCategories,
  useCreateArticle,
  useCreateCategory,
  useCreateInstagramPost,
  useCreateWebLink,
  useDeleteArticle,
  useDeleteCategory,
  useDeleteInstagramPost,
  useDeleteWebLink,
  useImportInstagramPost,
  useInstagramPost,
  useInstagramPosts,
  usePublishArticle,
  usePublishInstagramPost,
  usePublishWebLink,
  useRefreshWebLink,
  useUnpublishArticle,
  useUnpublishInstagramPost,
  useUnpublishWebLink,
  useUpdateArticle,
  useUpdateCategory,
  useUpdateInstagramPost,
  useUpdateWebLink,
  useWebLink,
  useWebLinks,
} from "../hooks/useAcademy";
import type { AcademyCategory, ArticleSummary, InstagramPostSummary, InstagramSlideNote, WebLinkSummary } from "../types";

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

function normalizeUrl(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

function getSubmitIntent(event: FormEvent<HTMLFormElement>): "draft" | "publish" {
  const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
  return submitter?.dataset.intent === "publish" ? "publish" : "draft";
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

// ── Article form ──────────────────────────────────────────────────────────────

function ArticleForm({
  articleId,
  categories,
  onDone,
}: {
  articleId?: number;
  categories: AcademyCategory[];
  onDone: () => void;
}) {
  const { data: existing } = useArticle(articleId ?? null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tags, setTags] = useState("");
  const [sourceInfo, setSourceInfo] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setSlug(existing.slug);
      setBody(existing.body);
      setCategoryId(existing.category_id ? String(existing.category_id) : "");
      setTags(existing.tags.join(", "));
      setSourceInfo(existing.source_info ?? "");
      setSlugManual(true);
    }
  }, [existing]);

  const create = useCreateArticle();
  const update = useUpdateArticle();
  const publish = usePublishArticle();

  function handleTitleChange(val: string) {
    setTitle(val);
    if (!slugManual) setSlug(slugify(val));
  }

  const parsedTags = tags.split(",").map((t) => t.trim()).filter(Boolean);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const submitIntent = getSubmitIntent(e as FormEvent<HTMLFormElement>);
    const body_field = body;
    try {
      let savedId = articleId ?? null;
      if (articleId) {
        const saved = await update.mutateAsync({
          id: articleId,
          title, slug, body: body_field,
          category_id: categoryId ? parseInt(categoryId, 10) : null,
          tags: parsedTags,
          source_info: sourceInfo || null,
        });
        savedId = saved.id;
      } else {
        const saved = await create.mutateAsync({
          title, slug, body: body_field,
          category_id: categoryId ? parseInt(categoryId, 10) : null,
          tags: parsedTags,
          source_info: sourceInfo || null,
        });
        savedId = saved.id;
      }
      if (submitIntent === "publish" && savedId != null) {
        await publish.mutateAsync(savedId);
      }
      onDone();
    } catch {
      setError("Error al guardar el artículo");
    }
  }

  const isPending = create.isPending || update.isPending || publish.isPending;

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
            required pattern="[a-z0-9-]+"
            placeholder="mi-articulo"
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
          <Label>Etiquetas (separadas por coma)</Label>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="HRV, fisiología, recuperación" />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Fuente (opcional)</Label>
        <Input value={sourceInfo} onChange={(e) => setSourceInfo(e.target.value)} placeholder="URL, libro, autor…" />
      </div>
      <div className="space-y-1">
        <Label>Contenido (Markdown)</Label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={16}
          placeholder="# Título\n\nEscribe el contenido del artículo aquí…"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Guardando…" : (articleId ? "Actualizar borrador" : "Crear borrador")}
        </Button>
        <Button type="submit" size="sm" data-intent="publish" disabled={isPending}>
          {isPending ? "Guardando…" : articleId ? "Guardar y publicar" : "Crear y publicar"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}

function WebLinkForm({
  initial,
  categories,
  onDone,
}: {
  initial?: WebLinkSummary;
  categories: AcademyCategory[];
  onDone: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [categoryId, setCategoryId] = useState(initial?.category_id ? String(initial.category_id) : "");
  const [tags, setTags] = useState(initial?.tags.join(", ") ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState("");

  const create = useCreateWebLink();
  const update = useUpdateWebLink();
  const publish = usePublishWebLink();

  useEffect(() => {
    setTitle(initial?.title ?? "");
    setUrl(initial?.url ?? "");
    setCategoryId(initial?.category_id ? String(initial.category_id) : "");
    setTags(initial?.tags.join(", ") ?? "");
    setNotes(initial?.notes ?? "");
    setError("");
  }, [initial]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const submitIntent = getSubmitIntent(e as FormEvent<HTMLFormElement>);
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError("La URL es obligatoria");
      return;
    }
    try {
      const payload = {
        title,
        url: normalized,
        category_id: categoryId ? parseInt(categoryId, 10) : null,
        tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        notes: notes.trim() || null,
      };
      let savedId = initial?.id ?? null;
      if (initial) {
        const saved = await update.mutateAsync({ id: initial.id, ...payload });
        savedId = saved.id;
      } else {
        const saved = await create.mutateAsync(payload);
        savedId = saved.id;
        setTitle("");
        setUrl("");
        setCategoryId("");
        setTags("");
        setNotes("");
      }
      if (submitIntent === "publish" && savedId != null) {
        await publish.mutateAsync(savedId);
      }
      onDone();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        (err as Error)?.message ??
        "Error al guardar el enlace";
      setError(String(msg));
    }
  }

  const isPending = create.isPending || update.isPending || publish.isPending;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Titulo *</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label>URL *</Label>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://ejemplo.com/articulo" required />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Categoria</Label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Sin categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label>Etiquetas</Label>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="fisiologia, entrenamiento, referencia" />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Notas</Label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={5}
          placeholder="Describe por que este recurso es util o que deberia leer el sistema."
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Guardando…" : initial ? "Actualizar enlace" : "Crear enlace"}
        </Button>
        <Button type="submit" size="sm" data-intent="publish" disabled={isPending}>
          {isPending ? "Guardando…" : initial ? "Guardar y publicar" : "Crear y publicar"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}

function WebLinkFormById({
  webLinkId,
  categories,
  onDone,
}: {
  webLinkId: number;
  categories: AcademyCategory[];
  onDone: () => void;
}) {
  const { data: existing } = useWebLink(webLinkId);
  if (!existing) {
    return <p className="text-sm text-muted-foreground">Cargando enlace...</p>;
  }
  return <WebLinkForm initial={existing} categories={categories} onDone={onDone} />;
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
  const publish = usePublishInstagramPost();

  function handleTitleChange(val: string) {
    setTitle(val);
    if (!slugManual) setSlug(slugify(val));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const submitIntent = getSubmitIntent(e as FormEvent<HTMLFormElement>);

    const parsedSlideUrls = normalizeMultilineList(slideUrls);
    const parsedSlideNotes = parseSlideNotes(slideNotes);

    try {
      let savedId = postId ?? null;
      if (postId) {
        const saved = await update.mutateAsync({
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
        savedId = saved.id;
      } else {
        const saved = await create.mutateAsync({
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
        savedId = saved.id;
      }
      if (submitIntent === "publish" && savedId != null) {
        await publish.mutateAsync(savedId);
      }
      onDone();
    } catch {
      setError("Error al guardar la publicación de Instagram");
    }
  }

  const isPending = create.isPending || update.isPending || publish.isPending;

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
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Guardando…" : (postId ? "Actualizar publicación" : "Crear borrador Instagram")}
        </Button>
        <Button type="submit" size="sm" data-intent="publish" disabled={isPending}>
          {isPending ? "Guardando…" : postId ? "Guardar y publicar" : "Crear y publicar"}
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

  const [tab, setTab] = useState<"articles" | "web" | "instagram" | "categories">("articles");
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<AcademyCategory | null>(null);
  const [showArticleForm, setShowArticleForm] = useState(false);
  const [editingArticleId, setEditingArticleId] = useState<number | null>(null);
  const [showWebLinkForm, setShowWebLinkForm] = useState(false);
  const [editingWebLink, setEditingWebLink] = useState<WebLinkSummary | null>(null);
  const [editingWebLinkId, setEditingWebLinkId] = useState<number | null>(null);
  const [showInstagramForm, setShowInstagramForm] = useState(false);
  const [editingInstagramId, setEditingInstagramId] = useState<number | null>(null);
  const [quickWebTitle, setQuickWebTitle] = useState("");
  const [quickWebUrl, setQuickWebUrl] = useState("");
  const [quickWebCategoryId, setQuickWebCategoryId] = useState("");
  const [quickWebTags, setQuickWebTags] = useState("");
  const [quickWebNotes, setQuickWebNotes] = useState("");
  const [quickWebError, setQuickWebError] = useState("");

  const { data: categories = [] } = useCategories();
  const { data: articlesResp } = useArticles({ per_page: 50 });
  const { data: webLinksResp } = useWebLinks({ per_page: 50 });
  const { data: instagramResp } = useInstagramPosts({ per_page: 50 });
  const articles = articlesResp?.data ?? [];
  const webLinks = webLinksResp?.data ?? [];
  const instagramPosts = instagramResp?.data ?? [];

  const deleteCategory = useDeleteCategory();
  const deleteArticle = useDeleteArticle();
  const deleteWebLink = useDeleteWebLink();
  const deleteInstagram = useDeleteInstagramPost();
  const publish = usePublishArticle();
  const publishWebLink = usePublishWebLink();
  const publishInstagram = usePublishInstagramPost();
  const refreshWebLink = useRefreshWebLink();
  const unpublish = useUnpublishArticle();
  const unpublishWebLink = useUnpublishWebLink();
  const unpublishInstagram = useUnpublishInstagramPost();
  const createWebLink = useCreateWebLink();

  useEffect(() => {
    const editId = searchParams.get("edit");
    if (editId) {
      setEditingArticleId(parseInt(editId, 10));
      setShowArticleForm(true);
      setTab("articles");
      setSearchParams({});
      return;
    }

    const editInstagramId = searchParams.get("edit-instagram");
    if (editInstagramId) {
      setEditingInstagramId(parseInt(editInstagramId, 10));
      setShowInstagramForm(true);
      setTab("instagram");
      setSearchParams({});
      return;
    }

    const editWebId = searchParams.get("edit-web");
    if (editWebId) {
      const parsedId = parseInt(editWebId, 10);
      const match = webLinks.find((link) => link.id === parsedId);
      if (match) {
        setEditingWebLink(match);
      }
      setEditingWebLinkId(Number.isFinite(parsedId) ? parsedId : null);
      setShowWebLinkForm(true);
      setTab("web");
      setSearchParams({});
    }
  }, [searchParams, setSearchParams, webLinks]);

  if (!isAdmin) {
    return <p className="text-sm text-muted-foreground">Acceso restringido.</p>;
  }

  function categoryName(id: number | null) {
    if (!id) return "—";
    return categories.find((c) => c.id === id)?.name ?? "—";
  }

  function webReadStatusLabel(status: WebLinkSummary["read_status"]) {
    if (status === "ready") return "Leido";
    if (status === "error") return "Error lectura";
    return "Pendiente";
  }

  function webReadStatusClass(status: WebLinkSummary["read_status"]) {
    if (status === "ready") return "bg-emerald-100 text-emerald-700";
    if (status === "error") return "bg-rose-100 text-rose-700";
    return "bg-amber-100 text-amber-700";
  }

  async function handleQuickWebCreate(publishNow: boolean) {
    setQuickWebError("");
    const normalizedUrl = normalizeUrl(quickWebUrl);
    if (!normalizedUrl) {
      setQuickWebError("La URL es obligatoria");
      return;
    }

    try {
      const saved = await createWebLink.mutateAsync({
        title: quickWebTitle.trim() || normalizedUrl,
        url: normalizedUrl,
        category_id: quickWebCategoryId ? parseInt(quickWebCategoryId, 10) : null,
        tags: quickWebTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        notes: quickWebNotes.trim() || null,
      });
      if (publishNow) {
        await publishWebLink.mutateAsync(saved.id);
      }
      setQuickWebTitle("");
      setQuickWebUrl("");
      setQuickWebCategoryId("");
      setQuickWebTags("");
      setQuickWebNotes("");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        (err as Error)?.message ??
        "No se pudo crear el enlace";
      setQuickWebError(String(msg));
    }
  }

  const tabConfig = {
    articles: { label: "Articulos", icon: BookOpen },
    web: { label: "Web", icon: Globe },
    instagram: { label: "Insta", icon: Instagram },
    categories: { label: "Categorias", icon: FolderTree },
  } as const;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Academy Control Room"
        title="Gestion de contenido"
        description="Panel editorial para coordinar articulos, enlaces web, carruseles de Instagram y categorias con una misma capa visual y operativa."
        chips={[
          `${articles.length} articulos`,
          `${webLinks.length} enlaces web`,
          `${instagramPosts.length} piezas Insta`,
          `${categories.length} categorias`,
          "Publicacion y borradores",
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/academy")}>
              Ver Academia
            </Button>
            <Button variant="outline" size="sm" onClick={() => setTab("web")}>
              Alta rapida web
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="flex items-center gap-3 p-5">
            <div className="rounded-2xl bg-cyan-500/10 p-3 text-cyan-700 dark:text-cyan-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Articulos</p>
              <p className="text-2xl font-semibold">{articles.length}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-[1.5rem] border-border/70 bg-background/80 shadow-sm backdrop-blur">
          <CardContent className="flex items-center gap-3 p-5">
            <div className="rounded-2xl bg-sky-500/10 p-3 text-sky-700 dark:text-sky-300">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Web</p>
              <p className="text-2xl font-semibold">{webLinks.length}</p>
            </div>
          </CardContent>
        </Card>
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
        {(["articles", "web", "instagram", "categories"] as const).map((t) => (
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

      {/* Articles tab */}
      {tab === "articles" && (
        <div className="space-y-4">
          {!showArticleForm ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
              <div>
                <p className="text-sm font-semibold">Biblioteca de articulos</p>
                <p className="text-xs text-muted-foreground">Gestiona borradores, publicaciones y ediciones largas desde un solo panel.</p>
              </div>
              <Button
                size="sm"
                onClick={() => { setEditingArticleId(null); setShowArticleForm(true); }}
              >
                + Nuevo articulo
              </Button>
            </div>
          ) : (
            <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">
                  {editingArticleId ? "Editar artículo" : "Nuevo artículo"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ArticleForm
                  articleId={editingArticleId ?? undefined}
                  categories={categories}
                  onDone={() => { setShowArticleForm(false); setEditingArticleId(null); }}
                />
              </CardContent>
            </Card>
          )}

          {articles.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              Sin articulos. Crea el primero.
            </div>
          ) : (
            <div className="space-y-2">
              {articles.map((article: ArticleSummary) => (
                <div key={article.id} className="rounded-2xl border border-border/70 bg-background/80 p-4 flex items-start justify-between gap-3 shadow-sm">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-medium rounded px-1.5 py-0.5 ${
                          article.status === "published"
                            ? "bg-green-100 text-green-700"
                            : "bg-yellow-100 text-yellow-700"
                        }`}
                      >
                        {article.status === "published" ? "Publicado" : "Borrador"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {categoryName(article.category_id)}
                      </span>
                    </div>
                    <p
                      className="text-sm font-medium cursor-pointer hover:underline"
                      onClick={() => navigate(`/academy/${article.id}`)}
                    >
                      {article.title}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {article.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="text-[11px] border rounded px-1.5 py-0 text-muted-foreground">{tag}</span>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{fmtDate(article.created_at)}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs h-7"
                      onClick={() => navigate(`/academy/${article.id}`)}
                    >
                      <Eye className="mr-1 h-3.5 w-3.5" />Ver
                    </Button>
                    {article.status === "draft" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => publish.mutate(article.id)}
                        disabled={publish.isPending}
                      >
                        Publicar
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs h-7"
                        onClick={() => unpublish.mutate(article.id)}
                        disabled={unpublish.isPending}
                      >
                        A borrador
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7"
                      onClick={() => {
                        setEditingArticleId(article.id);
                        setShowArticleForm(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Editar
                    </Button>
                    <button
                      onClick={() => deleteArticle.mutate(article.id)}
                      disabled={deleteArticle.isPending}
                      className="text-muted-foreground hover:text-destructive text-sm leading-none px-1"
                    >×</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "web" && (
        <div className="space-y-4">
          <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Entrada rapida de enlace</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <Label>Titulo</Label>
                  <Input value={quickWebTitle} onChange={(e) => setQuickWebTitle(e.target.value)} placeholder="Se puede dejar vacio" />
                </div>
                <div className="space-y-1">
                  <Label>URL *</Label>
                  <Input value={quickWebUrl} onChange={(e) => setQuickWebUrl(e.target.value)} placeholder="https://ejemplo.com/articulo" />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1">
                  <Label>Categoria</Label>
                  <select
                    value={quickWebCategoryId}
                    onChange={(e) => setQuickWebCategoryId(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Sin categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 md:col-span-2">
                  <Label>Etiquetas</Label>
                  <Input value={quickWebTags} onChange={(e) => setQuickWebTags(e.target.value)} placeholder="entrenamiento, referencia, articulo" />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Notas</Label>
                <textarea
                  value={quickWebNotes}
                  onChange={(e) => setQuickWebNotes(e.target.value)}
                  rows={3}
                  placeholder="Que debe leer o por que es util"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-y ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              {quickWebError && <p className="text-sm text-destructive">{quickWebError}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={createWebLink.isPending || publishWebLink.isPending} onClick={() => handleQuickWebCreate(false)}>
                  {createWebLink.isPending || publishWebLink.isPending ? "Guardando…" : "Crear borrador"}
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={createWebLink.isPending || publishWebLink.isPending} onClick={() => handleQuickWebCreate(true)}>
                  {createWebLink.isPending || publishWebLink.isPending ? "Guardando…" : "Crear y publicar"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {!showWebLinkForm ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
              <div>
                <p className="text-sm font-semibold">Biblioteca de enlaces</p>
                <p className="text-xs text-muted-foreground">Guarda webs de referencia para que luego el sistema pueda leerlas y relacionarlas con la academia.</p>
              </div>
              <Button
                size="sm"
                onClick={() => { setEditingWebLink(null); setEditingWebLinkId(null); setShowWebLinkForm(true); }}
              >
                + Nuevo enlace
              </Button>
            </div>
          ) : (
            <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">
                  {editingWebLink ? "Editar enlace web" : "Nuevo enlace web"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {editingWebLink ? (
                  <WebLinkForm
                    initial={editingWebLink}
                    categories={categories}
                    onDone={() => { setShowWebLinkForm(false); setEditingWebLink(null); setEditingWebLinkId(null); }}
                  />
                ) : editingWebLinkId ? (
                  <WebLinkFormById
                    webLinkId={editingWebLinkId}
                    categories={categories}
                    onDone={() => { setShowWebLinkForm(false); setEditingWebLink(null); setEditingWebLinkId(null); }}
                  />
                ) : (
                  <WebLinkForm
                    categories={categories}
                    onDone={() => { setShowWebLinkForm(false); setEditingWebLink(null); setEditingWebLinkId(null); }}
                  />
                )}
              </CardContent>
            </Card>
          )}

          {webLinks.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              Sin enlaces web. Añade el primero.
            </div>
          ) : (
            <div className="space-y-2">
              {webLinks.map((link: WebLinkSummary) => (
                <div key={link.id} className="rounded-2xl border border-border/70 bg-background/80 p-4 flex items-start justify-between gap-3 shadow-sm">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-medium rounded px-1.5 py-0.5 ${
                          link.status === "published"
                            ? "bg-green-100 text-green-700"
                            : "bg-yellow-100 text-yellow-700"
                        }`}
                      >
                        {link.status === "published" ? "Publicado" : "Borrador"}
                      </span>
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">
                        Web
                      </span>
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${webReadStatusClass(link.read_status)}`}>
                        {webReadStatusLabel(link.read_status)}
                      </span>
                      <span className="text-xs text-muted-foreground">{categoryName(link.category_id)}</span>
                    </div>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-sm font-medium hover:underline break-all"
                    >
                      {link.title}
                    </a>
                    <p className="text-xs text-muted-foreground break-all">{link.url}</p>
                    {link.fetched_title && (
                      <p className="text-xs text-foreground/80">Titulo detectado: {link.fetched_title}</p>
                    )}
                    {link.content_preview && <p className="text-xs text-muted-foreground">{link.content_preview}</p>}
                    {!link.content_preview && link.notes && <p className="text-xs text-muted-foreground">{link.notes}</p>}
                    {link.read_error && <p className="text-xs text-rose-600">{link.read_error}</p>}
                    <div className="flex flex-wrap gap-1 items-center">
                      {link.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="text-[11px] border rounded px-1.5 py-0 text-muted-foreground">{tag}</span>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{fmtDate(link.created_at)}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs h-7"
                      onClick={() => navigate(`/academy/web-${link.id}`)}
                    >
                      <Eye className="mr-1 h-3.5 w-3.5" />Ver
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7"
                      onClick={() => window.open(link.url, "_blank", "noopener,noreferrer")}
                    >
                      <ExternalLink className="mr-1 h-3.5 w-3.5" />Abrir
                    </Button>
                    {link.status === "draft" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => publishWebLink.mutate(link.id)}
                        disabled={publishWebLink.isPending}
                      >
                        Publicar
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs h-7"
                        onClick={() => unpublishWebLink.mutate(link.id)}
                        disabled={unpublishWebLink.isPending}
                      >
                        A borrador
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs h-7"
                      onClick={() => refreshWebLink.mutate(link.id)}
                      disabled={refreshWebLink.isPending}
                    >
                      Releer
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7"
                      onClick={() => {
                        setEditingWebLink(link);
                        setEditingWebLinkId(link.id);
                        setShowWebLinkForm(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Editar
                    </Button>
                    <button
                      onClick={() => deleteWebLink.mutate(link.id)}
                      disabled={deleteWebLink.isPending}
                      className="text-muted-foreground hover:text-destructive text-sm leading-none px-1"
                    >×</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs h-7"
                      onClick={() => navigate(`/academy/ig-${post.id}`)}
                    >
                      <Eye className="mr-1 h-3.5 w-3.5" />Ver
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7"
                      onClick={() => window.open(post.source_url, "_blank", "noopener,noreferrer")}
                    >
                      <ExternalLink className="mr-1 h-3.5 w-3.5" />Abrir
                    </Button>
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
