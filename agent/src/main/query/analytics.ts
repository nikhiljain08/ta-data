import type { Sql } from "./db";
import { financialYear, kpis } from "./kpis";
import { decimalToScaled, formatScaled } from "./money";
import { profitLoss } from "./statements";
import { monthly } from "./summary";
import type { AnalyticsGroup, AnalyticsMonth, AnalyticsResult } from "./types";
import type { ParsedReport } from "./validate";

/** Percent with one decimal, half away from zero, from exact integers. null when the denominator is zero. */
export function pct(num: bigint, den: bigint): string | null {
  if (den === 0n) return null;
  const neg = num < 0n !== den < 0n;
  const a = num < 0n ? -num : num;
  const d = den < 0n ? -den : den;
  const tenths = (a * 2000n + d) / (2n * d);
  return `${neg && tenths !== 0n ? "-" : ""}${tenths / 10n}.${tenths % 10n}`;
}

/**
 * Monthly sales and purchases of the financial year (the overview's rule, see monthly()) and four ratios per currency, all in exact
 * integers. Margins use the profit and loss of the same year; receivable and payable are the overview's ledger balances.
 */
export function analytics(sql: Sql, p: ParsedReport, now: Date): AnalyticsResult {
  const fy = financialYear(now);
  const scope = p.company;
  const k = kpis(sql, now, scope);
  const currencyOf = new Map(sql.all<{ id: number; currency: string }>("SELECT id, currency FROM companies").map((c) => [c.id, c.currency]));
  const months = new Map<string, Map<string, { sales: bigint; purchases: bigint }>>();
  for (const m of monthly(sql, now, scope)) {
    const cur = currencyOf.get(m.companyId) ?? "";
    const byMonth = months.get(cur) ?? new Map<string, { sales: bigint; purchases: bigint }>();
    const t = byMonth.get(m.month) ?? { sales: 0n, purchases: 0n };
    t.sales += decimalToScaled(m.sales);
    t.purchases += decimalToScaled(m.purchases);
    byMonth.set(m.month, t);
    months.set(cur, byMonth);
  }
  const statements = new Map(profitLoss(sql, { ...p, kind: "profit-loss", dateFrom: fy.start, dateTo: fy.end }).statements.map((s) => [s.currency, s]));
  const groups: AnalyticsGroup[] = k.groups.map((g) => {
    const rows: AnalyticsMonth[] = [...(months.get(g.currency) ?? new Map<string, { sales: bigint; purchases: bigint }>())]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([month, t]) => ({ month, sales: formatScaled(t.sales), purchases: formatScaled(t.purchases), margin: formatScaled(t.sales - t.purchases) }));
    const st = statements.get(g.currency);
    if (g.totals === null || st === undefined) {
      return { currency: g.currency, months: rows, ratios: { grossMarginPct: null, netMarginPct: null, receivableOfSalesPct: null, payableOfPurchasesPct: null } };
    }
    const plSales = decimalToScaled(st.sections.find((s) => s.key === "sales")?.total ?? "0.00");
    return {
      currency: g.currency,
      months: rows,
      ratios: {
        grossMarginPct: pct(decimalToScaled(st.grossProfit), plSales),
        netMarginPct: pct(decimalToScaled(st.netProfit), plSales),
        receivableOfSalesPct: pct(decimalToScaled(g.totals.receivable), decimalToScaled(g.totals.sales)),
        payableOfPurchasesPct: pct(decimalToScaled(g.totals.payable), decimalToScaled(g.totals.purchases)),
      },
    };
  });
  return { kind: "analytics", fy, groups };
}
