import { useCallback } from "react";

import { useUserLayoutConfig, type LayoutWidget } from "@/shared/useUserLayoutConfig";
import { getWidgetDef } from "@/modules/dashboard/widgetRegistry";

export type WidgetSize = "full" | "half";

export interface WidgetConfig {
  id: string;
  size: WidgetSize;
}

export interface TrainingConfig {
  widgets: WidgetConfig[];
}

export const DEFAULT_TRAINING_CONFIG: TrainingConfig = {
  widgets: [
    { id: "coach-reading", size: "full" },
    { id: "activity-evaluation", size: "full" },
    { id: "records", size: "full" },
    { id: "pedaling", size: "half" },
    { id: "running-dynamics", size: "half" },
    { id: "weekly-load", size: "half" },
    { id: "zone-distribution", size: "half" },
    { id: "training-activities", size: "full" },
  ],
};

/** Clave del backend (user_preferences) donde se guarda el layout de entrenamiento. */
export const TRAINING_PREFERENCE_KEY = "training-config";
/** Clave local por usuario (respuesta instantánea/offline). */
const STORAGE_PREFIX = "training-config-v1";
/** Clave global de versiones antiguas: solo se lee para migrar una vez. */
const LEGACY_GLOBAL_KEY = "training-config-v1";

/**
 * "Actividades recientes" y "Actividades de entrenamiento" pintan la misma lista:
 * si conviven, se descarta la antigua.
 */
function normalizeWidgets(widgets: LayoutWidget[]): LayoutWidget[] {
  if (!widgets.some((widget) => widget.id === "training-activities")) return widgets;
  return widgets.filter((widget) => widget.id !== "recent-activities");
}

export function useTrainingConfig(userIdProp: number) {
  const isValidId = useCallback((id: string) => Boolean(getWidgetDef(id)), []);
  const normalize = useCallback((widgets: LayoutWidget[]) => normalizeWidgets(widgets), []);

  return useUserLayoutConfig(userIdProp, {
    storagePrefix: STORAGE_PREFIX,
    preferenceKey: TRAINING_PREFERENCE_KEY,
    legacyGlobalKey: LEGACY_GLOBAL_KEY,
    defaultConfig: DEFAULT_TRAINING_CONFIG,
    isValidId,
    normalize,
  });
}
