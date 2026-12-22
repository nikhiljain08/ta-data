import { num, str, type AgentRow } from "./adapt";
import { compareDecimal, isZeroDecimal, unsigned } from "@/lib/decimal";

export interface StockRow {
  id: number;
  company: string;
  currency: string;
  name: string;
  group: string;
  category: string;
  unit: string;
  hsn: string;
  /** Closing quantity, decimal text. */
  balance: string;
  rate: string;
  value: string;
  /** The agent has read Tally's Stock Summary for this item's company, so an all-zero item really has no stock. */
  synced: boolean;
}

const dec = (v: unknown): string => (v === null || v === undefined || v === "" ? "0" : String(v));

export function adaptStockRow(r: AgentRow): StockRow {
  return {
    id: num(r.id),
    company: str(r.company_name),
    currency: str(r.currency) || "INR",
    name: str(r.name),
    group: str(r.parent),
    category: str(r.category),
    unit: str(r.base_units),
    hsn: str(r.hsn_code),
    balance: dec(r.closing_balance),
    rate: dec(r.closing_rate),
    value: dec(r.closing_value),
    synced: r.stock_synced === true,
  };
}

/** D64: Tally cannot be asked for stock balances yet, so an all-zero item means "not filled", not "none in stock". */
export function stockHasData(r: { balance: string; rate: string; value: string }): boolean {
  return !(isZeroDecimal(r.balance) && isZeroDecimal(r.rate) && isZeroDecimal(r.value));
}

export type StockCellState = "values" | "nil" | "na";

/** An all-zero item is a real "Nil" only after the Stock Summary was read; before that it is "not filled yet" (D64). */
export function stockCellState(r: { balance: string; rate: string; value: string }, synced: boolean): StockCellState {
  if (stockHasData(r)) return "values";
  return synced ? "nil" : "na";
}

export function filterStock(rows: StockRow[], q: string): StockRow[] {
  const s = q.trim().toLowerCase();
  if (!s) return rows;
  return rows.filter((r) => [r.name, r.group, r.category, r.hsn].some((f) => f.toLowerCase().includes(s)));
}

export type StockSort = "name" | "group" | "value" | "balance";
export const STOCK_SORTS: readonly StockSort[] = ["name", "group", "value", "balance"];

export function sortStock(rows: StockRow[], sort: StockSort): StockRow[] {
  const out = [...rows];
  const byName = (a: StockRow, b: StockRow) => a.name.localeCompare(b.name);
  const bigFirst = (key: "value" | "balance") => (a: StockRow, b: StockRow) => {
    const da = stockHasData(a);
    const db = stockHasData(b);
    if (da !== db) return da ? -1 : 1;
    return compareDecimal(b[key], a[key]) || byName(a, b);
  };
  if (sort === "value") out.sort(bigFirst("value"));
  else if (sort === "balance") out.sort(bigFirst("balance"));
  else if (sort === "group") out.sort((a, b) => a.group.localeCompare(b.group) || byName(a, b));
  else out.sort(byName);
  return out;
}

export interface StockMovement {
  id: number;
  number: string;
  type: string;
  date: string;
  party: string;
  /** Unsigned; direction says which way it moved. */
  quantity: string;
  rate: string;
  amount: string;
  godown: string;
  direction: "in" | "out";
  cancelled: boolean;
  optional: boolean;
}

export interface StockDetail {
  id: number;
  company: string;
  currency: string;
  name: string;
  group: string;
  category: string;
  unit: string;
  hsn: string;
  gstApplicable: string;
  gstSupply: string;
  description: string;
  openingBalance: string;
  openingRate: string;
  openingValue: string;
  closingBalance: string;
  closingRate: string;
  closingValue: string;
  hasData: boolean;
  voucherCount: number;
  guid: string;
  alterId: number;
  syncedAt: string;
  recent: StockMovement[];
}

export function adaptStockDetail(d: { row: AgentRow; lists: Record<string, AgentRow[]>; voucherCount?: number }): StockDetail {
  const r = d.row;
  const closing = { balance: dec(r.closing_balance), rate: dec(r.closing_rate), value: dec(r.closing_value) };
  const opening = { balance: dec(r.opening_balance), rate: dec(r.opening_rate), value: dec(r.opening_value) };
  return {
    id: num(r.id),
    company: str(r.company_name),
    currency: str(r.currency) || "INR",
    name: str(r.name),
    group: str(r.parent),
    category: str(r.category),
    unit: str(r.base_units),
    hsn: str(r.hsn_code),
    gstApplicable: str(r.gst_applicable),
    gstSupply: str(r.gst_type_of_supply),
    description: str(r.description),
    openingBalance: opening.balance,
    openingRate: opening.rate,
    openingValue: opening.value,
    closingBalance: closing.balance,
    closingRate: closing.rate,
    closingValue: closing.value,
    hasData: stockHasData(closing) || stockHasData(opening) || r.stock_synced === true,
    voucherCount: d.voucherCount ?? 0,
    guid: str(r.guid),
    alterId: num(r.alter_id),
    syncedAt: str(r.synced_at),
    recent: (d.lists.recentVouchers ?? []).map((v) => ({
      id: num(v.id),
      number: str(v.voucher_number),
      type: str(v.voucher_type),
      date: str(v.date),
      party: str(v.party_ledger),
      quantity: unsigned(str(v.quantity)),
      rate: str(v.rate),
      amount: unsigned(str(v.amount)),
      godown: str(v.godown_name),
      direction: v.is_deemed_positive === true ? ("in" as const) : ("out" as const),
      cancelled: v.is_cancelled === true,
      optional: v.is_optional === true,
    })),
  };
}
