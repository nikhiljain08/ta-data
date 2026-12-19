import { statusLabel, type ClientStatus, type Tone } from "./status";

export type StatusCounts = Record<ClientStatus, number>;

// Worst first. The Clients page lists in this order.
export const ATTENTION_ORDER: ClientStatus[] = [
  "failing",
  "stale",
  "offline",
  "waiting_first_sync",
  "not_paired",
  "ok",
];

export const PAGE_SIZE = 50;

export function totalClients(c: StatusCounts): number {
  return ATTENTION_ORDER.reduce((n, s) => n + c[s], 0);
}

export function summaryLine(c: StatusCounts): string {
  const total = totalClients(c);
  const parts = [`${total} ${total === 1 ? "client" : "clients"}.`];
  const attention = c.failing + c.stale + c.offline;
  if (attention > 0) parts.push(`${attention} need${attention === 1 ? "s" : ""} attention.`);
  if (c.not_paired > 0) parts.push(`${c.not_paired} waiting for a computer.`);
  return parts.join(" ");
}

// The sort is by status rank, which PostgREST cannot express, so the page is cut from the
// per-status counts: each segment is one ordered, ranged query on a single status.
export function planPage(
  c: StatusCounts,
  page: number,
  size = PAGE_SIZE
): { status: ClientStatus; from: number; to: number }[] {
  const start = page * size;
  const end = start + size; // exclusive
  const out: { status: ClientStatus; from: number; to: number }[] = [];
  let offset = 0;
  for (const status of ATTENTION_ORDER) {
    const n = c[status];
    const lo = Math.max(start, offset);
    const hi = Math.min(end, offset + n);
    if (hi > lo) out.push({ status, from: lo - offset, to: hi - offset - 1 });
    offset += n;
  }
  return out;
}

const DAY = 86_400_000;

export function clientChip(
  row: { status: ClientStatus; last_sync_at: string | null },
  now: Date
): { text: string; tone: Tone } {
  const base = statusLabel(row.status);
  if (row.status === "stale" && row.last_sync_at) {
    const days = Math.max(1, Math.floor((now.getTime() - Date.parse(row.last_sync_at)) / DAY));
    return { text: `Stale ${days} ${days === 1 ? "day" : "days"}`, tone: base.tone };
  }
  return base;
}

export function computerLabel(r: { agents_total: number; agents_online: number }): string {
  if (r.agents_total === 0) return "None";
  if (r.agents_online === r.agents_total) return "Online";
  if (r.agents_online === 0) return "Offline";
  return `${r.agents_online} of ${r.agents_total} online`;
}

export function lastSyncLabel(iso: string | null, now: Date): string {
  if (!iso) return "Never";
  const ms = now.getTime() - Date.parse(iso);
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

// Same 15 minute rule as the SQL view.
export function isOnline(lastSeen: string | null, now: Date): boolean {
  return lastSeen !== null && now.getTime() - Date.parse(lastSeen) < 15 * 60_000;
}
