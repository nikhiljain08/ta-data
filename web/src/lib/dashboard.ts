import { formatCompact } from "@/lib/format/money";
import { formatAgo, freshnessLevel } from "@/lib/format/date";
import type { KpiValues } from "@/lib/kpi-types";
import type { AnalyticsMonth } from "@/lib/reports/types";

export type Measure = "sales" | "purchases" | "margin";
export const MEASURES = [{ key: "sales", label: "Sales" }, { key: "purchases", label: "Purchases" }, { key: "margin", label: "Margin" }] as const;

const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthName = (m: string) => NAMES[Number(m.slice(4)) - 1] ?? m;
export const monthLabel = (m: string) => `${monthName(m)} ${m.slice(0, 4)}`;
/** The same month of the year before: 202609 gives 202509. */
export const yearBefore = (m: string) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;

/** Both financial years in one line, oldest first. */
export const trendMonths = (previous: AnalyticsMonth[], current: AnalyticsMonth[]) => [...previous, ...current].sort((a, b) => a.month.localeCompare(b.month));

/** One value out of another as "72.5"; null when that says nothing. */
export function share(part: string, whole: string): string | null {
  const p = Number(part);
  const w = Number(whole);
  return Number.isFinite(p) && w > 0 ? ((p / w) * 100).toFixed(1) : null;
}

/** Change against the year before, in percent; null when there was nothing to compare with. */
export function change(now: string, before: string | undefined): number | null {
  const b = Number(before);
  return before === undefined || !(b > 0) ? null : ((Number(now) - b) / b) * 100;
}

export interface BooksCheck { id: string; label: string; ok: boolean; detail: string; href: string }

/** What a careful owner would look at before trusting the figures. A fact not read yet is left out, never guessed. */
export function booksChecks(i: { lastSyncAt: string | null | undefined; failing: boolean | undefined; pinSet: boolean | null | undefined; totals: KpiValues; currency: string; stockSynced: boolean; now?: Date }): BooksCheck[] {
  const out: BooksCheck[] = [];
  if (i.lastSyncAt !== undefined) out.push({ id: "sync", label: "Synced lately", ok: freshnessLevel(i.lastSyncAt, i.now) === "fresh", detail: formatAgo(i.lastSyncAt, i.now), href: "/sync" });
  if (i.failing !== undefined) out.push({ id: "failed", label: "No failed sync", ok: !i.failing, detail: i.failing ? "Look" : "All good", href: "/sync" });
  const overdrawn = /^\s*-/.test(i.totals.cashBank) && /[1-9]/.test(i.totals.cashBank);
  out.push({ id: "cash", label: "Cash not overdrawn", ok: !overdrawn, detail: formatCompact(i.totals.cashBank, i.currency), href: "/ledgers?type=Assets" });
  out.push({ id: "stock", label: "Stock value read", ok: i.stockSynced, detail: i.stockSynced ? "Read" : "Not yet", href: "/stock" });
  if (typeof i.pinSet === "boolean") out.push({ id: "pin", label: "Sign-in PIN set", ok: i.pinSet, detail: i.pinSet ? "Set" : "Set it", href: "/settings" });
  return out;
}
