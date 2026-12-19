import { vi } from "vitest";
import type { QueryReply } from "../src/main/agent-api";
import type { CompanyInfo, CompanyKpis, Detail, DetailRequest, KpiResult, KpiValues, ListKind, ListRequest, ListResult, Row, Scope, SyncHealth } from "../src/main/query/types";
import type { QueryBridge } from "../src/renderer/dashboard/bridge";

export const NOW = new Date("2026-12-19T10:00:00Z");
export const ok = <T>(data: T): QueryReply<T> => ({ ok: true, data });

export const COMPANIES: CompanyInfo[] = [
  { id: 1, guid: "g1", name: "Acme Ltd", currency: "INR", booksFrom: "20240401", lastSyncAt: "2026-12-19T09:58:00Z", hasData: true },
  { id: 2, guid: "g2", name: "Beta Traders", currency: "INR", booksFrom: "20240401", lastSyncAt: "2026-12-19T09:57:00Z", hasData: true },
  { id: 3, guid: "g3", name: "Gamma Inc", currency: "USD", booksFrom: "20240401", lastSyncAt: "2026-12-19T09:50:00Z", hasData: true },
  { id: 4, guid: "g4", name: "Delta New", currency: "INR", booksFrom: "20240401", lastSyncAt: null, hasData: false },
];

const kv = (sales: string, purchases: string, margin: string, receivable: string, payable: string, cashBank: string, stockValue: string): KpiValues => ({ sales, purchases, margin, receivable, payable, cashBank, stockValue });
const ACME = kv("1400.00", "400.00", "1000.00", "1500.50", "700.25", "4800.00", "1334.5678");
const BETA = kv("250000.00", "100000.00", "150000.00", "0.00", "0.00", "0.00", "0.00");
const GAMMA = kv("2500000.00", "1000000.00", "1500000.00", "10.00", "5.00", "1.00", "0.00");
const ZERO = kv("0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00");
const ck = (c: CompanyInfo, v: KpiValues): CompanyKpis => ({ ...v, companyId: c.id, name: c.name, currency: c.currency, hasData: c.hasData, lastSyncAt: c.lastSyncAt });

export const KPI_ALL: KpiResult = {
  fy: { label: "FY 2026-27", start: "20260401", end: "20261219" },
  companies: [ck(COMPANIES[0]!, ACME), ck(COMPANIES[1]!, BETA), ck(COMPANIES[2]!, GAMMA), ck(COMPANIES[3]!, ZERO)],
  groups: [
    { currency: "INR", companyIds: [1, 2, 4], syncedCompanyIds: [1, 2], totals: kv("251400.00", "100400.00", "151000.00", "1500.50", "700.25", "4800.00", "1334.5678") },
    { currency: "USD", companyIds: [3], syncedCompanyIds: [3], totals: GAMMA },
  ],
};

export function kpisFor(scope: Scope): KpiResult {
  if (scope === "all") return KPI_ALL;
  const c = KPI_ALL.companies.find((x) => x.companyId === scope);
  if (c === undefined) return { fy: KPI_ALL.fy, companies: [], groups: [] };
  const synced = c.hasData;
  return { fy: KPI_ALL.fy, companies: [c], groups: [{ currency: c.currency, companyIds: [c.companyId], syncedCompanyIds: synced ? [c.companyId] : [], totals: synced ? c : null }] };
}

export const HEALTH: SyncHealth = {
  checkedAt: "2026-12-19T10:00:00Z",
  staleAfterMs: 900_000,
  status: "ok",
  companies: [
    {
      companyId: 1, name: "Acme Ltd", status: "ok", lastSyncAt: "2026-12-19T09:58:00Z", lastError: null,
      entities: [
        { entity: "ledgers", lastAlterId: 120, checkpointAt: "2026-12-19T09:58:00Z", lastRunAt: "2026-12-19T09:58:00Z", lastRunStatus: "ok", lastRunRecords: 11, lastError: null },
        { entity: "vouchers", lastAlterId: 340, checkpointAt: "2026-12-19T09:58:00Z", lastRunAt: "2026-12-19T09:58:00Z", lastRunStatus: "ok", lastRunRecords: 5, lastError: null },
      ],
      counts: { ledgers: 11, vouchers: 5, stock_items: 2 },
    },
    { companyId: 4, name: "Delta New", status: "never", lastSyncAt: null, lastError: null, entities: [], counts: {} },
  ],
  recentErrors: [],
};

export const voucherRow = (id: number, no: string, o: Row = {}): Row => ({
  id, company_id: 1, company_name: "Acme Ltd", currency: "INR", voucher_number: no, voucher_type: "Sales", date: "20260510", party_ledger: "Cust A",
  narration: `narr ${no}`, amount: "1180.00", is_invoice: true, is_cancelled: false, is_optional: false, ...o,
});

export function listResult(kind: ListKind, rows: Row[], o: Partial<ListResult> = {}): ListResult {
  const sortable: Record<ListKind, string[]> = {
    ledgers: ["name", "parent", "balance"],
    vouchers: ["date", "voucher_number", "voucher_type", "party_ledger", "amount"],
    "stock-items": ["name", "closing_balance", "closing_value"],
    "purchase-orders": ["date", "voucher_number", "party_ledger", "amount", "pending_qty"],
  };
  return { kind, rows, total: rows.length, page: 0, pageSize: 50, totals: kind === "ledgers" ? [] : [{ currency: "INR", amount: "2360.00" }], sortable: sortable[kind], ...o };
}

