import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "./auth.store";
import { fetchPreference, savePreference } from "./preferences";

export type LayoutSize = "full" | "half";

export interface LayoutWidget {
  id: string;
  size: LayoutSize;
}

export interface LayoutConfig {
  widgets: LayoutWidget[];
}

interface Options {
  /** Prefijo de la clave en localStorage (p. ej. "dashboard-config-v1"). */
  storagePrefix: string;
  /** Clave en el backend (p. ej. "dashboard-config"). */
  preferenceKey: string;
  /** Clave global antigua que solo se usa para migrar una vez. */
  legacyGlobalKey?: string;
  defaultConfig: LayoutConfig;
  isValidId: (id: string) => boolean;
  /** Ajustes adicionales tras validar (deduplicar, quitar widgets obsoletos...). */
  normalize?: (widgets: LayoutWidget[]) => LayoutWidget[];
}

const SAVE_DEBOUNCE_MS = 350;

function cloneConfig(config: LayoutConfig): LayoutConfig {
  return { widgets: config.widgets.map((widget) => ({ ...widget })) };
}

/**
 * Persiste el layout de widgets **por usuario**:
 *  1. localStorage con clave por usuario (respuesta instantánea y modo offline).
 *  2. Backend (`user_preferences`), de modo que el diseño sobrevive a recargas,
 *     cambios de navegador, borrado de caché y se sincroniza entre dispositivos.
 *
 * Nunca se escribe en una clave global compartida entre usuarios.
 */
