import { notFound } from "next/navigation";
import { listPage } from "./paging";
import { formatInr, sumIfSameCurrency } from "./money";
import { isUuid } from "./routing";

export type ListParams = { page: number; q: string; sort: string | null; dir: "asc" | "desc" };

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// `page` in the URL is 1-based; everything inside the code is 0-based.
export function parseListParams(sp: SP, sortable: string[]): ListParams {
  const n = Number.parseInt(first(sp.page) ?? "1", 10);
  const page = Number.isFinite(n) && n > 0 ? Math.min(n, 100_000) - 1 : 0;
  const sort = first(sp.sort);
  return {
    page,
    q: (first(sp.q) ?? "").trim().slice(0, 100),
    sort: sort && sortable.includes(sort) ? sort : null,
    dir: first(sp.dir) === "desc" ? "desc" : "asc",
  };
}

export function listHref(base: string, p: ListParams): string {
  const qs = new URLSearchParams();
  if (p.page > 0) qs.set("page", String(p.page + 1));
  if (p.q) qs.set("q", p.q);
  if (p.sort) {
    qs.set("sort", p.sort);
    qs.set("dir", p.dir);
  }
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}

// These characters change the meaning of a PostgREST filter string or an ilike pattern.
export function cleanSearch(q: string): string {
  return q.replace(/[,()%_*\\]/g, "").trim().slice(0, 100);
}

type Chain = {
  eq(col: string, v: string): Chain;
  or(filter: string): Chain;
  order(col: string, o: { ascending: boolean }): Chain;
  limit(n: number): Chain;
  range(from: number, to: number): PromiseLike<{ data: unknown[] | null; count: number | null; error: { message: string } | null }>;
  maybeSingle(): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  then: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>["then"];
};
type Db = { from(table: string): unknown };
const table = (db: Db, t: string) =>
  db.from(t) as { select(cols: string, o?: { count: "exact" }): Chain };

export type ListSpec = {
  table: string;
  cols: string;
  orgId: string;
  companyId: string | "all";
  searchCols: string[];
  defaultSort: string;
  eq?: [string, string][];
};

// Server-side paging, search and sort. Never loads a whole table; RLS still applies on top of the org filter.
export async function loadList<T>(db: Db, spec: ListSpec, p: ListParams): Promise<{ rows: T[]; total: number }> {
  let q = table(db, spec.table).select(spec.cols, { count: "exact" }).eq("org_id", spec.orgId);
  if (spec.companyId !== "all") q = q.eq("company_id", spec.companyId);
  for (const [c, v] of spec.eq ?? []) q = q.eq(c, v);
  const term = cleanSearch(p.q);
  if (term) q = q.or(spec.searchCols.map((c) => `${c}.ilike.%${term}%`).join(","));
  q = q.order(p.sort ?? spec.defaultSort, { ascending: p.dir === "asc" }).order("id", { ascending: true });
  return listPage<T>(q, p.page);
}

export function orNotFound<T>(row: T | null | undefined): T {
  if (row === null || row === undefined) notFound();
  return row;
}

async function loadOne<T>(db: Db, t: string, cols: string, orgId: string, companyId: string | "all", id: string): Promise<T | null> {
  if (!isUuid(id)) return null;
  let q = table(db, t).select(cols).eq("org_id", orgId);
  if (companyId !== "all") q = q.eq("company_id", companyId);
  const { data, error } = await q.eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as T | null) ?? null;
}

async function loadMany<T>(db: Db, t: string, cols: string, orgId: string, col: string, id: string): Promise<T[]> {
  const { data, error } = await table(db, t).select(cols).eq("org_id", orgId).eq(col, id).order("id", { ascending: true }).limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export type LedgerEntry = { id: string; ledger_name: string; amount: number; is_deemed_positive: boolean };
export type InventoryEntry = { id: string; stock_item_name: string; quantity: number; rate: number; amount: number; godown_name: string };
export type GstRow = {
  id: string; hsn_code: string; gst_type: string; taxable_value: number;
  igst_amount: number; cgst_amount: number; sgst_amount: number;
};
export type VoucherRow = {
  id: string; company_id: string; guid: string; alter_id: number; synced_at: string;
  voucher_number: string; voucher_type: string; date: string; party_ledger: string; narration: string;
  is_invoice: boolean; is_cancelled: boolean; is_optional: boolean;
};

export async function loadVoucherDetail(db: Db, orgId: string, companyId: string | "all", id: string) {
  const voucher = await loadOne<VoucherRow>(db, "vouchers", "*", orgId, companyId, id);
  if (!voucher) return null;
  const [ledgerEntries, inventoryEntries, gst] = await Promise.all([
    loadMany<LedgerEntry>(db, "voucher_ledger_entries", "id, ledger_name, amount, is_deemed_positive", orgId, "voucher_id", id),
    loadMany<InventoryEntry>(db, "voucher_inventory_entries", "id, stock_item_name, quantity, rate, amount, godown_name", orgId, "voucher_id", id),
    loadMany<GstRow>(db, "gst_details", "id, hsn_code, gst_type, taxable_value, igst_amount, cgst_amount, sgst_amount", orgId, "voucher_id", id),
  ]);
  return { voucher, ledgerEntries, inventoryEntries, gst };
}

export const loadLedger = (db: Db, orgId: string, c: string | "all", id: string) => loadOne<Record<string, unknown>>(db, "ledgers", "*", orgId, c, id);
export const loadStockItem = (db: Db, orgId: string, c: string | "all", id: string) => loadOne<Record<string, unknown>>(db, "stock_items", "*", orgId, c, id);

// Debit and credit are compared by absolute amount: Tally signs amounts by deemed-positive, v1 did the same.
export function voucherTotals(entries: { amount: number; is_deemed_positive: boolean }[]) {
  let debit = 0;
  let credit = 0;
  for (const e of entries) {
    if (e.is_deemed_positive) debit += Math.abs(Number(e.amount));
    else credit += Math.abs(Number(e.amount));
  }
  return { debit, credit, balanced: Math.abs(debit - credit) < 0.005 };
}

// Rows from several companies are added up only when they share one currency.
export function totalsNote(label: string, rows: { currency: string; amount: number }[]): string | null {
  if (rows.length === 0) return null;
  const { total, currencies } = sumIfSameCurrency(rows);
  if (total === null) return `Not totalled: companies use more than one currency (${currencies.join(", ")}).`;
  return `${label} on this page: ${currencies[0] === "INR" ? formatInr(total) : `${currencies[0]} ${Math.round(total).toLocaleString("en-US")}`}`;
}
