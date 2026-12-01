export interface ActivityTypeColors {
  bg: string;
  text: string;
  dot: string;
  border: string;
}

/**
 * Paleta por familia de deporte. Cada familia tiene 4 tonos (del más claro al
 * más oscuro) para distinguir el subtipo manteniendo el mismo color base.
 */
const FAMILY_SHADES: Record<string, [ActivityTypeColors, ActivityTypeColors, ActivityTypeColors, ActivityTypeColors]> = {
  blue: [
    { bg: "bg-blue-50",  text: "text-blue-700",  dot: "bg-blue-400", border: "border-blue-200" },
    { bg: "bg-blue-100", text: "text-blue-800",  dot: "bg-blue-500", border: "border-blue-300" },
    { bg: "bg-blue-200", text: "text-blue-900",  dot: "bg-blue-600", border: "border-blue-400" },
    { bg: "bg-blue-300", text: "text-blue-950",  dot: "bg-blue-700", border: "border-blue-500" },
  ],
  red: [
    { bg: "bg-red-50",   text: "text-red-700",   dot: "bg-red-400",  border: "border-red-200" },
    { bg: "bg-red-100",  text: "text-red-800",   dot: "bg-red-500",  border: "border-red-300" },
    { bg: "bg-red-200",  text: "text-red-900",   dot: "bg-red-600",  border: "border-red-400" },
    { bg: "bg-red-300",  text: "text-red-950",   dot: "bg-red-700",  border: "border-red-500" },
  ],
  pink: [
    { bg: "bg-pink-50",  text: "text-pink-700",  dot: "bg-pink-400", border: "border-pink-200" },
    { bg: "bg-pink-100", text: "text-pink-800",  dot: "bg-pink-500", border: "border-pink-300" },
    { bg: "bg-pink-200", text: "text-pink-900",  dot: "bg-pink-600", border: "border-pink-400" },
    { bg: "bg-pink-300", text: "text-pink-950",  dot: "bg-pink-700", border: "border-pink-500" },
  ],
  cyan: [
    { bg: "bg-cyan-50",  text: "text-cyan-700",  dot: "bg-cyan-400", border: "border-cyan-200" },
    { bg: "bg-cyan-100", text: "text-cyan-800",  dot: "bg-cyan-500", border: "border-cyan-300" },
    { bg: "bg-cyan-200", text: "text-cyan-900",  dot: "bg-cyan-600", border: "border-cyan-400" },
    { bg: "bg-cyan-300", text: "text-cyan-950",  dot: "bg-cyan-700", border: "border-cyan-500" },
  ],
  lime: [
    { bg: "bg-lime-50",  text: "text-lime-700",  dot: "bg-lime-400", border: "border-lime-200" },
    { bg: "bg-lime-100", text: "text-lime-800",  dot: "bg-lime-500", border: "border-lime-300" },
    { bg: "bg-lime-200", text: "text-lime-900",  dot: "bg-lime-600", border: "border-lime-400" },
    { bg: "bg-lime-300", text: "text-lime-950",  dot: "bg-lime-700", border: "border-lime-500" },
  ],
  teal: [
    { bg: "bg-teal-50",  text: "text-teal-700",  dot: "bg-teal-400", border: "border-teal-200" },
    { bg: "bg-teal-100", text: "text-teal-800",  dot: "bg-teal-500", border: "border-teal-300" },
    { bg: "bg-teal-200", text: "text-teal-900",  dot: "bg-teal-600", border: "border-teal-400" },
    { bg: "bg-teal-300", text: "text-teal-950",  dot: "bg-teal-700", border: "border-teal-500" },
  ],
  green: [
    { bg: "bg-green-50",  text: "text-green-700", dot: "bg-green-400", border: "border-green-200" },
    { bg: "bg-green-100", text: "text-green-800", dot: "bg-green-500", border: "border-green-300" },
    { bg: "bg-green-200", text: "text-green-900", dot: "bg-green-600", border: "border-green-400" },
    { bg: "bg-green-300", text: "text-green-950", dot: "bg-green-700", border: "border-green-500" },
  ],
  fuchsia: [
    { bg: "bg-fuchsia-50",  text: "text-fuchsia-700", dot: "bg-fuchsia-400", border: "border-fuchsia-200" },
    { bg: "bg-fuchsia-100", text: "text-fuchsia-800", dot: "bg-fuchsia-500", border: "border-fuchsia-300" },
    { bg: "bg-fuchsia-200", text: "text-fuchsia-900", dot: "bg-fuchsia-600", border: "border-fuchsia-400" },
    { bg: "bg-fuchsia-300", text: "text-fuchsia-950", dot: "bg-fuchsia-700", border: "border-fuchsia-500" },
  ],
  indigo: [
    { bg: "bg-indigo-50",  text: "text-indigo-700", dot: "bg-indigo-400", border: "border-indigo-200" },
    { bg: "bg-indigo-100", text: "text-indigo-800", dot: "bg-indigo-500", border: "border-indigo-300" },
    { bg: "bg-indigo-200", text: "text-indigo-900", dot: "bg-indigo-600", border: "border-indigo-400" },
    { bg: "bg-indigo-300", text: "text-indigo-950", dot: "bg-indigo-700", border: "border-indigo-500" },
  ],
  slate: [
    { bg: "bg-slate-50",  text: "text-slate-600", dot: "bg-slate-400", border: "border-slate-200" },
    { bg: "bg-slate-100", text: "text-slate-700", dot: "bg-slate-500", border: "border-slate-300" },
    { bg: "bg-slate-200", text: "text-slate-800", dot: "bg-slate-600", border: "border-slate-400" },
    { bg: "bg-slate-300", text: "text-slate-900", dot: "bg-slate-700", border: "border-slate-500" },
  ],
};

