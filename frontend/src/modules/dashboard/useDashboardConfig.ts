import { useCallback } from "react";

import { useUserLayoutConfig } from "@/shared/useUserLayoutConfig";
import { getWidgetDef } from "./widgetRegistry";

export type WidgetSize = "full" | "half";

export interface WidgetConfig {
  id: string;
  size: WidgetSize;
}

export interface DashboardConfig {
  widgets: WidgetConfig[];
}

export const DEFAULT_DASHBOARD_CONFIG: DashboardConfig = {
  widgets: [
    { id: "coach-reading", size: "full" },
    { id: "activity-evaluation", size: "full" },
    { id: "records", size: "full" },
    { id: "pedaling", size: "half" },
    { id: "running-dynamics", size: "half" },
    { id: "form-trends", size: "full" },
    { id: "recent-activities", size: "half" },
    { id: "sleep-7nights", size: "half" },
  ],
};

/** Clave del backend (user_preferences) donde se guarda el layout del dashboard. */
export const DASHBOARD_PREFERENCE_KEY = "dashboard-config";
/** Clave local por usuario (se conserva para respuesta instantánea/offline). */
const STORAGE_PREFIX = "dashboard-config-v1";
/** Clave global de versiones antiguas: solo se lee para migrar una vez. */
const LEGACY_GLOBAL_KEY = "dashboard-config-v1";

export function useDashboardConfig(userIdProp: number) {
  const isValidId = useCallback((id: string) => Boolean(getWidgetDef(id)), []);

  return useUserLayoutConfig(userIdProp, {
    storagePrefix: STORAGE_PREFIX,
    preferenceKey: DASHBOARD_PREFERENCE_KEY,
    legacyGlobalKey: LEGACY_GLOBAL_KEY,
    defaultConfig: DEFAULT_DASHBOARD_CONFIG,
    isValidId,
  });
}
