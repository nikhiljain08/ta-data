import { failureText, skippedText } from "@/lib/agent-text";

export type AttentionItem = { id: string; level: "warn" | "danger"; text: string; href?: string };

type Input = {
  companies: { name: string; hasData: boolean; cashBank: string; lastSyncAt: string | null }[];
  health: { companies: { name: string; status: "ok" | "stale" | "failing" | "never"; lastError: { message: string } | null; skipped?: number }[] } | null;
  /** The sync state could not be read: say so, or silence would look like all is well. */
  healthFailed?: boolean;
};

const isOverdrawn = (v: string) => /^\s*-/.test(v) && /[1-9]/.test(v);

export function needsAttention({ companies, health, healthFailed = false }: Input): AttentionItem[] {
  const out: AttentionItem[] = [];
  if (healthFailed) out.push({ id: "health", level: "warn", text: "The sync state could not be read, so these figures may be old", href: "/sync" });
  for (const h of health?.companies ?? []) {
    if (h.status === "failing") out.push({ id: `fail-${h.name}`, level: "danger", text: `${h.name}: the last sync failed${h.lastError ? `. ${failureText(h.lastError.message).text}.` : ""}`, href: "/sync" });
    else if (h.status === "never") out.push({ id: `never-${h.name}`, level: "warn", text: `${h.name} has not synced yet`, href: "/sync" });
    else if (h.status === "stale") out.push({ id: `stale-${h.name}`, level: "warn", text: `${h.name}: data may be out of date`, href: "/sync" });
    if ((h.skipped ?? 0) > 0) out.push({ id: `skipped-${h.name}`, level: "warn", text: `${h.name}: ${skippedText(h.skipped ?? 0)}`, href: "/sync" });
  }
  for (const c of companies) {
    if (c.hasData && isOverdrawn(c.cashBank)) out.push({ id: `od-${c.name}`, level: "warn", text: `${c.name}: cash and bank is overdrawn`, href: "/ledgers?type=Assets" });
  }
  return out;
}
