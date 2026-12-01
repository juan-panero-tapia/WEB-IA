/**
 * Filtro temporal único de la plataforma: últimos 7, 30, 90, 180 y 360 días.
 * Todos los widgets y sus páginas deben usar estas opciones.
 */
export const TIME_RANGE_OPTIONS: { label: string; days: number }[] = [
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "180d", days: 180 },
  { label: "360d", days: 360 },
];

export const DEFAULT_TIME_RANGE_DAYS = 90;
