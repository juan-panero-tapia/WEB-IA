/**
 * Shared activity-type colour utilities.
 * Used by ActivityList, CalendarioWidget, WeeklyLoadWidget, etc.
 */

export type SportCategory = "cycling" | "running" | "strength" | "swimming" | "other";

export function getSportCategory(type: string | null | undefined): SportCategory {
  const t = (type ?? "").toLowerCase();
  if (["cycling", "ride", "road_biking", "gravel_cycling", "cyclocross", "mountain_biking", "indoor_cycling", "virtual_ride", "bike", "cycling_generic"].includes(t))
    return "cycling";
  if (["running", "trail_running", "treadmill_running", "track_running"].includes(t))
    return "running";
  if (["strength_training", "fitness_equipment", "yoga", "pilates", "elliptical", "cardio"].includes(t))
    return "strength";
  if (["swimming", "open_water_swimming", "pool_swimming"].includes(t))
    return "swimming";
  return "other";
}

export function activityTypeLabel(type: string | null | undefined): string {
  const map: Record<string, string> = {
    cycling: "Ciclismo",
    ride: "Ciclismo",
    road_biking: "Ruta",
    gravel_cycling: "Gravel",
    cyclocross: "Ciclocross",
    mountain_biking: "MTB",
    indoor_cycling: "Indoor",
    virtual_ride: "Virtual",
    bike: "Ciclismo",
    cycling_generic: "Ciclismo",
    running: "Carrera",
    trail_running: "Trail",
    treadmill_running: "Cinta",
    track_running: "Pista",
    swimming: "Natación",
    open_water_swimming: "Natación",
    pool_swimming: "Piscina",
    strength_training: "Fuerza",
    fitness_equipment: "Fuerza",
    walking: "Caminar",
    hiking: "Senderismo",
    triathlon: "Triatlón",
    yoga: "Yoga",
    pilates: "Pilates",
    elliptical: "Elíptica",
    cardio: "Cardio",
  };
  return type ? (map[type.toLowerCase()] ?? type) : "Actividad";
}

/** Tailwind badge classes for completed activities — bg + text + hover */
export const SPORT_BADGE_COLORS: Record<SportCategory, string> = {
  cycling:  "bg-blue-100 text-blue-800 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-800/60",
  running:  "bg-green-100 text-green-800 hover:bg-green-200 dark:bg-green-900/50 dark:text-green-300 dark:hover:bg-green-800/60",
  strength: "bg-purple-100 text-purple-800 hover:bg-purple-200 dark:bg-purple-900/50 dark:text-purple-300 dark:hover:bg-purple-800/60",
  swimming: "bg-cyan-100 text-cyan-800 hover:bg-cyan-200 dark:bg-cyan-900/50 dark:text-cyan-300 dark:hover:bg-cyan-800/60",
  other:    "bg-orange-100 text-orange-800 hover:bg-orange-200 dark:bg-orange-900/50 dark:text-orange-300 dark:hover:bg-orange-800/60",
};

/** Solid hex colour for chart usage (recharts, etc.) */
export const SPORT_CHART_COLORS: Record<SportCategory, string> = {
  cycling:  "#3b82f6",  // blue-500
  running:  "#22c55e",  // green-500
  strength: "#a855f7",  // purple-500
  swimming: "#06b6d4",  // cyan-500
  other:    "#f97316",  // orange-500
};

/** Left border colour class for table rows */
export const SPORT_BORDER_COLORS: Record<SportCategory, string> = {
  cycling:  "border-l-blue-400",
  running:  "border-l-green-400",
  strength: "border-l-purple-400",
  swimming: "border-l-cyan-400",
  other:    "border-l-orange-400",
};

export const SPORT_CATEGORY_LABELS: Record<SportCategory, string> = {
  cycling:  "Ciclismo",
  running:  "Carrera",
  strength: "Fuerza",
  swimming: "Natación",
  other:    "Otros",
};
