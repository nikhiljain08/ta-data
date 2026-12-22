import { isoDate, str, type AgentRow } from "./adapt";
import { stockCellState } from "./stock-adapt";
import { parseListState, type ListState } from "../url-state";
import { toCsvRows } from "../csv";
import { PO_STATUS_LABEL, adaptPoRow } from "./po-adapt";

/** What the agent's `list` answers. Money is decimal strings and totals are the agent's own, per currency. */
export interface AgentListReply {
  rows: AgentRow[];
  total: number;
  page: number;
  pageSize: number;
  totals: { currency: string; amount: string }[];
  sortable: string[];
}

export type AgentCaller = <T>(name: string, body?: unknown) => Promise<T>;

export const LIST_KINDS = ["vouchers", "ledgers", "stock-items", "purchase-orders", "customers", "suppliers"] as const;
export type ListKindName = (typeof LIST_KINDS)[number];
export const isListKind = (v: string): v is ListKindName => (LIST_KINDS as readonly string[]).includes(v);

export const CSV_PAGE = 200; // the agent refuses a larger page
export const CSV_ROW_LIMIT = 1_000_000;

/** More rows match than one export carries; the route answers 413 before sending anything. */
export class CsvTooLarge extends Error {
  constructor(readonly total: number) {
    super(`Too many rows to export (${total.toLocaleString("en-US")}); narrow the search.`);
  }
}

type Cells = (r: AgentRow) => (string | number | null)[];
interface KindSpec {
  agentKind: ListKindName;
  /** Mirrors the agent's allow-list (a test compares them). A key outside it is ignored. */
  sortable: readonly string[];
  defaultSort: string;
  defaultDir: "asc" | "desc";
  /** The fields the table and the CSV use; nothing else leaves the server. */
  fields: readonly string[];
  csvHeaders: readonly string[];
  csv: Cells;
  /** Turns the `type` URL value into agent filters; an unknown value filters nothing. */
  typeFilter?: (value: string) => AgentFilter;
  /** Turns the `status` URL value into agent filters; an unknown value filters nothing. */
  statusFilter?: (value: string) => AgentFilter;
}

export interface AgentFilter {
  voucherType?: string;
  parents?: string[];
  poStatus?: "pending" | "billed" | "cancelled";
}

const PO_STATUSES: Record<string, "pending" | "billed" | "cancelled"> = { pending: "pending", billed: "billed", cancelled: "cancelled" };

const VOUCHER_TYPES: Record<string, string> = {
  sales: "Sales", purchase: "Purchase", receipt: "Receipt", payment: "Payment", journal: "Journal", contra: "Contra",
  "credit-note": "Credit Note", "debit-note": "Debit Note",
};
// Tally primary groups; the agent also matches every sub-group below them.
const LEDGER_TYPES: Record<string, string[]> = {
  Assets: ["Sundry Debtors", "Bank Accounts", "Cash-in-Hand", "Current Assets", "Fixed Assets", "Stock-in-Hand", "Deposits (Asset)", "Loans & Advances (Asset)", "Investments", "Misc. Expenses (ASSET)"],
  Liabilities: ["Sundry Creditors", "Current Liabilities", "Duties & Taxes", "Provisions", "Loans (Liability)", "Secured Loans", "Unsecured Loans", "Bank OD A/c", "Capital Account", "Reserves & Surplus", "Suspense A/c", "Branch / Divisions"],
  Income: ["Sales Accounts", "Direct Incomes", "Indirect Incomes"],
  Expenses: ["Purchase Accounts", "Direct Expenses", "Indirect Expenses"],
};
export const VOUCHER_TYPE_KEYS = ["sales", "purchase", "receipt", "payment", "journal", "contra"] as const;
export const LEDGER_TYPE_KEYS = Object.keys(LEDGER_TYPES);

const flag = (r: AgentRow) => (r["is_cancelled"] === true ? "Cancelled" : r["is_optional"] === true ? "Optional" : "");

// Stock that was never read from Tally is unknown, not 0, so its cells stay empty.
const stockCells = (r: AgentRow): string[] => {
  const v = { balance: str(r["closing_balance"]), rate: str(r["closing_rate"]), value: str(r["closing_value"]) };
  return stockCellState(v, r["stock_synced"] === true) === "na" ? ["", "", ""] : [v.balance, v.rate, v.value];
};

