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
  /** When Tally's Stock Summary was last read for this company; null = never, so a zero stock is "not filled yet", not "none". */
  stockSyncedAt: string | null;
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
  stockSyncedAt: string | null;
}

/** One currency's roll-up. Companies in another currency are never added in. */
export interface CurrencyGroup {
  currency: string;
  companyIds: number[];
  /** Companies that contributed to `totals`. */
  syncedCompanyIds: number[];
  /** true only when every company in the group has had its Stock Summary read. */
  stockSynced: boolean;
  /** null when no company in this currency has synced. */
  totals: KpiValues | null;
}

export interface KpiResult {
  fy: { label: string; start: string; end: string };
  companies: CompanyKpis[];
  /** One entry per currency, sorted by currency code. A single company gives one group. */
  groups: CurrencyGroup[];
}

export type ListKind = "ledgers" | "vouchers" | "stock-items" | "purchase-orders" | "customers" | "suppliers";
export const PO_STATUS_FILTERS = ["pending", "billed", "cancelled"] as const;
export type PoStatusFilter = (typeof PO_STATUS_FILTERS)[number];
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
  /** ledgers only: keep ledgers whose group (parent) is one of these or sits anywhere below one in the company's group tree, at most PARENTS_MAX of them */
  parents?: string[];
  /** false skips the totals query (a full export pages through thousands of rows and needs no totals). Default true. */
  totals?: boolean;
  /** purchase orders only: pending (not cancelled, not optional, not fully billed), billed (fully billed) or cancelled */
  poStatus?: PoStatusFilter;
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
  /** Records Tally sent that could not be read: they are missing from the figures. */
  skipped: { entity: string; count: number }[];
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

export type ReportKind = "trial-balance" | "day-book" | "sales-register" | "purchase-register" | "outstanding" | "profit-loss" | "balance-sheet" | "analytics";
export type OutstandingSide = "receivable" | "payable";

export interface ReportRequest {
  kind: ReportKind;
  company: Scope;
  /** 0-based; registers, day book and outstanding only. */
  page?: number;
  pageSize?: number;
  /** Day book and registers only: inclusive YYYYMMDD bounds. */
  dateFrom?: string;
  dateTo?: string;
  /** Outstanding only; default receivable. */
  side?: OutstandingSide;
}

export interface TrialBalanceRow {
  companyId: number;
  companyName: string;
  currency: string;
  /** The ledgers' own group. */
  group: string;
  /** Group chain from the top, as far as the synced group tree knows it; ends with `group`. */
  path: string[];
  ledgerCount: number;
  /** The group's net closing balance, on the debit side or the credit side (never both). */
  debit: string;
  credit: string;
}

export interface TrialBalanceTotal {
  currency: string;
  debit: string;
  credit: string;
  /** debit - credit; "0.00" when the books balance. */
  difference: string;
  balanced: boolean;
}

export interface TrialBalanceResult {
  kind: "trial-balance";
  rows: TrialBalanceRow[];
  totals: TrialBalanceTotal[];
}

export interface RegisterTotal {
  currency: string;
  /** Vouchers matching, over ALL pages. */
  count: number;
  amount: string;
  /** Sales and purchase registers only: the vouchers' full amounts (tax and party side). */
  voucherTotal?: string;
}

export interface VoucherTypeTotal {
  currency: string;
  voucherType: string;
  count: number;
  amount: string;
}

export interface RegisterResult {
  kind: "day-book" | "sales-register" | "purchase-register";
  rows: Row[];
  /** Vouchers matching, across all pages. */
  total: number;
  page: number;
  pageSize: number;
  period: { from: string | null; to: string | null };
  totals: RegisterTotal[];
  /** Day book only; empty for the registers. */
  byType: VoucherTypeTotal[];
  /** Vouchers in the period that are left out of rows and totals. */
  excluded: { cancelled: number; optional: number };
}

export interface OutstandingTotal {
  currency: string;
  count: number;
  /** Balances on the ledger's normal side, summed. Same rule as the overview's receivable and payable. */
  outstanding: string;
  /** Balances on the opposite side (advances), as a positive number. Listed apart, never netted into `outstanding`. */
  advances: string;
  net: string;
}

export interface OutstandingResult {
  kind: "outstanding";
  side: OutstandingSide;
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  totals: OutstandingTotal[];
}

export type ProfitLossSectionKey = "sales" | "direct-income" | "purchases" | "direct-expense" | "indirect-income" | "indirect-expense";

