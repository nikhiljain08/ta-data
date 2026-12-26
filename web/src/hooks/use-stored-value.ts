"use client";

import { useCallback, useSyncExternalStore } from "react";

type Where = "local" | "session";

const listeners = new Set<() => void>();
// A browser that blocks storage still gets the value for this visit.
const memory = new Map<string, string | null>();

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
};

const storage = (where: Where): Storage => (where === "local" ? window.localStorage : window.sessionStorage);

function read(where: Where, key: string): string | null {
  const k = `${where}:${key}`;
  if (memory.has(k)) return memory.get(k) ?? null;
  try {
    return storage(where).getItem(key);
  } catch {
    return null;
  }
}

/** A string in localStorage or sessionStorage. The server and the first client draw see null, so the page matches what the server sent. */
export function useStoredValue(where: Where, key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(subscribe, () => read(where, key), () => null);
  const set = useCallback((next: string | null) => {
    memory.set(`${where}:${key}`, next);
    try {
      if (next === null) storage(where).removeItem(key);
      else storage(where).setItem(key, next);
    } catch {
      // Blocked or full: the in-memory copy above still holds it.
    }
    listeners.forEach((l) => l());
  }, [where, key]);
  return [value, set];
}

const never = () => () => {};
/** False on the server and in the first client draw, true after. */
export function useIsClient(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
