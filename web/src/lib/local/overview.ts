import { formatInr, sumIfSameCurrency } from "./money";
import type { KpiRow } from "./queries";

export type OverviewRow = KpiRow & { name: string };

export type KpiKey = "sales" | "purchases" | "receivable" | "payable";

// Mirrors org_kpis: the financial year starts on 1 April.
export function fyStartYear(now: Date): number {
  return now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
}

export function fyLabel(now: Date): string {
  const y = fyStartYear(now);
  return `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

export function formatAmount(n: number, currency: string): string {
  if (currency === "INR") return formatInr(n, true);
  return `${currency} ${Math.round(n).toLocaleString("en-US")}`;
}

// A company that never finished a sync has no numbers, only SQL zeros. Those must not read as 0.
export function hasData(r: { last_sync_at: string | null }): boolean {
  return r.last_sync_at !== null;
}

export type Summed =
  | { kind: "sum"; currency: string; totals: Record<KpiKey, number> }
  | { kind: "none" }
  | { kind: "mixed"; currencies: string[] };

const KEYS: KpiKey[] = ["sales", "purchases", "receivable", "payable"];

export function summarise(rows: OverviewRow[]): Summed {
  if (rows.length === 0) return { kind: "none" };
  // The currency check covers every company, synced or not, so one USD company is never hidden.
  const { currencies } = sumIfSameCurrency(rows.map((r) => ({ currency: r.currency, amount: 0 })));
  if (currencies.length > 1) return { kind: "mixed", currencies };
  const synced = rows.filter(hasData);
  if (synced.length === 0) return { kind: "none" };
  const totals = {} as Record<KpiKey, number>;
  for (const k of KEYS) {
    totals[k] = sumIfSameCurrency(synced.map((r) => ({ currency: r.currency, amount: r[k] }))).total ?? 0;
  }
  return { kind: "sum", currency: currencies[0], totals };
}

export function relativeFrom(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}
