import type { AgentSnapshot } from "@/components/agent-panel";

/** The agent's state as a dot and a few words. */
export function agentBadge(s: AgentSnapshot | undefined): { dot: string; text: string } {
  const amber = "bg-[var(--amber)]";
  if (!s) return { dot: "bg-muted-foreground", text: "Checking agent" };
  if (s.state === "tally-not-found") return { dot: amber, text: "Setup: connect Tally" };
  if (s.state === "choose-companies") return { dot: amber, text: "Setup: choose companies" };
  if (s.pinSet === false) return { dot: amber, text: "Set a sign-in PIN" };
  if (s.state === "paused") return { dot: "bg-muted-foreground", text: "Paused" };
  if (s.state === "tally-busy") return { dot: amber, text: "Tally busy" };
  return { dot: "bg-[var(--chart-2)]", text: s.state === "syncing" ? "Syncing" : "Ready" };
}
