// Mirrors agent/src/main/query/types.ts (report part). Money is always a decimal string; dates are YYYYMMDD.
export type ReportKind = "trial-balance" | "day-book" | "sales-register" | "purchase-register" | "outstanding";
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

export type ReportResult = TrialBalanceResult | RegisterResult | OutstandingResult;

export interface ReportRequest {
  kind: ReportKind;
  company: Scope;
  page?: number;
  pageSize?: number;
  dateFrom?: string;
  dateTo?: string;
  side?: OutstandingSide;
}
