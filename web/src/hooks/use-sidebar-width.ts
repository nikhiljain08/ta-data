"use client";

import { useLocalStorageState } from "./use-local-storage";

export const SIDEBAR_MIN_WIDTH = 52;
export const SIDEBAR_MAX_WIDTH = 280;
export const SIDEBAR_DEFAULT_WIDTH = 220;
export const SIDEBAR_COLLAPSED_WIDTH = 52;

// Shared, persisted sidebar width so it survives reloads and so Settings'
// "Sidebar labels" toggle can drive the same state the resize handle does.
export function useSidebarWidth() {
  const [width, setWidth, hydrated] = useLocalStorageState<number>(
    "tally:sidebar-width",
    SIDEBAR_DEFAULT_WIDTH
  );
  const collapsed = width <= SIDEBAR_COLLAPSED_WIDTH + 10;

  const setCollapsed = (next: boolean) => {
    setWidth(next ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_DEFAULT_WIDTH);
  };

  return { width, setWidth, collapsed, setCollapsed, hydrated };
}
