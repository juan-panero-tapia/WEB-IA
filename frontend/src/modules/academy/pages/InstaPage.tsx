import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Images, Search } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import SectionHero from "@/shared/components/SectionHero";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import AcademyNav from "../components/AcademyNav";
import { useCategories, useInstagramPosts } from "../hooks/useAcademy";
import type { AcademyCategory, InstagramPostSummary } from "../types";

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

function buildTree(cats: AcademyCategory[]) {
  const roots = cats.filter((c) => c.parent_id === null);
  const childrenOf = (id: number) => cats.filter((c) => c.parent_id === id);
  return { roots, childrenOf };
}

async function fetchAuthedAsset(assetId: number): Promise<Blob> {
  const token = localStorage.getItem("access_token");
  const res = await fetch(`/api/v1/academy/instagram-assets/${assetId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.blob();
}

function useAuthedAssetUrl(assetId: number | null) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) {
      setUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    fetchAuthedAsset(assetId)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);

  return url;
}

function InstaCard({
  post,
  categories,
  isAdmin,
  onClick,
}: {
  post: InstagramPostSummary;
  categories: AcademyCategory[];
  isAdmin: boolean;
  onClick: () => void;
}) {
  const coverUrl = useAuthedAssetUrl(post.cover_asset_id);
  const cat = categories.find((c) => c.id === post.category_id);

  return (
    <div
      className="group cursor-pointer overflow-hidden rounded-[1.5rem] border border-border/70 bg-background/80 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-lg"
      onClick={onClick}
    >
      {/* Cover image */}
      <div className="relative aspect-square overflow-hidden bg-muted/70">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={post.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="flex w-full h-full items-center justify-center">
            <Images className="h-10 w-10 text-muted-foreground/30" />
          </div>
        )}
        {/* Slides count */}
        <div className="absolute top-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white font-medium">
          {post.slide_count}
        </div>
        {/* PDF badge */}
        {post.pdf_asset_id && (
          <div className="absolute bottom-2 right-2 rounded bg-orange-500 px-1.5 py-0.5 text-[10px] text-white font-semibold">
            PDF
          </div>
        )}
        {/* Draft badge (admin only) */}
        {isAdmin && post.status === "draft" && (
          <div className="absolute top-2 left-2 rounded border border-yellow-200 bg-yellow-100 px-1.5 py-0.5 text-[11px] font-medium text-yellow-700">
            Borrador
          </div>
        )}
      </div>

      {/* Info */}
      <div className="space-y-1.5 p-4">
        <p className="line-clamp-2 text-sm font-semibold leading-snug">{post.title}</p>
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
          {cat && (
            <span className="rounded bg-accent/60 px-1.5 py-0.5 text-accent-foreground font-medium">
              {cat.name}
            </span>
          )}
          {post.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="rounded border px-1.5 py-0.5">{tag}</span>
          ))}
          <span className="ml-auto">{fmtDate(post.created_at)}</span>
        </div>
      </div>
    </div>
  );
}

export default function InstaPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchTimeout, setSearchTimeout] = useState<ReturnType<typeof setTimeout> | null>(null);

  const { data: categories = [] } = useCategories();
  const { data: postsResp, isLoading } = useInstagramPosts({
    status: isAdmin ? undefined : "published",
    category_id: selectedCategoryId,
    search: debouncedSearch || undefined,
    per_page: 100,
  });

  const posts = postsResp?.data ?? [];
  const { roots, childrenOf } = buildTree(categories);

  // Instagram es solo para administradores.
  if (!isAdmin) return <Navigate to="/academy" replace />;

  function handleSearchChange(val: string) {
    setSearch(val);
    if (searchTimeout) clearTimeout(searchTimeout);
    const t = setTimeout(() => setDebouncedSearch(val), 300);
    setSearchTimeout(t);
  }

  const selectedCategory = selectedCategoryId != null
    ? categories.find((c) => c.id === selectedCategoryId)
    : null;

  const publishedCount = posts.filter((post) => post.status === "published").length;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Academia · Insta"
        title="Insta"
        description="Biblioteca visual de carruseles y PDFs para consumir contenido de entrenamiento, tecnica y rendimiento con el mismo lenguaje premium del resto de la plataforma."
        chips={[
          `${posts.length} publicaciones`,
          `${publishedCount} publicadas`,
          isAdmin ? "Modo admin activo" : "Vista atleta",
        ]}
        actions={
          isAdmin ? (
            <Button size="sm" onClick={() => navigate("/academy/admin?tab=instagram")}>
              Gestionar Insta
            </Button>
          ) : undefined
        }
      />

      <AcademyNav />

      <div className={categories.length > 0 ? "grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]" : "space-y-4"}>
        {/* Sidebar: categories */}
        {categories.length > 0 && (
        <aside className="space-y-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-700 dark:text-cyan-300">Filtros</p>
            <p className="mt-1 text-sm text-muted-foreground">Explora por categoria para encontrar carruseles, PDFs y piezas visuales.</p>
          </div>
          <button
            onClick={() => setSelectedCategoryId(null)}
            className={`w-full rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
              selectedCategoryId === null ? "bg-accent font-medium shadow-sm" : "hover:bg-accent/50"
            }`}
          >
            Todas
          </button>
          {roots.map((root) => (
            <div key={root.id}>
              <button
                onClick={() => setSelectedCategoryId(root.id)}
                className={`w-full rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                  selectedCategoryId === root.id ? "bg-accent font-medium shadow-sm" : "hover:bg-accent/50"
                }`}
              >
                {root.name}
              </button>
              {childrenOf(root.id).map((child) => (
                <button
                  key={child.id}
                  onClick={() => setSelectedCategoryId(child.id)}
                  className={`w-full rounded-2xl py-1.5 pl-6 pr-3 text-left text-xs transition-colors ${
                    selectedCategoryId === child.id
                      ? "bg-accent font-medium shadow-sm"
                      : "hover:bg-accent/50 text-muted-foreground"
                  }`}
                >
                  {child.name}
                </button>
              ))}
            </div>
          ))}
        </aside>
        )}

        {/* Main content */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
            <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Buscar publicaciones…"
              className="h-11 rounded-2xl border-border/70 bg-background/80 pl-9"
            />
            </div>
          </div>

          {selectedCategory && (
            <div className="rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
              <h3 className="text-base font-medium">{selectedCategory.name}</h3>
              {selectedCategory.description && (
                <p className="text-sm text-muted-foreground mt-0.5">{selectedCategory.description}</p>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              Cargando publicaciones de Instagram...
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              {debouncedSearch
                ? "Sin resultados para tu búsqueda."
                : "Sin publicaciones en esta categoría."}
            </div>
          ) : (
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {posts.map((post) => (
                <InstaCard
                  key={post.id}
                  post={post}
                  categories={categories}
                  isAdmin={isAdmin}
                  onClick={() => navigate(`/academy/ig-${post.id}`)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
