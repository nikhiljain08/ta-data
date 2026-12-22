import { num, str, type AgentRow } from "./adapt";
import { compareDecimal, isZeroDecimal } from "@/lib/decimal";

export type PoStatus = "cancelled" | "optional" | "billed" | "part-billed" | "not-billed";

export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  cancelled: "Cancelled",
  optional: "Optional",
  billed: "Fully billed",
  "part-billed": "Part billed",
  "not-billed": "Not billed",
};

const dec = (v: unknown): string => (v === null || v === undefined || v === "" ? "0" : String(v));

export function poStatus(o: { cancelled: boolean; optional: boolean; billed: string; pending: string }): PoStatus {
  if (o.cancelled) return "cancelled";
  if (o.optional) return "optional";
  if (isZeroDecimal(o.billed)) return "not-billed";
  return compareDecimal(o.pending, "0") <= 0 ? "billed" : "part-billed";
}

export interface PoRow {
  id: number;
  company: string;
  currency: string;
  number: string;
  date: string;
  party: string;
  narration: string;
  dueDate: string;
  amount: string;
  /** Quantities add up across items that may use different units, so only the status is shown from them. */
  billed: string;
  pending: string;
  itemCount: number;
  cancelled: boolean;
  optional: boolean;
  status: PoStatus;
}

export function adaptPoRow(r: AgentRow): PoRow {
  const base = {
    id: num(r.id),
    company: str(r.company_name),
    currency: str(r.currency) || "INR",
    number: str(r.voucher_number),
    date: str(r.date),
    party: str(r.party_ledger),
    narration: str(r.narration),
    dueDate: str(r.order_due_date),
    amount: dec(r.amount),
    billed: dec(r.billed_qty),
    pending: dec(r.pending_qty),
    itemCount: num(r.item_count),
    cancelled: r.is_cancelled === true,
    optional: r.is_optional === true,
  };
  return { ...base, status: poStatus(base) };
}

export interface PoItem {
  id: number;
  item: string;
  quantity: string;
  billed: string;
  pending: string;
  rate: string;
  amount: string;
  godown: string;
}

export interface PoDetail {
  id: number;
  company: string;
  currency: string;
  number: string;
  date: string;
  party: string;
  narration: string;
  dueDate: string;
  amount: string;
  cancelled: boolean;
  optional: boolean;
  status: PoStatus;
  guid: string;
  alterId: number;
  syncedAt: string;
  items: PoItem[];
}

export function adaptPoDetail(d: { row: AgentRow; lists: Record<string, AgentRow[]> }): PoDetail {
  const r = d.row;
  const items = (d.lists.items ?? []).map((i) => ({
    id: num(i.id),
    item: str(i.stock_item_name),
    quantity: dec(i.quantity),
    billed: dec(i.billed_qty),
    pending: dec(i.pending_qty),
    rate: dec(i.rate),
    amount: dec(i.amount),
    godown: str(i.godown_name),
  }));
  const cancelled = r.is_cancelled === true;
  const optional = r.is_optional === true;
  // Judged per item, so an over-billed item cannot hide a pending one.
  const anyBilled = items.some((i) => !isZeroDecimal(i.billed));
  const anyPending = items.some((i) => compareDecimal(i.pending, "0") > 0);
  const status: PoStatus = cancelled ? "cancelled" : optional ? "optional" : !anyBilled ? "not-billed" : anyPending ? "part-billed" : "billed";
  return {
    id: num(r.id),
    company: str(r.company_name),
    currency: str(r.currency) || "INR",
    number: str(r.voucher_number),
    date: str(r.date),
    party: str(r.party_ledger),
    narration: str(r.narration),
    dueDate: str(r.order_due_date),
    amount: dec(r.amount),
    cancelled,
    optional,
    status,
    guid: str(r.guid),
    alterId: num(r.alter_id),
    syncedAt: str(r.synced_at),
    items,
  };
}