export const KINDS: Record<ListKindName, KindSpec> = {
  vouchers: {
    agentKind: "vouchers",
    sortable: ["date", "voucher_number", "voucher_type", "party_ledger", "amount"],
    defaultSort: "date",
    defaultDir: "desc",
    fields: ["id", "company_name", "currency", "voucher_number", "voucher_type", "date", "party_ledger", "narration", "amount", "is_cancelled", "is_optional"],
    csvHeaders: ["Voucher No", "Date", "Type", "Party", "Narration", "Amount", "Currency", "Company", "Status"],
    csv: (r) => [str(r["voucher_number"]), isoDate(r["date"]), str(r["voucher_type"]), str(r["party_ledger"]), str(r["narration"]), str(r["amount"]), str(r["currency"]), str(r["company_name"]), flag(r)],
    typeFilter: (v) => {
      const t = VOUCHER_TYPES[v.toLowerCase()];
      return t === undefined ? {} : { voucherType: t };
    },
  },
  ledgers: {
    agentKind: "ledgers",
    sortable: ["name", "parent", "balance", "closing_balance", "opening_balance", "gstin", "state"],
    defaultSort: "name",
    defaultDir: "asc",
    fields: ["id", "company_name", "currency", "name", "parent", "opening_balance", "closing_balance", "balance", "gstin", "pan", "state", "mobile", "email"],
    csvHeaders: ["Name", "Group", "Opening balance (negative = Dr)", "Closing balance (negative = Dr)", "GSTIN", "PAN", "State", "Mobile", "Email", "Currency", "Company"],
    csv: (r) => [str(r["name"]), str(r["parent"]), str(r["opening_balance"]), str(r["closing_balance"]), str(r["gstin"]), str(r["pan"]), str(r["state"]), str(r["mobile"]), str(r["email"]), str(r["currency"]), str(r["company_name"])],
    typeFilter: (v) => {
      const g = Object.hasOwn(LEDGER_TYPES, v) ? LEDGER_TYPES[v] : undefined;
      return g === undefined ? {} : { parents: g };
    },
  },
  "stock-items": {
    agentKind: "stock-items",
    sortable: ["name", "parent", "closing_balance", "closing_rate", "closing_value"],
    defaultSort: "name",
    defaultDir: "asc",
    fields: ["id", "company_name", "currency", "name", "parent", "category", "base_units", "hsn_code", "closing_balance", "closing_rate", "closing_value", "stock_synced"],
    csvHeaders: ["Name", "Group", "Category", "Unit", "HSN", "Closing quantity", "Closing rate", "Closing value", "Currency", "Company"],
    csv: (r) => [str(r["name"]), str(r["parent"]), str(r["category"]), str(r["base_units"]), str(r["hsn_code"]), ...stockCells(r), str(r["currency"]), str(r["company_name"])],
  },
  "purchase-orders": {
    agentKind: "purchase-orders",
    sortable: ["date", "voucher_number", "party_ledger", "order_due_date", "amount", "pending_qty"],
    defaultSort: "date",
    defaultDir: "desc",
    fields: ["id", "company_name", "currency", "voucher_number", "date", "party_ledger", "narration", "order_due_date", "amount", "ordered_qty", "billed_qty", "pending_qty", "item_count", "is_cancelled", "is_optional"],
    csvHeaders: ["Order No", "Date", "Party", "Narration", "Due date", "Amount", "Ordered qty", "Billed qty", "Pending qty", "Currency", "Company", "Status"],
    csv: (r) => [str(r["voucher_number"]), isoDate(r["date"]), str(r["party_ledger"]), str(r["narration"]), isoDate(r["order_due_date"]), str(r["amount"]), str(r["ordered_qty"]), str(r["billed_qty"]), str(r["pending_qty"]), str(r["currency"]), str(r["company_name"]), PO_STATUS_LABEL[adaptPoRow(r).status]],
    statusFilter: (v) => {
      const k = v.toLowerCase();
      return Object.hasOwn(PO_STATUSES, k) ? { poStatus: PO_STATUSES[k] } : {};
    },
  },
  customers: {
    agentKind: "customers",
    sortable: ["name", "voucher_count", "last_date", "billed", "balance"],
    defaultSort: "name",
    defaultDir: "asc",
    fields: ["id", "ledger_id", "company_name", "currency", "name", "state", "gstin", "closing_balance", "billed", "voucher_count", "last_date"],
    csvHeaders: ["Name", "GSTIN", "State", "Billed", "Closing balance (negative = Dr)", "Vouchers", "Last voucher", "Currency", "Company"],
    csv: (r) => [str(r["name"]), str(r["gstin"]), str(r["state"]), str(r["billed"]), str(r["closing_balance"]), str(r["voucher_count"]), isoDate(r["last_date"]), str(r["currency"]), str(r["company_name"])],
  },
  suppliers: {
    agentKind: "suppliers",
    sortable: ["name", "voucher_count", "last_date", "billed", "balance"],
    defaultSort: "name",
    defaultDir: "asc",
    fields: ["id", "ledger_id", "company_name", "currency", "name", "state", "gstin", "closing_balance", "billed", "voucher_count", "last_date"],
    csvHeaders: ["Name", "GSTIN", "State", "Billed", "Closing balance (negative = Dr)", "Vouchers", "Last voucher", "Currency", "Company"],
    csv: (r) => [str(r["name"]), str(r["gstin"]), str(r["state"]), str(r["billed"]), str(r["closing_balance"]), str(r["voucher_count"]), isoDate(r["last_date"]), str(r["currency"]), str(r["company_name"])],
  },
};

