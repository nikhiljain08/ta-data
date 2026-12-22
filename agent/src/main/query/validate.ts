import {
  PAGE_MAX, PO_STATUS_FILTERS, PAGE_SIZE_DEFAULT, PARENTS_MAX, PAGE_SIZE_MAX, SEARCH_MAX,
  type DetailKind, type DetailRequest, type ListKind, type ListRequest, type OutstandingSide, type PoStatusFilter, type ReportKind, type ReportRequest, type Scope, type SortDir,
} from "./types";

/** Thrown for a request that is malformed. The message is safe to show the user. */
export class QueryInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueryInputError";
  }
}

const LIST_KINDS: readonly ListKind[] = ["ledgers", "vouchers", "stock-items", "purchase-orders", "customers", "suppliers"];
const DETAIL_KINDS: readonly DetailKind[] = ["voucher", "ledger", "stock-item", "purchase-order"];
const DATE = /^\d{8}$/;
const MAX_STALE_MS = 7 * 86_400_000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const bad = (m: string): never => {
  throw new QueryInputError(m);
};

function int(name: string, v: unknown, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) bad(`${name} must be a whole number from ${min} to ${max}`);
  return v as number;
}

export function parseScope(v: unknown): Scope {
  if (v === "all") return "all";
  return int("company", v, 1, Number.MAX_SAFE_INTEGER);
}

export interface ParsedList {
  kind: ListKind;
  company: Scope;
  page: number;
  pageSize: number;
  q: string;
  sort: string | null;
  dir: SortDir | null;
  voucherType: string | null;
  poStatus: PoStatusFilter | null;
  parents: string[] | null;
  totals: boolean;
  dateFrom: string | null;
  dateTo: string | null;
}

/** Sort keys are checked against each list's own allow-list later; here only the shape. */
export function parseListRequest(v: unknown): ParsedList {
  if (!isObject(v)) return bad("request must be an object");
  const kind = v["kind"];
  if (typeof kind !== "string" || !(LIST_KINDS as readonly string[]).includes(kind)) bad("unknown list");
  const text = (name: string, max: number): string | null => {
    const x = v[name];
    if (x === undefined || x === null) return null;
    if (typeof x !== "string") return bad(`${name} must be text`);
    if (x.length > max) bad(`${name} is longer than ${max} characters`);
    return x;
  };
  const date = (name: string): string | null => {
    const x = text(name, 8);
    if (x !== null && !DATE.test(x)) bad(`${name} must be YYYYMMDD`);
    return x;
  };
  const dir = v["dir"];
  if (dir !== undefined && dir !== null && dir !== "asc" && dir !== "desc") bad("dir must be asc or desc");
  const poStatusRaw = v["poStatus"];
  if (poStatusRaw !== undefined && poStatusRaw !== null && !(PO_STATUS_FILTERS as readonly unknown[]).includes(poStatusRaw)) bad(`poStatus must be one of ${PO_STATUS_FILTERS.join(", ")}`);
  const parentsRaw = v["parents"];
  let parents: string[] | null = null;
  if (parentsRaw !== undefined && parentsRaw !== null) {
    if (!Array.isArray(parentsRaw) || parentsRaw.length > PARENTS_MAX) bad(`parents must be a list of at most ${PARENTS_MAX} names`);
    parents = (parentsRaw as unknown[]).map((x) => (typeof x === "string" && x.length <= 100 ? x : bad("parents must be names of up to 100 characters")));
  }
  const totalsRaw = v["totals"];
  if (totalsRaw !== undefined && typeof totalsRaw !== "boolean") bad("totals must be true or false");
  const out: ParsedList = {
    kind: kind as ListKind,
    company: parseScope(v["company"]),
    page: v["page"] === undefined ? 0 : int("page", v["page"], 0, PAGE_MAX),
    pageSize: v["pageSize"] === undefined ? PAGE_SIZE_DEFAULT : int("pageSize", v["pageSize"], 1, PAGE_SIZE_MAX),
    q: (text("q", SEARCH_MAX) ?? "").trim(),
    sort: text("sort", 40),
    dir: (dir ?? null) as SortDir | null,
    voucherType: text("voucherType", 100),
    poStatus: (poStatusRaw ?? null) as PoStatusFilter | null,
    parents,
    totals: totalsRaw !== false,
    dateFrom: date("dateFrom"),
    dateTo: date("dateTo"),
  };
  if (out.voucherType !== null && out.kind !== "vouchers") bad("voucherType only applies to vouchers");
  if (out.poStatus !== null && out.kind !== "purchase-orders") bad("poStatus only applies to purchase orders");
  if (out.parents !== null && out.kind !== "ledgers") bad("parents only applies to ledgers");
  if ((out.dateFrom !== null || out.dateTo !== null) && out.kind !== "vouchers" && out.kind !== "purchase-orders") bad("dates only apply to vouchers and purchase orders");
  return out;
}

