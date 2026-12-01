import { api } from "./api";

export interface PreferenceItem {
  key: string;
  value: unknown;
}

/** Preferencias guardadas en el servidor para el usuario autenticado. */
export async function fetchPreferences(): Promise<Record<string, unknown>> {
  const { data } = await api.get("/preferences");
  const items = (data?.data ?? []) as PreferenceItem[];
  const map: Record<string, unknown> = {};
  for (const item of items) map[item.key] = item.value;
  return map;
}

/** Devuelve `null` si el usuario todavía no tiene esa preferencia guardada. */
export async function fetchPreference<T>(key: string): Promise<T | null> {
  try {
    const { data } = await api.get(`/preferences/${encodeURIComponent(key)}`);
    return ((data?.data?.value ?? null) as T | null);
  } catch (err) {
    if ((err as { response?: { status?: number } })?.response?.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function savePreference(key: string, value: unknown): Promise<void> {
  await api.put(`/preferences/${encodeURIComponent(key)}`, { value });
}

export async function deletePreference(key: string): Promise<void> {
  await api.delete(`/preferences/${encodeURIComponent(key)}`);
}
