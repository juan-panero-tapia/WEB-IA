import { useEffect, useRef, useState } from "react";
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
    { id: "weekly-load", size: "half" },
    { id: "zone-distribution", size: "half" },
    { id: "annual-volume", size: "full" },
  ],
};

function storageKey(userId: number): string {
  return `training-config-v1-${userId}`;
}

function loadConfig(userId: number): TrainingConfig {
  if (!userId) return DEFAULT_TRAINING_CONFIG;
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return DEFAULT_TRAINING_CONFIG;
    const parsed = JSON.parse(raw) as TrainingConfig;
    if (!Array.isArray(parsed?.widgets)) return DEFAULT_TRAINING_CONFIG;
    return {
      widgets: parsed.widgets.filter((widget) => typeof widget?.id === "string" && (widget.size === "full" || widget.size === "half") && Boolean(getWidgetDef(widget.id))),
    };
  } catch {
    return DEFAULT_TRAINING_CONFIG;
  }
}

function persist(userId: number, config: TrainingConfig): void {
  if (!userId) return;
  localStorage.setItem(storageKey(userId), JSON.stringify(config));
}

export function useTrainingConfig(userId: number) {
  const [config, setConfig] = useState<TrainingConfig>(() => loadConfig(userId));
  const loadedForUserRef = useRef(userId);

  useEffect(() => {
    if (!userId) return;
    if (userId === loadedForUserRef.current) return;
    loadedForUserRef.current = userId;
    setConfig(loadConfig(userId));
  }, [userId]);

  function update(next: TrainingConfig) {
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
    update(DEFAULT_TRAINING_CONFIG);
  }

  return { config, addWidget, removeWidget, toggleSize, moveWidget, resetConfig };
}