export function useUserLayoutConfig(userIdProp: number, options: Options) {
  const {
    storagePrefix,
    preferenceKey,
    legacyGlobalKey,
    defaultConfig,
    isValidId,
    normalize,
  } = options;

  const authId = useAuthStore((state) => state.user?.id ?? 0);
  const userId = userIdProp || authId;

  const localKey = useCallback(
    (id: number) => `${storagePrefix}-${id}`,
    [storagePrefix],
  );

  const sanitize = useCallback(
    (input: unknown): LayoutConfig | null => {
      if (!input || typeof input !== "object") return null;
      const rawWidgets = (input as { widgets?: unknown }).widgets;
      if (!Array.isArray(rawWidgets)) return null;

      const seen = new Set<string>();
      const widgets: LayoutWidget[] = [];
      for (const raw of rawWidgets) {
        if (!raw || typeof raw !== "object") continue;
        const id = (raw as { id?: unknown }).id;
        const size = (raw as { size?: unknown }).size;
        if (typeof id !== "string") continue;
        if (size !== "full" && size !== "half") continue;
        if (seen.has(id) || !isValidId(id)) continue;
        seen.add(id);
        widgets.push({ id, size });
      }

      const normalized = normalize ? normalize(widgets) : widgets;
      return { widgets: normalized };
    },
    [isValidId, normalize],
  );

  const readLocal = useCallback(
    (id: number): LayoutConfig => {
      if (!id) return cloneConfig(defaultConfig);
      try {
        const raw = localStorage.getItem(localKey(id));
        if (raw) {
          const parsed = sanitize(JSON.parse(raw));
          if (parsed) return parsed;
        }
        // Migración desde versiones antiguas que guardaban una copia global.
        if (legacyGlobalKey) {
          const legacy = localStorage.getItem(legacyGlobalKey);
          if (legacy) {
            const parsed = sanitize(JSON.parse(legacy));
            if (parsed) return parsed;
          }
        }
      } catch {
        /* almacenamiento bloqueado o JSON corrupto */
      }
      return cloneConfig(defaultConfig);
    },
    [defaultConfig, legacyGlobalKey, localKey, sanitize],
  );

  const writeLocal = useCallback(
    (id: number, config: LayoutConfig) => {
      if (!id) return;
      try {
        localStorage.setItem(localKey(id), JSON.stringify(config));
      } catch {
        /* almacenamiento lleno o bloqueado: no rompemos la UI */
      }
    },
    [localKey],
  );

  const [config, setConfig] = useState<LayoutConfig>(() => readLocal(userId));
  const [hydrated, setHydrated] = useState(false);

  const loadedForUserRef = useRef(userId);
  const dirtyRef = useRef(false);
  const latestRef = useRef(config);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveUserIdRef = useRef(userId);

  useEffect(() => {
    latestRef.current = config;
  }, [config]);

  // Cambio de usuario: recarga su copia local. Si el usuario ya había hecho
  // cambios antes de que el login terminara de hidratarse (userId pasó de 0 a
  // su id real), conservamos esos cambios en lugar de descartarlos.
  useEffect(() => {
    if (!userId) return;
    if (userId === loadedForUserRef.current) return;
    loadedForUserRef.current = userId;
    saveUserIdRef.current = userId;
    if (dirtyRef.current) {
      writeLocal(userId, latestRef.current);
      void savePreference(preferenceKey, latestRef.current).catch(() => undefined);
    } else {
      setConfig(readLocal(userId));
    }
  }, [preferenceKey, readLocal, userId, writeLocal]);

  // Hidratación desde el servidor (una vez por usuario).
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    (async () => {
      try {
        const remote = await fetchPreference<unknown>(preferenceKey);
        if (cancelled || dirtyRef.current) return;
        const parsed = sanitize(remote);
        if (parsed) {
          setConfig(parsed);
          writeLocal(userId, parsed);
        } else {
          // Primera vez en el servidor: subimos el layout local (migración).
          const local = readLocal(userId);
          await savePreference(preferenceKey, local).catch(() => undefined);
        }
        // La copia global antigua (compartida entre usuarios) ya no se usa:
        // se elimina para que no vuelva a colarse en otro usuario.
        if (legacyGlobalKey) {
          try {
            localStorage.removeItem(legacyGlobalKey);
          } catch {
            /* almacenamiento bloqueado */
          }
        }
      } catch {
        /* sin conexión: seguimos con la copia local */
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [legacyGlobalKey, preferenceKey, readLocal, sanitize, userId, writeLocal]);

  // Vaciar el guardado pendiente al desmontar (cambio de página, logout...).
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        if (dirtyRef.current && saveUserIdRef.current) {
          void savePreference(preferenceKey, latestRef.current).catch(() => undefined);
        }
      }
    };
  }, [preferenceKey]);

  const update = useCallback(
    (next: LayoutConfig) => {
      dirtyRef.current = true;
      latestRef.current = next;
      setConfig(next);
      writeLocal(userId, next);

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        if (!userId) return;
        void savePreference(preferenceKey, next).catch(() => undefined);
      }, SAVE_DEBOUNCE_MS);
    },
    [preferenceKey, userId, writeLocal],
  );

  const addWidget = useCallback(
    (id: string, size: LayoutSize = "half") => {
      if (config.widgets.some((widget) => widget.id === id)) return;
      update({ widgets: [...config.widgets, { id, size }] });
    },
    [config.widgets, update],
  );

  const removeWidget = useCallback(
    (id: string) => {
      update({ widgets: config.widgets.filter((widget) => widget.id !== id) });
    },
    [config.widgets, update],
  );

  const toggleSize = useCallback(
    (id: string) => {
      update({
        widgets: config.widgets.map((widget) =>
          widget.id === id
            ? { ...widget, size: widget.size === "full" ? "half" : "full" }
            : widget,
        ),
      });
    },
    [config.widgets, update],
  );

  const moveWidget = useCallback(
    (id: string, direction: "up" | "down") => {
      const index = config.widgets.findIndex((widget) => widget.id === id);
      if (index < 0) return;
      const next = [...config.widgets];
      if (direction === "up" && index > 0) {
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
      } else if (direction === "down" && index < next.length - 1) {
        [next[index], next[index + 1]] = [next[index + 1], next[index]];
      } else {
        return;
      }
      update({ widgets: next });
    },
    [config.widgets, update],
  );

  const resetConfig = useCallback(() => {
    update(cloneConfig(defaultConfig));
  }, [defaultConfig, update]);

  return {
    config,
    hydrated,
    update,
    addWidget,
    removeWidget,
    toggleSize,
    moveWidget,
    resetConfig,
  };
}
