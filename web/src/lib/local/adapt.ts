import type { CompanyOption, KpiRow } from "./types";

// Agent shapes (decimal strings, numeric ids) -> what the dashboard components expect.
export type AgentCompany = { id: number; name: string; currency: string };
export type AgentKpiCompany = {
  companyId: number; name: string; currency: string; hasData: boolean; lastSyncAt: string | null;
  sales: string; purchases: string; receivable: string; payable: string; cashBank: string; stockValue: string;
};
export type AgentRow = Record<string, string | number | boolean | null | string[]>;
export type AgentList = { rows: AgentRow[]; total: number; totals: { currency: string; amount: string }[] };

export const toCompanyOptions = (c: AgentCompany[]): CompanyOption[] =>
  c.map((x) => ({ id: String(x.id), name: x.name, currency: x.currency }));

export const toKpiRows = (cs: AgentKpiCompany[]): KpiRow[] =>
  cs.map((k) => ({
    company_id: String(k.companyId),
    name: k.name,
    currency: k.currency,
    sales: Number(k.sales),
    purchases: Number(k.purchases),
    receivable: Number(k.receivable),
    payable: Number(k.payable),
    cash_bank: Number(k.cashBank),
    stock_value: Number(k.stockValue),
    last_sync_at: k.hasData ? k.lastSyncAt : null,
  }));

// Ids become strings (route params are strings); everything else keeps the agent's names.
export function toRow<T extends { id: string; company_id: string }>(r: AgentRow): T {
  return { ...r, id: String(r.id), company_id: String(r.company_id) } as unknown as T;
}

// Route param -> agent scope. Anything but "all" or a plain number is "not found".
export function parseScope(companyId: string): number | "all" | null {
  if (companyId === "all") return "all";
  return /^\d{1,9}$/.test(companyId) ? Number(companyId) : null;
}
