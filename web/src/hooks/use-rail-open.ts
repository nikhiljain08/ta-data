"use client";

import { useLocalStorageState } from "./use-local-storage";

/** Whether the menu shows names next to the icons. Icons alone is the default. */
export function useRailOpen() {
  const [open, setOpen] = useLocalStorageState<boolean>("tally:rail-open", false);
  return { open, setOpen };
}
