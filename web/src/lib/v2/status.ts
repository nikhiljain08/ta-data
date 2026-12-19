export type Role = "owner" | "accountant" | "member";

export type ClientStatus =
  | "not_paired"
  | "waiting_first_sync"
  | "failing"
  | "stale"
  | "offline"
  | "ok";

export type Tone = "ok" | "warn" | "bad" | "info";

const LABELS: Record<ClientStatus, { text: string; tone: Tone }> = {
  not_paired: { text: "Not paired", tone: "info" },
  waiting_first_sync: { text: "Waiting for first sync", tone: "info" },
  failing: { text: "Sync failing", tone: "bad" },
  stale: { text: "Stale", tone: "warn" },
  offline: { text: "Offline", tone: "warn" },
  ok: { text: "Up to date", tone: "ok" },
};

export function statusLabel(s: ClientStatus): { text: string; tone: Tone } {
  return LABELS[s];
}

// The UI hides buttons with these; RLS and the SQL functions are the real check.
export function canManageComputers(role: Role): boolean {
  return role === "owner" || role === "accountant";
}

export function canInvite(role: Role): boolean {
  return role === "owner";
}