export const LISTS: Record<ListKind, Row[]> = {
  ledgers: [
    { id: 1, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Cust A", parent: "Sundry Debtors", opening_balance: "900.00", closing_balance: "1000.50", balance: "1000.50", gstin: "27AAAAA0000A1Z5", pan: null, state: "Maharashtra", mobile: null, email: null },
    { id: 2, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Supp A", parent: "Sundry Creditors", opening_balance: "0.00", closing_balance: "-700.00", balance: "-300.00", gstin: null, pan: null, state: null, mobile: null, email: null },
  ],
  vouchers: [voucherRow(10, "S-1"), voucherRow(11, "S-2", { party_ledger: "Cust B", amount: "590.00", date: "20260620" }), voucherRow(12, "S-3", { is_cancelled: true })],
  "stock-items": [
    { id: 1, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Widget", parent: "Hardware", category: null, base_units: "Nos", hsn_code: "8471", closing_balance: "50.00", closing_rate: "24.6914", closing_value: "1234.5678" },
  ],
  "purchase-orders": [
    { id: 7, company_id: 1, company_name: "Acme Ltd", currency: "INR", voucher_number: "PO-1", date: "20260701", party_ledger: "Supp A", narration: "", order_due_date: "20260801", amount: "5000.00", ordered_qty: "10.00", billed_qty: "4.00", pending_qty: "6.00", item_count: 1, is_cancelled: false, is_optional: false },
  ],
};

export const DETAILS: Record<string, Detail> = {
  voucher: {
    kind: "voucher",
    row: voucherRow(10, "S-1", { guid: "v-1", alter_id: 3, synced_at: "2026-12-19T09:58:00Z" }),
    lists: {
      ledgerEntries: [
        { id: 1, ledger_name: "Cust A", is_deemed_positive: true, amount: "-1180.00" },
        { id: 2, ledger_name: "Sales Local", is_deemed_positive: false, amount: "1000.00" },
        { id: 3, ledger_name: "Output GST", is_deemed_positive: false, amount: "180.00" },
      ],
      inventoryEntries: [{ id: 1, stock_item_name: "Widget", is_deemed_positive: false, quantity: "10.00", rate: "100.00", amount: "1000.00", godown_name: "Main" }],
      gst: [{ id: 1, hsn_code: "8471", gst_type: "Intra", taxable_value: "1000.00", igst_amount: "0.00", cgst_amount: "90.00", sgst_amount: "90.00" }],
    },
    balance: { debit: "1180.00", credit: "1180.00", difference: "0.00", balanced: true },
  },
  ledger: {
    kind: "ledger",
    row: { ...LISTS.ledgers[0]!, address: "1 Main Road", country: "India", pincode: "400001", gst_registration_type: "Regular", guid: "l-1", alter_id: 2, synced_at: "2026-12-19T09:58:00Z" },
    lists: { recentVouchers: [{ id: 10, voucher_number: "S-1", voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", is_cancelled: false, is_optional: false, amount: "-1180.00", is_deemed_positive: true }] },
    voucherCount: 3,
  },
  "stock-item": {
    kind: "stock-item",
    row: { ...LISTS["stock-items"][0]!, gst_applicable: "Yes", gst_type_of_supply: "Goods", description: "", opening_balance: "0.00", opening_rate: "0.00", opening_value: "0.00", guid: "s1", alter_id: 1, synced_at: "2026-12-19T09:58:00Z" },
    lists: { recentVouchers: [{ id: 10, voucher_number: "S-1", voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", is_cancelled: false, is_optional: false, quantity: "10.00", rate: "100.00", amount: "1000.00", godown_name: "Main", is_deemed_positive: false }] },
    voucherCount: 1,
  },
  "purchase-order": {
    kind: "purchase-order",
    row: { ...LISTS["purchase-orders"][0]!, guid: "po1", alter_id: 4, synced_at: "2026-12-19T09:58:00Z" },
    lists: { items: [{ id: 1, stock_item_name: "Widget", quantity: "10.00", billed_qty: "4.00", pending_qty: "6.00", rate: "500.00", amount: "5000.00", godown_name: "Main" }] },
  },
};

export type Calls = { [K in keyof QueryBridge]: ReturnType<typeof vi.fn> };

/** A fake preload bridge. Every method is a vi.fn so tests can assert the requests. */
export function fakeApi(o: Partial<{ companies: CompanyInfo[]; health: SyncHealth; list: (r: ListRequest) => QueryReply<ListResult>; detail: (r: DetailRequest) => QueryReply<Detail | null>; kpis: (s: Scope) => KpiResult }> = {}): QueryBridge & Calls {
  const companies = o.companies ?? COMPANIES;
  return {
    queryCompanies: vi.fn(async () => ok(companies)),
    queryKpis: vi.fn(async (r: { company: Scope }) => ok((o.kpis ?? kpisFor)(r.company))),
    queryList: vi.fn(async (r: ListRequest) => (o.list ?? ((q: ListRequest) => ok(listResult(q.kind, LISTS[q.kind]))))(r)),
    queryDetail: vi.fn(async (r: DetailRequest) => (o.detail ?? ((q: DetailRequest) => ok(DETAILS[q.kind] ?? null)))(r)),
    querySyncHealth: vi.fn(async () => ok(o.health ?? HEALTH)),
  } as QueryBridge & Calls;
}
