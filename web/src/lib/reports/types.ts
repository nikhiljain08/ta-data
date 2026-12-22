// Mirrors agent/src/main/query/types.ts (report part). Money is always a decimal string; dates are YYYYMMDD.
export type ReportKind = "trial-balance" | "day-book" | "sales-register" | "purchase-register" | "outstanding" | "profit-loss" | "balance-sheet" | "analytics";
export type OutstandingSide = "receivable" | "payable";
export type Scope = number | "all";

export type ReportRow = Record<string, string | number | boolean | null | string[]>;

export interface TrialBalanceRow {
  companyId: number;
  companyName: string;
  currency: string;
  group: string;
  path: string[];
  ledgerCount: number;
  debit: string;
  credit: string;
}
export interface TrialBalanceTotal {
  currency: string;
  debit: string;
  credit: string;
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
  count: number;
  amount: string;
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
  rows: ReportRow[];
  total: number;
  page: number;
  pageSize: number;
  period: { from: string | null; to: string | null };
  totals: RegisterTotal[];
  byType: VoucherTypeTotal[];
  excluded: { cancelled: number; optional: number };
}

export interface OutstandingTotal {
  currency: string;
  count: number;
  outstanding: string;
  advances: string;
  net: string;
}
export interface OutstandingResult {
  kind: "outstanding";
  side: OutstandingSide;
  rows: ReportRow[];
  total: number;
  page: number;
  pageSize: number;
  totals: OutstandingTotal[];
}

export type ProfitLossSectionKey = "sales" | "direct-income" | "purchases" | "direct-expense" | "indirect-income" | "indirect-expense";
export interface StatementRow {
  group: string;
  path: string[];
  /** On the section's natural side; negative = opposite side. */
  amount: string;
}
export interface StatementSection<K extends string = string> {
  key: K;
  label: string;
  total: string;
  rows: StatementRow[];
}
/** Why a period has no stock value; see the agent's `query/types.ts`. */
export type StockMissing = "reading" | "date" | "by-hand";
export interface ProfitLossStatement {
  companyIds: number[];
  currency: string;
  sections: StatementSection<ProfitLossSectionKey>[];
  /** Tally's stock value just before the period and at its end; null = left out of both profits, `stockMissing` says why. */
  stock: { opening: string; closing: string } | null;
  stockMissing: { reason: StockMissing; companies: string[] } | null;
  grossProfit: string;
  /** Negative = loss. */
  netProfit: string;
  netIsLoss: boolean;
}
export interface ProfitLossResult {
  kind: "profit-loss";
  period: { from: string | null; to: string | null };
  statements: ProfitLossStatement[];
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
  margin: string;
}
export interface AnalyticsRatios {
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
  /** Whether the two margins count opening and closing stock. */
  stockIncluded: boolean;
}
export interface AnalyticsResult {
  kind: "analytics";
  fy: { label: string; start: string; end: string };
  previousFy: { label: string; start: string; end: string };
  groups: AnalyticsGroup[];
}

export type ReportResult = TrialBalanceResult | RegisterResult | OutstandingResult | ProfitLossResult | BalanceSheetResult;

export interface ReportRequest {
  kind: ReportKind;
  company: Scope;
  page?: number;
  pageSize?: number;
  dateFrom?: string;
  dateTo?: string;
  side?: OutstandingSide;
}
