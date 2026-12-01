import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Search } from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import SectionHero from "@/shared/components/SectionHero";
import { Input } from "@/shared/components/ui/input";
import { useArticles, useCategories, useInstagramPosts, useWebLinks } from "../hooks/useAcademy";
import type { AcademyCategory } from "../types";

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

function buildTree(cats: AcademyCategory[]) {
  const roots = cats.filter((c) => c.parent_id === null);
  const childrenOf = (id: number) => cats.filter((c) => c.parent_id === id);
  return { roots, childrenOf };
}

function hostLabel(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function AcademyPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchTimeout, setSearchTimeout] = useState<ReturnType<typeof setTimeout> | null>(null);

  const { data: categories = [] } = useCategories();
  const { data: articlesResp, isLoading } = useArticles({
    status: isAdmin ? undefined : "published",
    category_id: selectedCategoryId,
    search: debouncedSearch || undefined,
    per_page: 50,
  });
  const { data: instagramResp, isLoading: isLoadingInstagram } = useInstagramPosts({
    status: isAdmin ? undefined : "published",
    category_id: selectedCategoryId,
    search: debouncedSearch || undefined,
    per_page: 50,
  });
  const { data: webLinksResp, isLoading: isLoadingWebLinks } = useWebLinks({
    status: isAdmin ? undefined : "published",
    category_id: selectedCategoryId,
    search: debouncedSearch || undefined,
    per_page: 50,
  });

  const articles = articlesResp?.data ?? [];
  const instagramPosts = instagramResp?.data ?? [];
  const webLinks = webLinksResp?.data ?? [];
  const { roots, childrenOf } = buildTree(categories);

  const items = [
    ...articles.map((article) => ({
      kind: "article" as const,
      id: article.id,
      title: article.title,
      category_id: article.category_id,
      tags: article.tags,
      status: article.status,
      created_at: article.created_at,
      meta: null as string | null,
      href: `/academy/${article.id}`,
    })),
    ...instagramPosts.map((post) => ({
      kind: "instagram" as const,
      id: post.id,
      title: post.title,
      category_id: post.category_id,
      tags: post.tags,
      status: post.status,
      created_at: post.created_at,
      meta: `${post.slide_count} slides`,
      href: `/academy/ig-${post.id}`,
    })),
    ...webLinks.map((link) => ({
      kind: "web" as const,
      id: link.id,
      title: link.title,
      category_id: link.category_id,
      tags: link.tags,
      status: link.status,
      created_at: link.created_at,
      meta: link.read_status === "ready" ? hostLabel(link.url) : link.read_status === "error" ? "Lectura pendiente de revisar" : "Leyendo contenido",
      href: `/academy/web-${link.id}`,
      source_url: link.url,
      notes: link.content_preview || link.notes,
    })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  function handleSearchChange(val: string) {
    setSearch(val);
    if (searchTimeout) clearTimeout(searchTimeout);
    const t = setTimeout(() => setDebouncedSearch(val), 300);
    setSearchTimeout(t);
  }

  const selectedCategory = selectedCategoryId != null
    ? categories.find((c) => c.id === selectedCategoryId)
    : null;

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Academy"
        title="Academia de rendimiento"
        description="Explora articulos, enlaces de referencia y piezas visuales desde una biblioteca comun para consulta y curacion interna."
        chips={["Articulos", "Web", "Insta", "Formacion"]}
        actions={isAdmin ? <Button size="sm" onClick={() => navigate("/academy/admin")}>Gestionar contenido</Button> : undefined}
      />

      <div className="flex gap-6">
        {/* Sidebar: categories */}
        <aside className="w-52 shrink-0 space-y-1">
          <button
            onClick={() => setSelectedCategoryId(null)}
            className={`w-full text-left rounded px-3 py-1.5 text-sm transition-colors ${
              selectedCategoryId === null ? "bg-accent font-medium" : "hover:bg-accent/50"
            }`}
          >
            Todos los recursos
          </button>
          {roots.map((root) => (
            <div key={root.id}>
              <button
                onClick={() => setSelectedCategoryId(root.id)}
                className={`w-full text-left rounded px-3 py-1.5 text-sm transition-colors ${
                  selectedCategoryId === root.id ? "bg-accent font-medium" : "hover:bg-accent/50"
                }`}
              >
                {root.name}
              </button>
              {childrenOf(root.id).map((child) => (
                <button
                  key={child.id}
                  onClick={() => setSelectedCategoryId(child.id)}
                  className={`w-full text-left rounded pl-6 pr-3 py-1 text-xs transition-colors ${
                    selectedCategoryId === child.id ? "bg-accent font-medium" : "hover:bg-accent/50 text-muted-foreground"
                  }`}
                >
                  {child.name}
                </button>
              ))}
            </div>
          ))}
        </aside>

        {/* Main content */}
        <div className="flex-1 space-y-4 min-w-0">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Buscar recursos y enlaces..."
              className="pl-9"
            />
          </div>

          {selectedCategory && (
            <div>
              <h3 className="text-base font-medium">{selectedCategory.name}</h3>
              {selectedCategory.description && (
                <p className="text-sm text-muted-foreground mt-0.5">{selectedCategory.description}</p>
              )}
            </div>
          )}

          {isLoading || isLoadingInstagram || isLoadingWebLinks ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {debouncedSearch ? "Sin resultados para tu búsqueda." : "Sin recursos publicados en esta categoría."}
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const cat = categories.find((c) => c.id === item.category_id);
                return (
                  <Card
                    key={`${item.kind}-${item.id}`}
                    className="cursor-pointer hover:bg-accent/30 transition-colors"
                      onClick={() => navigate(item.href)}
                  >
                    <CardHeader className="pb-2 pt-4 px-4">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-sm font-medium leading-snug">{item.title}</CardTitle>
                        {isAdmin && item.status === "draft" && (
                          <span className="shrink-0 rounded border border-yellow-200 bg-yellow-100 px-1.5 py-0.5 text-[11px] font-medium text-yellow-700">
                            Borrador
                          </span>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="pb-3 px-4">
                      {item.kind === "web" && item.notes && (
                        <p className="mb-2 text-xs text-muted-foreground">{item.notes}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          item.kind === "instagram"
                            ? "bg-orange-100 text-orange-700"
                            : item.kind === "web"
                              ? "bg-cyan-100 text-cyan-700"
                            : "bg-slate-100 text-slate-700"
                        }`}>
                          {item.kind === "instagram" ? "Insta" : item.kind === "web" ? "Web" : "Articulo"}
                        </span>
                        {cat && (
                          <span className="rounded bg-accent/60 px-1.5 py-0.5 text-accent-foreground text-[11px]">
                            {cat.name}
                          </span>
                        )}
                        {item.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="rounded border px-1.5 py-0.5 text-[11px]">{tag}</span>
                        ))}
                        {item.meta && <span>{item.meta}</span>}
                        {item.kind === "web" && <ExternalLink className="h-3.5 w-3.5" />}
                        <span className="ml-auto">{fmtDate(item.created_at)}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" variant="ghost" onClick={(event) => { event.stopPropagation(); navigate(item.href); }}>
                          Ver recurso
                        </Button>
                        {item.kind === "web" && "source_url" in item && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(event) => {
                              event.stopPropagation();
                              window.open(item.source_url, "_blank", "noopener,noreferrer");
                            }}
                          >
                            Abrir web
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
