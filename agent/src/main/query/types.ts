/**
 * Request and response shapes of the read-only query layer. They cross the IPC boundary as plain JSON.
 * Money and quantities are decimal strings ("1234.50"), never numbers (see money.ts). Dates are Tally's YYYYMMDD text.
 */

/** A company id, or every company ("All companies"). */
export type Scope = number | "all";

export const PAGE_SIZE_DEFAULT = 50;
export const PAGE_SIZE_MAX = 200;
export const PAGE_MAX = 100_000;
export const SEARCH_MAX = 100;
export const PARENTS_MAX = 20;

export interface CompanyInfo {
  id: number;
  guid: string;
  name: string;
  currency: string;
  booksFrom: string;
  /** Last finished sync that carried data (not just the company header); null = never synced. */
  lastSyncAt: string | null;
  hasData: boolean;
}

export interface KpiValues {
  sales: string;
  purchases: string;
  /** sales - purchases */
  margin: string;
  receivable: string;
  payable: string;
  /** Cash-in-Hand + Bank Accounts, debit positive: an overdrawn account lowers it. */
  cashBank: string;
  /** Sum of stock items' closing value. */
  stockValue: string;
}

export interface CompanyKpis extends KpiValues {
  companyId: number;
  name: string;
  currency: string;
  /** false: the company never synced, so the zeros are not data. */
  hasData: boolean;
  lastSyncAt: string | null;
}

/** One currency's roll-up. Companies in another currency are never added in. */
export interface CurrencyGroup {
  currency: string;
  companyIds: number[];
  /** Companies that contributed to `totals`. */
  syncedCompanyIds: number[];
  /** null when no company in this currency has synced. */
  totals: KpiValues | null;
}

export interface KpiResult {
  fy: { label: string; start: string; end: string };
  companies: CompanyKpis[];
  /** One entry per currency, sorted by currency code. A single company gives one group. */
  groups: CurrencyGroup[];
}

export type ListKind = "ledgers" | "vouchers" | "stock-items" | "purchase-orders";
export type SortDir = "asc" | "desc";

export interface ListRequest {
  kind: ListKind;
  company: Scope;
  /** 0-based. */
  page?: number;
  pageSize?: number;
  q?: string;
  sort?: string;
  dir?: SortDir;
  /** vouchers only */
  voucherType?: string;
  /** ledgers only: keep ledgers whose group (parent) is one of these, at most PARENTS_MAX of them */
  parents?: string[];
  /** false skips the totals query (a full export pages through thousands of rows and needs no totals). Default true. */
  totals?: boolean;
  /** vouchers and purchase orders: inclusive YYYYMMDD bounds */
  dateFrom?: string;
  dateTo?: string;
}

export type Row = Record<string, string | number | boolean | null | string[]>;

export interface ListResult {
  kind: ListKind;
  rows: Row[];
  /** Rows matching the search and filters, across all pages. */
  total: number;
  page: number;
  pageSize: number;
  /** Sum of the list's amount column over ALL matching rows, one entry per currency. */
  totals: { currency: string; amount: string }[];
  /** The sort keys this list accepts. */
  sortable: string[];
}

export type DetailKind = "voucher" | "ledger" | "stock-item" | "purchase-order";
export interface DetailRequest {
  kind: DetailKind;
  company: Scope;
  id: number;
}

export interface Detail {
  kind: DetailKind;
  /** The main row (company name and currency included). */
  row: Row;
  /** Child lists by name (voucher: ledgerEntries, inventoryEntries, gst; purchase order: items; ledger and stock item: recentVouchers). */
  lists: Record<string, Row[]>;
  /** Voucher only: debit and credit sums by absolute amount. */
  balance?: { debit: string; credit: string; difference: string; balanced: boolean };
  /** Ledger and stock item: how many vouchers touch it (recentVouchers is capped). */
  voucherCount?: number;
}

export type SyncStatus = "ok" | "stale" | "failing" | "never";

export interface EntitySync {
  entity: string;
  lastAlterId: number;
  checkpointAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: "ok" | "error" | null;
  lastRunRecords: number;
  lastError: string | null;
}

export interface CompanySyncHealth {
  companyId: number;
  name: string;
  status: SyncStatus;
  /** Data freshness: the last finished sync that carried data. */
  lastSyncAt: string | null;
  lastError: { at: string; entity: string; message: string } | null;
  entities: EntitySync[];
  /** Row counts of what is stored. */
  counts: Record<string, number>;
}

export interface SyncHealth {
  checkedAt: string;
  staleAfterMs: number;
  /** The worst status across companies (failing > never > stale > ok); "never" if there are no companies. */
  status: SyncStatus;
  companies: CompanySyncHealth[];
  recentErrors: { companyId: number; entity: string; at: string; message: string }[];
}

export interface GroupSum {
  companyId: number;
  group: string;
  count: number;
  /** Sum of balances on the ledger's own side, positive ones only. */
  positive: string;
  /** Sum of the opposite-side balances (advances, overdrafts), as positive numbers. */
  opposite: string;
  /** Signed sum of all balances on own side. */
  net: string;
}

export interface MonthlyRow {
  companyId: number;
  /** YYYYMM */
  month: string;
  sales: string;
  purchases: string;
}

/** Everything the window may ask. Each method validates its input again (the IPC layer is not trusted to have). */
export interface QueryApi {
  companies(): CompanyInfo[];
  kpis(req: { company: Scope }): KpiResult;
  list(req: ListRequest): ListResult;
  detail(req: DetailRequest): Detail | null;
  syncHealth(req?: { staleAfterMs?: number }): SyncHealth;
  groupSums(req: { company: Scope }): GroupSum[];
  monthly(req: { company: Scope }): MonthlyRow[];
}
