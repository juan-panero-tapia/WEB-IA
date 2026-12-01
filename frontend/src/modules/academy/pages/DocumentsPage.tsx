import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dumbbell, FileText, Search } from "lucide-react";

import { useAuthStore } from "@/shared/auth.store";
import SectionHero from "@/shared/components/SectionHero";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import AcademyNav from "../components/AcademyNav";
import { useDocuments } from "../hooks/useAcademy";
import type { AcademyDocument } from "../types";

function fmtSize(bytes: number) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function DocumentCard({ doc, onClick }: { doc: AcademyDocument; onClick: () => void }) {
  return (
    <div
      className="group flex cursor-pointer flex-col overflow-hidden rounded-[1.5rem] border border-border/70 bg-background/80 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-lg"
      onClick={onClick}
    >
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(245,158,11,0.18),_transparent_55%),linear-gradient(135deg,_rgba(37,99,235,0.12),_rgba(15,23,42,0.06))]">
        <FileText className="h-12 w-12 text-primary/40 transition-transform duration-300 group-hover:scale-110" />
        <div className="absolute bottom-2 right-2 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
          PDF
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <p className="line-clamp-2 text-sm font-semibold leading-snug">{doc.title}</p>
        {doc.summary && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{doc.summary}</p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-1 pt-1 text-[11px] text-muted-foreground">
          <span className="rounded bg-accent/60 px-1.5 py-0.5 font-medium text-accent-foreground">
            {doc.course}
          </span>
          {doc.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="rounded border px-1.5 py-0.5">
              #{tag}
            </span>
          ))}
          <span className="ml-auto">{fmtSize(doc.size_bytes)}</span>
        </div>
      </div>
    </div>
  );
}

export default function DocumentsPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin";
  const canUseStrength =
    user?.role === "admin" || user?.role === "coach" || user?.role === "self_coached";

  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data, isLoading } = useDocuments();
  const docs = data?.items ?? [];

  const courses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const doc of docs) counts.set(doc.course, (counts.get(doc.course) ?? 0) + 1);
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [docs]);

  const filtered = useMemo(() => {
    const term = normalize(search.trim());
    return docs.filter((doc) => {
      if (selectedCourse && doc.course !== selectedCourse) return false;
      if (!term) return true;
      const haystack = normalize(
        [doc.title, doc.summary ?? "", doc.course, doc.tags.join(" ")].join(" "),
      );
      return haystack.includes(term);
    });
  }, [docs, search, selectedCourse]);

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Academia · Documentos"
        title="Documentos"
        description="Biblioteca de PDFs de formación: congresos, papers, guías y presentaciones, agrupados por temática y con resumen y hashtags."
        chips={[
          `${docs.length} documentos`,
          `${courses.length} grupos`,
          "PDF",
          isAdmin ? "Modo admin activo" : "Vista atleta",
        ]}
        actions={
          isAdmin ? (
            <Button size="sm" onClick={() => navigate("/academy/admin?tab=documents")}>
              Gestionar documentos
            </Button>
          ) : undefined
        }
      />

      <AcademyNav />

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-700 dark:text-cyan-300">
              Grupos
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Filtra la biblioteca por congreso, curso o temática.
            </p>
          </div>
          <button
            onClick={() => setSelectedCourse(null)}
            className={`flex w-full items-center justify-between rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
              selectedCourse === null ? "bg-accent font-medium shadow-sm" : "hover:bg-accent/50"
            }`}
          >
            <span>Todos</span>
            <span className="text-xs text-muted-foreground">{docs.length}</span>
          </button>
          {courses.map((course) => (
            <button
              key={course.name}
              onClick={() => setSelectedCourse(course.name)}
              className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                selectedCourse === course.name ? "bg-accent font-medium shadow-sm" : "hover:bg-accent/50"
              }`}
            >
              <span className="min-w-0 truncate">{course.name}</span>
              <span className="text-xs text-muted-foreground">{course.count}</span>
            </button>
          ))}
        </aside>

        <div className="min-w-0 space-y-4">
          <div className="rounded-[1.5rem] border border-border/70 bg-background/80 p-4 shadow-sm backdrop-blur">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por título, resumen o hashtag…"
                className="h-11 rounded-2xl border-border/70 bg-background/80 pl-9"
              />
            </div>
          </div>

          {canUseStrength && (
            <button
              type="button"
              onClick={() => navigate("/academy/fuerza")}
              className="flex w-full items-center justify-between gap-3 rounded-[1.5rem] border border-border/70 bg-background/80 p-4 text-left shadow-sm transition hover:border-primary/40 hover:shadow-md"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="rounded-2xl bg-primary/10 p-2 text-primary">
                  <Dumbbell className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Fuerza</span>
                  <span className="block text-xs text-muted-foreground">
                    Programas y ejercicios de fuerza, dentro de la Academia.
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">Abrir</span>
            </button>
          )}

          {isLoading ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              Cargando documentos…
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-background/60 p-8 text-sm text-muted-foreground shadow-sm">
              {search.trim() || selectedCourse
                ? "Sin resultados con estos filtros."
                : "Todavía no hay documentos en la biblioteca."}
            </div>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                {filtered.length} documento{filtered.length !== 1 ? "s" : ""}
                {selectedCourse ? ` en «${selectedCourse}»` : ""}.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map((doc) => (
                  <DocumentCard key={doc.id} doc={doc} onClick={() => navigate(`/academy/doc-${doc.id}`)} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
