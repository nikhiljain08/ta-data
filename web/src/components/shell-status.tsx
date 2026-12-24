"use client";

import Link from "next/link";
import { useAgentState } from "@/components/agent-panel";
import { useSyncHealth } from "@/hooks/use-tally-data";
import { deriveShellState, type ShellState } from "@/lib/shell-state";

export function useShellState(): { state: ShellState | null; lastSyncAt: string | null | undefined } {
  const { data: agent } = useAgentState();
  const { data: health } = useSyncHealth();
  // undefined = not read yet; null = read, and nothing has ever synced.
  const lastSyncAt = health?.lastSyncAt;
  return { state: deriveShellState({ agentState: agent?.state, lastSyncAt }), lastSyncAt };
}

const TEXT: Record<Exclude<ShellState, "ok">, string> = {
  syncing: "Syncing now. Numbers may be partial.",
  stale: "Data may be out of date.",
  "tally-off": "Tally is not open. Showing data from the last sync.",
  "never-synced": "Nothing synced yet. Start in Sync Center.",
};

export function BannerView({ state }: { state: ShellState }) {
  if (state === "ok") return null;
  return (
    <Link
      href="/sync"
      className="mx-4 mb-2 block rounded-2xl bg-warning px-4 py-2.5 text-center text-sm font-semibold text-warning hover:underline md:ml-3 md:mr-7 print:hidden"
    >
      {TEXT[state]}
    </Link>
  );
}

export function ShellBanner() {
  const { state } = useShellState();
  // The live region stays mounted, so a screen reader hears each change.
  return <div aria-live="polite">{state && <BannerView state={state} />}</div>;
}
