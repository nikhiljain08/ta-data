// Mirrors agent/src/main/query/types.ts (money as decimal strings).
export interface KpiValues {
  sales: string;
  purchases: string;
  margin: string;
  receivable: string;
  payable: string;
  cashBank: string;
  stockValue: string;
}
export interface CompanyKpis extends KpiValues {
  companyId: number;
  name: string;
  currency: string;
  hasData: boolean;
  lastSyncAt: string | null;
}
export interface CurrencyGroup {
  currency: string;
  companyIds: number[];
  syncedCompanyIds: number[];
  totals: KpiValues | null;
}
export interface KpiResult {
  fy: { label: string; start: string; end: string };
  companies: CompanyKpis[];
  groups: CurrencyGroup[];
}
