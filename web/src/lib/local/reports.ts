import { hasData } from "./overview";
import type { KpiRow } from "./queries";

export type ReportTotals =
  | { kind: "sum"; currency: string; sales: number; purchases: number; margin: number; receivable: number; payable: number }
  | { kind: "mixed"; currencies: string[] }
  | { kind: "none" };

// Totals only for companies that share one currency. A company that never synced has SQL zeros, not data.
export function reportTotals(rows: KpiRow[]): ReportTotals {
  const currencies = [...new Set(rows.map((r) => r.currency))].sort();
  if (currencies.length > 1) return { kind: "mixed", currencies };
  const synced = rows.filter(hasData);
  if (synced.length === 0) return { kind: "none" };
  const sum = (k: "sales" | "purchases" | "receivable" | "payable") => synced.reduce((t, r) => t + r[k], 0);
  const sales = sum("sales");
  const purchases = sum("purchases");
  return { kind: "sum", currency: currencies[0], sales, purchases, margin: sales - purchases, receivable: sum("receivable"), payable: sum("payable") };
}
