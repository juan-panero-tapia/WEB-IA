import { useEffect, useRef, useState } from "react";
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
    { id: "form-trends", size: "full" },
    { id: "recent-activities", size: "half" },
    { id: "sleep-7nights", size: "half" },
  ],
};

function storageKey(userId: number): string {
  return `dashboard-config-v1-${userId}`;
}

function loadConfig(userId: number): DashboardConfig {
  if (!userId) return DEFAULT_DASHBOARD_CONFIG;
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return DEFAULT_DASHBOARD_CONFIG;
    const parsed = JSON.parse(raw) as DashboardConfig;
    if (!Array.isArray(parsed?.widgets)) return DEFAULT_DASHBOARD_CONFIG;
    return {
      widgets: parsed.widgets.filter((widget) => typeof widget?.id === "string" && (widget.size === "full" || widget.size === "half") && Boolean(getWidgetDef(widget.id))),
    };
  } catch {
    return DEFAULT_DASHBOARD_CONFIG;
  }
}

function persist(userId: number, config: DashboardConfig): void {
  if (!userId) return;
  localStorage.setItem(storageKey(userId), JSON.stringify(config));
}

export function useDashboardConfig(userId: number) {
  const [config, setConfig] = useState<DashboardConfig>(() => loadConfig(userId));
  // Track which userId we already loaded for, so we only reload from localStorage
  // when transitioning to a genuinely new valid userId rather than re-running on
  // every render or overwriting in-memory changes with a DEFAULT fallback.
  const loadedForUserRef = useRef(userId);

  useEffect(() => {
    if (!userId) return;                              // no-op for unauthenticated (userId=0)
    if (userId === loadedForUserRef.current) return;  // same user — lazy init already ran
    loadedForUserRef.current = userId;
    setConfig(loadConfig(userId));
  }, [userId]);

  function update(next: DashboardConfig) {
    setConfig(next);
    persist(userId, next);
  }

  function addWidget(id: string, size: WidgetSize = "half") {
    if (config.widgets.some((w) => w.id === id)) return;
    update({ widgets: [...config.widgets, { id, size }] });
  }

  function removeWidget(id: string) {
    update({ widgets: config.widgets.filter((w) => w.id !== id) });
  }

  function toggleSize(id: string) {
    update({
      widgets: config.widgets.map((w) =>
        w.id === id ? { ...w, size: w.size === "full" ? "half" : "full" } : w
      ),
    });
  }

  function moveWidget(id: string, direction: "up" | "down") {
    const idx = config.widgets.findIndex((w) => w.id === id);
    if (idx < 0) return;
    const arr = [...config.widgets];
    if (direction === "up" && idx > 0) {
      [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
    } else if (direction === "down" && idx < arr.length - 1) {
      [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
    }
    update({ widgets: arr });
  }

  function resetConfig() {
    update(DEFAULT_DASHBOARD_CONFIG);
  }

  return { config, addWidget, removeWidget, toggleSize, moveWidget, resetConfig };
}
