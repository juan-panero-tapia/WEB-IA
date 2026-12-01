import { FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Instagram,
  Loader2,
  Pencil,
  Plus,
  Send,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  socialErrorText,
  useCreateSocialPost,
  useDeleteSocialPost,
  usePublishSocialPost,
  useSocialPosts,
  useUpdateSocialPost,
} from "../hooks/useSocial";
import type { SocialMediaType, SocialPost, SocialPostStatus } from "../types";

const CAPTION_MAX = 2200;
const MEDIA_MAX = 10;

const STATUS_META: Record<SocialPostStatus, { label: string; className: string }> = {
  draft: {
    label: "Borrador",
    className: "bg-slate-100 text-slate-700 border-slate-200",
  },
  scheduled: {
    label: "Programada",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  published: {
    label: "Publicada",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  failed: {
    label: "Error",
    className: "bg-red-50 text-red-700 border-red-200",
  },
};

const STATUS_FILTERS: { value: SocialPostStatus | "all"; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "scheduled", label: "Programadas" },
  { value: "draft", label: "Borradores" },
  { value: "published", label: "Publicadas" },
  { value: "failed", label: "Con error" },
];

const MEDIA_TYPE_LABEL: Record<SocialMediaType, string> = {
  image: "Imagen",
  video: "Vídeo",
  carousel: "Carrusel",
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "Sin fecha";
  return new Date(iso).toLocaleString("es-ES", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dayKeyOf(post: SocialPost): string | null {
  const iso = post.scheduled_for ?? post.published_at;
  return iso ? iso.slice(0, 10) : null;
}

function dayLabel(key: string): string {
  if (key === "sin-fecha") return "Sin fecha";
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const tomorrowKey = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
  if (key === todayKey) return "Hoy";
  if (key === tomorrowKey) return "Mañana";
  return new Date(`${key}T12:00:00`).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

type Group = { key: string; label: string; posts: SocialPost[] };

function groupPosts(posts: SocialPost[]): Group[] {
  const buckets = new Map<string, SocialPost[]>();
  for (const post of posts) {
    const key = dayKeyOf(post) ?? "sin-fecha";
    const bucket = buckets.get(key);
    if (bucket) bucket.push(post);
    else buckets.set(key, [post]);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => {
      if (a === "sin-fecha") return 1;
      if (b === "sin-fecha") return -1;
      return a.localeCompare(b);
    })
    .map(([key, items]) => ({
      key,
      label: dayLabel(key),
      posts: [...items].sort((a, b) => {
        const av = a.scheduled_for ? new Date(a.scheduled_for).getTime() : 0;
        const bv = b.scheduled_for ? new Date(b.scheduled_for).getTime() : 0;
        return av - bv;
      }),
    }));
}

function StatusChip({ status }: { status: SocialPostStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

function Thumb({ post }: { post: SocialPost }) {
  const src = post.media?.[0];
  if (src && post.media_type !== "video") {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-14 w-14 shrink-0 rounded-lg border border-border/70 object-cover"
      />
    );
  }
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted text-muted-foreground">
      {post.media_type === "video" ? <Video className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
    </div>
  );
}

function PostDialog({ post, onClose }: { post?: SocialPost; onClose: () => void }) {
  const editing = Boolean(post);
  const [caption, setCaption] = useState(post?.caption ?? "");
  const [urls, setUrls] = useState<string[]>(post?.media?.length ? post.media : [""]);
  const [mediaType, setMediaType] = useState<SocialMediaType>(post?.media_type ?? "image");
  const [scheduled, setScheduled] = useState(toLocalInput(post?.scheduled_for ?? null));
  const [publishNow, setPublishNow] = useState(false);
  const [error, setError] = useState("");

  const create = useCreateSocialPost();
  const update = useUpdateSocialPost();
  const isPending = create.isPending || update.isPending;

  const cleanUrls = useMemo(() => urls.map((u) => u.trim()).filter(Boolean), [urls]);
  const isCarousel = cleanUrls.length > 1;

  function setUrl(index: number, value: string) {
    setUrls((prev) => prev.map((u, i) => (i === index ? value : u)));
  }

  function addUrl() {
    setUrls((prev) => (prev.length >= MEDIA_MAX ? prev : [...prev, ""]));
  }

  function removeUrl(index: number) {
    setUrls((prev) => (prev.length <= 1 ? [""] : prev.filter((_, i) => i !== index)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!cleanUrls.length) {
      setError("Añade al menos una URL de imagen o vídeo.");
      return;
    }
    const media_type: SocialMediaType = isCarousel ? "carousel" : mediaType;
    try {
      if (editing && post) {
        await update.mutateAsync({
          id: post.id,
          caption,
          media: cleanUrls,
          media_type,
          scheduled_for: fromLocalInput(scheduled),
        });
      } else {
        await create.mutateAsync({
          caption,
          media: cleanUrls,
          media_type,
          scheduled_for: fromLocalInput(scheduled),
          publish_now: publishNow,
        });
      }
      onClose();
    } catch (err) {
      setError(socialErrorText(err, "No se pudo guardar la publicación"));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <div className="my-8 w-full max-w-2xl rounded-2xl border border-border/70 bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {editing ? "Editar publicación" : "Nueva publicación"}
            </h2>
            <p className="text-xs text-muted-foreground">
              Instagram · imágenes o vídeo por URL, con fecha de publicación opcional.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="social-caption">Texto (caption)</Label>
              <span
                className={`text-xs ${caption.length > CAPTION_MAX ? "font-semibold text-red-600" : "text-muted-foreground"}`}
              >
                {caption.length}/{CAPTION_MAX}
              </span>
            </div>
            <textarea
              id="social-caption"
              value={caption}
              maxLength={CAPTION_MAX}
              onChange={(e) => setCaption(e.target.value)}
              rows={5}
              placeholder="Escribe el texto de la publicación…"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm shadow-sm outline-none focus:ring-2 focus:ring-cyan-500/40"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Imágenes o vídeo (URL)</Label>
              <span className="text-xs text-muted-foreground">
                {cleanUrls.length}/{MEDIA_MAX}
              </span>
            </div>
            <div className="space-y-2">
              {urls.map((url, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={url}
                    onChange={(e) => setUrl(index, e.target.value)}
                    placeholder="https://…/imagen.jpg"
                    className="h-9 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => removeUrl(index)}
                    className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-red-600"
                    aria-label="Quitar URL"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addUrl}
              disabled={urls.length >= MEDIA_MAX}
              className="gap-2"
            >
              <Plus className="h-4 w-4" /> Añadir URL
            </Button>
            <p className="text-xs text-muted-foreground">
              Varias URLs se publican como carrusel. Máximo {MEDIA_MAX}.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="social-media-type">Tipo</Label>
              <select
                id="social-media-type"
                value={isCarousel ? "carousel" : mediaType}
                onChange={(e) => setMediaType(e.target.value as SocialMediaType)}
                disabled={isCarousel}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm shadow-sm disabled:opacity-70"
              >
                <option value="image">Imagen</option>
                <option value="video">Vídeo</option>
                <option value="carousel">Carrusel</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="social-scheduled">Fecha y hora</Label>
              <Input
                id="social-scheduled"
                type="datetime-local"
                value={scheduled}
                onChange={(e) => setScheduled(e.target.value)}
                className="h-9 text-sm"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Sin fecha se guarda como borrador. Con fecha, el sistema la publica automáticamente
            en los 5 minutos siguientes.
          </p>

          {!editing && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(e) => setPublishNow(e.target.checked)}
                className="h-4 w-4 rounded border-border"
              />
              Publicar ahora (ignora la fecha)
            </label>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing
                ? "Guardar cambios"
                : publishNow
                  ? "Publicar ahora"
                  : scheduled
                    ? "Programar"
                    : "Guardar borrador"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SocialManagerPage() {
  const [statusFilter, setStatusFilter] = useState<SocialPostStatus | "all">("all");
  const { data: posts = [], isLoading, isError } = useSocialPosts(
    statusFilter === "all" ? undefined : statusFilter
  );
  const [dialog, setDialog] = useState<{ open: boolean; post?: SocialPost }>({ open: false });
  const [actionError, setActionError] = useState("");

  const publish = usePublishSocialPost();
  const remove = useDeleteSocialPost();

  const groups = useMemo(() => groupPosts(posts), [posts]);

  async function handlePublish(post: SocialPost) {
    setActionError("");
    try {
      await publish.mutateAsync(post.id);
    } catch (err) {
      setActionError(socialErrorText(err, "No se pudo publicar"));
    }
  }

  async function handleDelete(post: SocialPost) {
    const label = post.caption.trim().slice(0, 40) || `#${post.id}`;
    if (!window.confirm(`¿Borrar la publicación "${label}"?`)) return;
    setActionError("");
    try {
      await remove.mutateAsync(post.id);
    } catch (err) {
      setActionError(socialErrorText(err, "No se pudo borrar"));
    }
  }

  const scheduledCount = posts.filter((p) => p.status === "scheduled").length;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Instagram className="h-5 w-5 text-cyan-600" />
            <h1 className="text-2xl font-semibold">Gestor de redes</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {scheduledCount > 0
              ? `${scheduledCount} publicación${scheduledCount === 1 ? "" : "es"} programada${scheduledCount === 1 ? "" : "s"}.`
              : "Programa publicaciones de Instagram o publica al momento."}
          </p>
        </div>
        <Button onClick={() => setDialog({ open: true })} className="gap-2">
          <Plus className="h-4 w-4" /> Nueva publicación
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => setStatusFilter(filter.value)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === filter.value
                ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-800"
                : "border-border/70 text-muted-foreground hover:bg-muted/60"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {isLoading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando publicaciones…
        </Card>
      ) : isError ? (
        <Card className="border-red-200 bg-red-50 p-6 text-sm text-red-700">
          No se pudieron cargar las publicaciones.
        </Card>
      ) : groups.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-10 text-center">
          <CalendarClock className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">Todavía no hay publicaciones</p>
          <p className="text-xs text-muted-foreground">
            Crea la primera con el botón «Nueva publicación».
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} className="space-y-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold capitalize">{group.label}</h2>
                <span className="text-xs text-muted-foreground">({group.posts.length})</span>
              </div>

              <div className="space-y-2">
                {group.posts.map((post) => {
                  const isPublishing = publish.isPending && publish.variables === post.id;
                  const isDeleting = remove.isPending && remove.variables === post.id;
                  return (
                    <Card
                      key={post.id}
                      className={`p-3 ${post.status === "failed" ? "border-red-200" : ""}`}
                    >
                      <div className="flex items-start gap-3">
                        <Thumb post={post} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusChip status={post.status} />
                            <span className="text-xs text-muted-foreground">
                              {post.scheduled_for
                                ? fmtDateTime(post.scheduled_for)
                                : post.published_at
                                  ? `Publicada ${fmtDateTime(post.published_at)}`
                                  : "Sin programar"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              · {MEDIA_TYPE_LABEL[post.media_type] ?? post.media_type}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm">
                            {post.caption || <span className="text-muted-foreground">Sin texto</span>}
                          </p>
                          {post.external_id && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              ID Instagram: {post.external_id}
                            </p>
                          )}
                          {post.status === "failed" && post.error && (
                            <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span className="break-words">{post.error}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                          {post.status !== "published" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handlePublish(post)}
                                disabled={isPublishing || isDeleting}
                                className="gap-1.5"
                                title="Publicar ahora"
                              >
                                {isPublishing ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : post.status === "failed" ? (
                                  <Send className="h-3.5 w-3.5" />
                                ) : (
                                  <Clock className="h-3.5 w-3.5" />
                                )}
                                Publicar ahora
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDialog({ open: true, post })}
                                disabled={isPublishing || isDeleting}
                                title="Editar"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleDelete(post)}
                                disabled={isPublishing || isDeleting}
                                title="Borrar"
                                className="text-red-600 hover:text-red-700"
                              >
                                {isDeleting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </>
                          )}
                          {post.status === "published" && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-4 w-4" /> En Instagram
                            </span>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {dialog.open && (
        <PostDialog post={dialog.post} onClose={() => setDialog({ open: false })} />
      )}
    </div>
  );
}
