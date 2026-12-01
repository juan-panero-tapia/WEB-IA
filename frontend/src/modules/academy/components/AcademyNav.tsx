import { NavLink } from "react-router-dom";

import { useAuthStore } from "@/shared/auth.store";

const baseItem =
  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors";

/**
 * Menú de la Academia. Documentos es la sección principal; Insta solo aparece
 * para administradores. Si no hay más de una sección, no se muestra el menú.
 */
export default function AcademyNav() {
  const isAdmin = useAuthStore((s) => s.user?.role === "admin");

  if (!isAdmin) return null;

  const itemClass = ({ isActive }: { isActive: boolean }) =>
    `${baseItem} ${
      isActive
        ? "bg-primary text-primary-foreground shadow-sm"
        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
    }`;

  return (
    <div className="flex w-fit flex-wrap gap-1 rounded-full border border-border/70 bg-background/80 p-1 shadow-sm backdrop-blur">
      <NavLink to="/academy" end className={itemClass}>
        Documentos
      </NavLink>
      <NavLink to="/academy/insta" className={itemClass}>
        Insta
      </NavLink>
    </div>
  );
}
