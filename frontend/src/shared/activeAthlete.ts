import { createContext, useContext } from "react";

/**
 * Atleta activo seleccionado en la cabecera del menú lateral.
 * `null` = los datos del propio usuario. Solo admin/entrenador pueden fijarlo.
 */
export const ActiveAthleteContext = createContext<number | null>(null);
export const ActiveAthleteReadOnlyContext = createContext(false);

export function useActiveAthleteId(): number | null {
  return useContext(ActiveAthleteContext);
}

export function useActiveAthleteReadOnly(): boolean {
  return useContext(ActiveAthleteReadOnlyContext);
}
