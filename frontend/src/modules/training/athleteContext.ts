import { createContext, useContext } from "react";
import { useActiveAthleteId, useActiveAthleteReadOnly } from "@/shared/activeAthlete";

/**
 * Atleta cuyo entrenamiento se está viendo. `null` = datos propios.
 * TrainingPage lo provee para que los widgets (lista de actividades, etc.)
 * sepan si deben usar el endpoint de admin o el del usuario autenticado.
 */
export const TrainingAthleteContext = createContext<number | null>(null);

export function useTrainingAthleteId(): number | null {
  const local = useContext(TrainingAthleteContext);
  const global = useActiveAthleteId();
  return local ?? global;
}

/** true cuando la página se muestra en modo solo lectura (vista entrenador). */
export const TrainingReadOnlyContext = createContext(false);

export function useTrainingReadOnly(): boolean {
  const local = useContext(TrainingReadOnlyContext);
  const global = useActiveAthleteReadOnly();
  return local || global;
}