export interface StatementRow {
  /** The ledgers' own group. */
  group: string;
  /** Group chain from the section's top group down to `group`. */
  path: string[];
  /** On the section's natural side (income and liability: credit positive; expense and asset: debit positive). Negative = opposite side. */
  amount: string;
}

export interface StatementSection<K extends string = string> {
  key: K;
  label: string;
  total: string;
  rows: StatementRow[];
}

/**
 * Why a period has no stock value: "reading" = not read from Tally yet (it comes by itself), "date" = the period does not start and end
 * where a value is kept (month ends, year ends for older years, today), "by-hand" = the stock is kept in ledgers under Stock-in-Hand.
 */
export type StockMissing = "reading" | "date" | "by-hand";

export interface ProfitLossStatement {
  companyIds: number[];
  currency: string;
  sections: StatementSection<ProfitLossSectionKey>[];
  /** Tally's stock value just before the period and at its end. null when any company has none: both profits then leave stock out. */
  stock: { opening: string; closing: string } | null;
  /** Set when `stock` is null: the reason and the companies it is about. */
  stockMissing: { reason: StockMissing; companies: string[] } | null;
  /** sales + direct income + closing stock - opening stock - purchases - direct expense; negative = loss. */
  grossProfit: string;
  /** gross + indirect income - indirect expense; negative = loss (then `netIsLoss`). */
  netProfit: string;
  netIsLoss: boolean;
}

export interface ProfitLossResult {
  kind: "profit-loss";
  period: { from: string | null; to: string | null };
  statements: ProfitLossStatement[];
  /** Vouchers in the period that are left out of every figure. */
  cancelledCount: number;
  optionalCount: number;
}

export interface BalanceSheetStatement {
  companyIds: number[];
  currency: string;
  assets: StatementSection[];
  liabilities: StatementSection[];
  totalAssets: string;
  totalLiabilities: string;
  /** assets - liabilities; "0.00" when they agree. */
  difference: string;
  balanced: boolean;
}

export interface BalanceSheetResult {
  kind: "balance-sheet";
  statements: BalanceSheetStatement[];
}

export interface AnalyticsMonth {
  /** YYYYMM */
  month: string;
  sales: string;
  purchases: string;
  /** sales - purchases */
  margin: string;
}

export interface AnalyticsRatios {
  /** Percent with one decimal ("32.5"); null when the denominator is zero. */
  grossMarginPct: string | null;
  netMarginPct: string | null;
  receivableOfSalesPct: string | null;
  payableOfPurchasesPct: string | null;
}

/** This year so far against the same days of the year before. */
export interface AnalyticsCompare {
  current: string;
  previous: string;
  /** Percent with one decimal; null when there was nothing last year. */
  changePct: string | null;
}

export interface AnalyticsTop {
  companyId: number;
  companyName: string;
  name: string;
  /** Ledger or stock item id for the link; null when the name has no record. */
  id: number | null;
  /** Net sales this financial year, returns taken off. */
  sales: string;
  /** The same days last year. */
  previous: string;
  /** Share of the currency's sales this year, percent with one decimal. */
  sharePct: string | null;
}

export interface AnalyticsGroup {
  currency: string;
  months: AnalyticsMonth[];
  /** All months of the financial year before. */
  previousMonths: AnalyticsMonth[];
  sales: AnalyticsCompare;
  purchases: AnalyticsCompare;
  topCustomers: AnalyticsTop[];
  topItems: AnalyticsTop[];
  ratios: AnalyticsRatios;
  /** Whether the two margins count opening and closing stock (see ProfitLossStatement.stock). */
  stockIncluded: boolean;
}

export interface AnalyticsResult {
  kind: "analytics";
  fy: { label: string; start: string; end: string };
  previousFy: { label: string; start: string; end: string };
  groups: AnalyticsGroup[];
}

export type ReportResult = TrialBalanceResult | RegisterResult | OutstandingResult | ProfitLossResult | BalanceSheetResult | AnalyticsResult;

/** Everything the window may ask. Each method validates its input again (the IPC layer is not trusted to have). */
export interface QueryApi {
  companies(): CompanyInfo[];
  kpis(req: { company: Scope }): KpiResult;
  list(req: ListRequest): ListResult;
  detail(req: DetailRequest): Detail | null;
  syncHealth(req?: { staleAfterMs?: number }): SyncHealth;
  groupSums(req: { company: Scope }): GroupSum[];
  monthly(req: { company: Scope }): MonthlyRow[];
  report(req: ReportRequest): ReportResult;
}
