import type { AgentState } from "@/components/agent-panel";
import { freshnessLevel } from "@/lib/format/date";

export type ShellState = "ok" | "never-synced" | "syncing" | "stale" | "tally-off";

export function deriveShellState(input: {
  agentState: AgentState | undefined;
  lastSyncAt: string | null | undefined;
  now?: Date;
}): ShellState | null {
  const { agentState, lastSyncAt, now } = input;
  if (!agentState) return null;
  if (agentState === "syncing") return "syncing";
  if (agentState === "choose-companies") return "never-synced";
  // Not read yet: saying "nothing synced" here would flash a false alarm on every page load.
  if (lastSyncAt === undefined) return null;
  const level = freshnessLevel(lastSyncAt, now);
  if (level === "never") return "never-synced";
  if (agentState === "tally-not-found") return "tally-off";
  return level === "stale" ? "stale" : "ok";
}