/**
 * Tipo concreto → [familia de color, tono].
 * La familia da el color y el tono (0 claro → 3 oscuro) distingue el subtipo.
 */
const TYPE_STYLE: Record<string, [string, 0 | 1 | 2 | 3]> = {
  // Ciclismo (azul)
  road_biking: ["blue", 0],
  cycling: ["blue", 1],
  bike: ["blue", 1],
  ride: ["blue", 1],
  cycling_generic: ["blue", 1],
  gravel_cycling: ["blue", 2],
  gravelbike: ["blue", 2],
  cyclocross: ["blue", 2],
  mountain_biking: ["blue", 3],
  mountainbike: ["blue", 3],
  indoor_cycling: ["blue", 0],
  virtual_ride: ["blue", 0],
  virtualride: ["blue", 0],

  // Carrera (rojo)
  running: ["red", 1],
  run: ["red", 1],
  treadmill_running: ["red", 0],
  trail_running: ["red", 2],
  trailrun: ["red", 2],

  // Fuerza (rosa)
  strength_training: ["pink", 1],
  strength: ["pink", 1],
  weighttraining: ["pink", 1],
  training: ["pink", 0],

  // Natación (cian)
  lap_swimming: ["cyan", 0],
  swimming: ["cyan", 1],
  swim: ["cyan", 1],
  open_water_swimming: ["cyan", 2],

  // Caminar / senderismo (lima)
  walking: ["lime", 1],
  walk: ["lime", 1],
  hiking: ["lime", 2],
  hike: ["lime", 2],

  // Agua / tabla (teal)
  surfing: ["teal", 1],
  stand_up_paddleboarding: ["teal", 2],
  standuppaddling: ["teal", 2],

  // Raqueta (verde)
  padel: ["green", 1],
  paddelball: ["green", 1],
  tennis: ["green", 2],

  // Cardio / máquinas (fucsia)
  fitness_equipment: ["fuchsia", 1],
  cardio: ["fuchsia", 1],
  elliptical: ["fuchsia", 2],
  stair_climbing: ["fuchsia", 3],

  // Bienestar (índigo)
  yoga: ["indigo", 1],
  pilates: ["indigo", 2],
};

export function activityTypeColor(type: string | null | undefined): ActivityTypeColors {
  const key = (type ?? "").toLowerCase();
  const style = TYPE_STYLE[key];
  if (!style) return FAMILY_SHADES.slate[1];
  return FAMILY_SHADES[style[0]][style[1]];
}