export function parseDetailRequest(v: unknown): DetailRequest {
  if (!isObject(v)) return bad("request must be an object");
  const kind = v["kind"];
  if (typeof kind !== "string" || !(DETAIL_KINDS as readonly string[]).includes(kind)) bad("unknown detail");
  return { kind: kind as DetailKind, company: parseScope(v["company"]), id: int("id", v["id"], 1, Number.MAX_SAFE_INTEGER) };
}

const REPORT_KINDS: readonly ReportKind[] = ["trial-balance", "day-book", "sales-register", "purchase-register", "outstanding", "profit-loss", "balance-sheet", "analytics"];

export interface ParsedReport {
  kind: ReportKind;
  company: Scope;
  page: number;
  pageSize: number;
  dateFrom: string | null;
  dateTo: string | null;
  side: OutstandingSide;
}

export function parseReportRequest(v: unknown): ParsedReport {
  if (!isObject(v)) return bad("request must be an object");
  const kind = v["kind"];
  if (typeof kind !== "string" || !(REPORT_KINDS as readonly string[]).includes(kind)) bad("unknown report");
  const date = (name: string): string | null => {
    const x = v[name];
    if (x === undefined || x === null) return null;
    if (typeof x !== "string" || !DATE.test(x)) return bad(`${name} must be YYYYMMDD`);
    return x;
  };
  const side = v["side"];
  if (side !== undefined && side !== null && side !== "receivable" && side !== "payable") bad("side must be receivable or payable");
  const out: ParsedReport = {
    kind: kind as ReportKind,
    company: parseScope(v["company"]),
    page: v["page"] === undefined ? 0 : int("page", v["page"], 0, PAGE_MAX),
    pageSize: v["pageSize"] === undefined ? PAGE_SIZE_DEFAULT : int("pageSize", v["pageSize"], 1, PAGE_SIZE_MAX),
    dateFrom: date("dateFrom"),
    dateTo: date("dateTo"),
    side: (side ?? "receivable") as OutstandingSide,
  };
  const ranged = out.kind === "day-book" || out.kind === "sales-register" || out.kind === "purchase-register" || out.kind === "profit-loss";
  if ((out.dateFrom !== null || out.dateTo !== null) && !ranged) bad("dates only apply to the day book, the registers and the profit and loss");
  if (side !== undefined && side !== null && out.kind !== "outstanding") bad("side only applies to outstanding");
  if (out.dateFrom !== null && out.dateTo !== null && out.dateFrom > out.dateTo) bad("the end date is before the start date");
  return out;
}

export function parseKpiRequest(v: unknown): { company: Scope } {
  if (!isObject(v)) return bad("request must be an object");
  return { company: parseScope(v["company"]) };
}

export function parseStaleAfter(v: unknown, fallback: number): number {
  if (v === undefined) return fallback;
  if (!isObject(v)) return bad("request must be an object");
  const x = v["staleAfterMs"];
  return x === undefined ? fallback : int("staleAfterMs", x, 1, MAX_STALE_MS);
}

export type { ListRequest };
