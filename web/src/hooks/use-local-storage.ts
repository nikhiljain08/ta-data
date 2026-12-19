"use client";

import { useCallback, useEffect, useState } from "react";

// Persists a value to localStorage and keeps it in sync across components
// in the same tab via a custom event (the native `storage` event only fires
// in *other* tabs, not the one that made the change).
export function useLocalStorageState<T>(key: string, defaultValue: T) {
  const eventName = `local-storage:${key}`;
  const [value, setValue] = useState<T>(defaultValue);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // localStorage isn't available during SSR/static prerender, so the real
    // value can only be read after mount — this one-time hydration read is
    // the standard escape hatch for the set-state-in-effect rule.
    try {
      const raw = window.localStorage.getItem(key);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw !== null) setValue(JSON.parse(raw));
    } catch {
      // ignore malformed storage
    }
    setHydrated(true);

    const handler = (e: Event) => {
      const detail = (e as CustomEvent<T>).detail;
      setValue(detail);
    };
    window.addEventListener(eventName, handler);
    return () => window.removeEventListener(eventName, handler);
  }, [key, eventName]);

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (prev: T) => T)(prev) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(resolved));
          window.dispatchEvent(new CustomEvent(eventName, { detail: resolved }));
        } catch {
          // ignore quota/serialization errors
        }
        return resolved;
      });
    },
    [key, eventName]
  );

  return [value, update, hydrated] as const;
}