export interface ListOut {
  rows: AgentRow[];
  total: number;
  /** 0-based page actually returned (a page past the end gives the last one). */
  page: number;
  pageSize: number;
  totals: { currency: string; amount: string }[];
  sortable: string[];
}

export function readQuery(kind: ListKindName, sp: URLSearchParams): { state: ListState; filter: AgentFilter } {
  const k = KINDS[kind];
  const state = parseListState(sp, { sortable: k.sortable, defaultSort: k.defaultSort, defaultDir: k.defaultDir });
  const type = sp.get("type");
  const status = sp.get("status");
  return { state, filter: { ...(type !== null && k.typeFilter ? k.typeFilter(type) : {}), ...(status !== null && k.statusFilter ? k.statusFilter(status) : {}) } };
}

const pick = (kind: ListKindName, r: AgentRow): AgentRow => {
  const out: AgentRow = {};
  for (const f of KINDS[kind].fields) out[f] = r[f] ?? null;
  return out;
};

function body(kind: ListKindName, scope: number | "all", s: ListState, filter: object, page: number, pageSize: number) {
  return { kind: KINDS[kind].agentKind, company: scope, page, pageSize, q: s.q, sort: s.sort, dir: s.dir, ...filter };
}

export async function runList(call: AgentCaller, kind: ListKindName, scope: number | "all", sp: URLSearchParams): Promise<ListOut> {
  const { state, filter } = readQuery(kind, sp);
  let r = await call<AgentListReply>("list", body(kind, scope, state, filter, state.page, state.pageSize));
  if (r.rows.length === 0 && r.total > 0 && state.page > 0) {
    // ?page=999: show the last page, not an empty one.
    r = await call<AgentListReply>("list", body(kind, scope, state, filter, Math.ceil(r.total / state.pageSize) - 1, state.pageSize));
  }
  return { rows: r.rows.map((x) => pick(kind, x)), total: r.total, page: r.page, pageSize: r.pageSize, totals: r.totals, sortable: r.sortable };
}

/** Every matching row, one agent page at a time; the sort and filters are the ones in the URL. */
export async function* csvChunks(call: AgentCaller, kind: ListKindName, scope: number | "all", sp: URLSearchParams): AsyncGenerator<string> {
  const { state, filter } = readQuery(kind, sp);
  const k = KINDS[kind];
  let sent = 0;
  for (let page = 0; ; page++) {
    const r = await call<AgentListReply>("list", { ...body(kind, scope, state, filter, page, CSV_PAGE), totals: false });
    if (page === 0 && r.total > CSV_ROW_LIMIT) throw new CsvTooLarge(r.total);
    // The header travels with the first page, so a failing agent fails before anything is sent.
    const lines = r.rows.map((x) => k.csv(x));
    yield page === 0 ? toCsvRows([[...k.csvHeaders], ...lines], true) : toCsvRows(lines);
    sent += r.rows.length;
    if (r.rows.length < CSV_PAGE || sent >= r.total) return;
  }
}
