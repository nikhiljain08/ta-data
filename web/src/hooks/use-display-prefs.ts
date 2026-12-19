"use client";

import { useLocalStorageState } from "./use-local-storage";

// Real, persisted display preferences. Only "monospaceNumbers" currently
// drives an actual visual effect (toggles the .numerals-proportional class
// in globals.css) — see <NumeralsClassSync /> in providers.tsx.
export function useMonospaceNumbers() {
  const [enabled, setEnabled, hydrated] = useLocalStorageState<boolean>(
    "tally:monospace-numbers",
    true
  );
  return { enabled, setEnabled, hydrated };
}