export function activityTypeLabel(type: string | null | undefined): string {
  const map: Record<string, string> = {
    cycling: "Ciclismo",
    road_biking: "Ruta",
    gravel_cycling: "Gravel",
    cyclocross: "Ciclocross",
    mountain_biking: "MTB",
    indoor_cycling: "Indoor",
    virtual_ride: "Virtual",
    bike: "Ciclismo",
    cycling_generic: "Ciclismo",
    ride: "Ruta",
    virtualride: "Virtual",
    mountainbike: "MTB",
    gravelbike: "Gravel",

    running: "Carrera",
    trail_running: "Trail",
    treadmill_running: "Cinta",
    run: "Carrera",
    trailrun: "Trail",

    swimming: "Natacion",
    lap_swimming: "Natacion",
    open_water_swimming: "Aguas Abiertas",
    swim: "Natacion",

    strength_training: "Fuerza",
    strength: "Fuerza",
    weighttraining: "Fuerza",

    surfing: "Surf",
    stand_up_paddleboarding: "SUP",
    standuppaddling: "SUP",

    padel: "Padel",
    paddelball: "Padel",
    tennis: "Tenis",

    walking: "Caminar",
    walk: "Caminar",
    hiking: "Senderismo",
    hike: "Senderismo",

    cardio: "Cardio",
    elliptical: "Elíptica",
    stair_climbing: "Escaleras",

    yoga: "Yoga",
    pilates: "Pilates",

    // Genéricos / sin clasificar
    generic: "Otro",
    training: "Fuerza",            // Garmin FIT sport "training" (sin subtipo) = entrenamiento de fuerza
    fitness_equipment: "Máquinas",
    sport_37: "Otro",
    sport_41: "Otro",
    sport_64: "Otro",
    stop_watch: "Otro",
  };
  if (!type) return "Actividad";
  const mapped = map[type.toLowerCase()];
  if (mapped) return mapped;
  // Fallback legible: "WeightTraining" → "Weight Training", "sport_37" → "Sport 37"
  const spaced = type
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// ── Familia de deporte + subtipo específico ───────────────────────────────────

const CYCLING_KEYS = new Set([
  "cycling", "road_biking", "gravel_cycling", "cyclocross", "mountain_biking",
  "indoor_cycling", "virtual_ride", "bike", "cycling_generic", "ride",
  "virtualride", "mountainbike", "gravelbike", "track_cycling", "bmx",
  "downhill_biking", "e_bike", "ebike",
]);

const RUNNING_KEYS = new Set([
  "running", "trail_running", "treadmill_running", "run", "trailrun", "track_running",
]);

const SWIMMING_KEYS = new Set([
  "swimming", "lap_swimming", "open_water_swimming", "swim",
]);

const STRENGTH_KEYS = new Set([
  "strength_training", "strength", "weighttraining", "training",
]);

export interface ActivitySportSource {
  activity_type?: string | null;
  raw_data?: Record<string, unknown> | null;
}

const GENERIC_SPORT_KEYS = new Set([
  "cycling", "bike", "cycling_generic", "generic", "training", "sport_37", "other",
]);

/**
 * Clave de deporte más específica disponible para una actividad.
 * Prioridad: Garmin `activityType.typeKey` > Intervals `sport` > `sub_type` > `type` > `activity_type`.
 * Si la actividad es de ciclismo y se hizo en rodillo (`trainer`), devuelve `indoor_cycling`.
 */
export function resolveSportKey(a: ActivitySportSource): string | null {
  const raw = (a.raw_data ?? {}) as Record<string, unknown>;
  const garminType = (raw["activityType"] as { typeKey?: unknown } | undefined)?.typeKey;

  const values = [garminType, raw["sport"], raw["sub_type"], raw["type"], a.activity_type]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());

  if (values.length === 0) return null;

  const family = activityFamilyLabel(values[0]);
  const trainer = raw["trainer"] === true || raw["trainer"] === "true";
  if (trainer && family === "Ciclismo" && !values.some((v) => /indoor/i.test(v))) {
    return "indoor_cycling";
  }

  const specific = values.find((v) => !GENERIC_SPORT_KEYS.has(v.toLowerCase()));
  return specific ?? values[0];
}

/** Familia del deporte: Ciclismo, Carrera, Natacion, Fuerza... */
export function activityFamilyLabel(type: string | null | undefined): string {
  const key = (type ?? "").toLowerCase();
  if (CYCLING_KEYS.has(key)) return "Ciclismo";
  if (RUNNING_KEYS.has(key)) return "Carrera";
  if (SWIMMING_KEYS.has(key)) return "Natacion";
  if (STRENGTH_KEYS.has(key)) return "Fuerza";
  return activityTypeLabel(type);
}

/**
 * Tipo de actividad + tipo de deporte.
 * Para ciclismo devuelve p. ej. { family: "Ciclismo", sport: "Ruta", label: "Ciclismo · Ruta" }.
 */
export function activityTypeDetail(a: ActivitySportSource): {
  family: string;
  sport: string | null;
  label: string;
  colorKey: string | null;
} {
  const sportKey = resolveSportKey(a);
  const family = activityFamilyLabel(a.activity_type);
  const sportLabel = sportKey ? activityTypeLabel(sportKey) : null;
  const sport =
    sportLabel && sportLabel.toLowerCase() !== family.toLowerCase() ? sportLabel : null;
  return {
    family,
    sport,
    label: sport ? `${family} · ${sport}` : family,
    colorKey: sportKey ?? a.activity_type ?? null,
  };
}

// ── Categorías de deporte (misma segregación que el listado de actividades) ───

export type SportCategory = "cycling" | "running" | "strength" | "swimming" | "other";

export const SPORT_CATEGORY_KEYS: SportCategory[] = [
  "cycling",
  "running",
  "strength",
  "swimming",
  "other",
];

export const SPORT_CATEGORY_LABELS: Record<SportCategory, string> = {
  cycling: "Ciclismo",
  running: "Carrera",
  strength: "Fuerza",
  swimming: "Natación",
  other: "Otros",
};

export const SPORT_CHART_COLORS: Record<SportCategory, string> = {
  cycling: "#2563eb",
  running: "#ef4444",
  strength: "#db2777",
  swimming: "#06b6d4",
  other: "#94a3b8",
};

/** Familia de deporte agrupada para gráficas (Ciclismo / Carrera / Fuerza / Natación / Otros). */
export function sportCategory(type: string | null | undefined): SportCategory {
  const key = (type ?? "").toLowerCase();
  if (CYCLING_KEYS.has(key)) return "cycling";
  if (RUNNING_KEYS.has(key)) return "running";
  if (SWIMMING_KEYS.has(key)) return "swimming";
  if (STRENGTH_KEYS.has(key)) return "strength";
  return "other";
}
