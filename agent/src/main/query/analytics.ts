import type { Sql } from "./db";
import { financialYear, kpis } from "./kpis";
import { decimalToScaled, formatScaled } from "./money";
import { profitLoss } from "./statements";
import { monthly } from "./summary";
import type { AnalyticsCompare, AnalyticsGroup, AnalyticsMonth, AnalyticsResult, AnalyticsTop, Scope } from "./types";
import type { ParsedReport } from "./validate";
import { isFamily } from "./voucher-family";

/** Percent with one decimal, half away from zero, from exact integers. null when the denominator is zero. */
export function pct(num: bigint, den: bigint): string | null {
  if (den === 0n) return null;
  const neg = num < 0n !== den < 0n;
  const a = num < 0n ? -num : num;
  const d = den < 0n ? -den : den;
  const tenths = (a * 2000n + d) / (2n * d);
  return `${neg && tenths !== 0n ? "-" : ""}${tenths / 10n}.${tenths % 10n}`;
}

const TOP = 8;

/** The same day one year earlier; 29 February becomes the 28th, never 1 March. */
export function yearBefore(d: Date): Date {
  const y = d.getFullYear() - 1;
  const lastDay = new Date(y, d.getMonth() + 1, 0).getDate();
  return new Date(y, d.getMonth(), Math.min(d.getDate(), lastDay), 12);
}

const compare = (current: string, previous: string): AnalyticsCompare => {
  const c = decimalToScaled(current);
  const p = decimalToScaled(previous);
  return { current, previous, changePct: pct(c - p, p < 0n ? -p : p) };
};

function monthsByCurrency(sql: Sql, now: Date, scope: Scope, currencyOf: ReadonlyMap<number, string>): Map<string, AnalyticsMonth[]> {
  const sums = new Map<string, Map<string, { sales: bigint; purchases: bigint }>>();
  for (const m of monthly(sql, now, scope)) {
    const cur = currencyOf.get(m.companyId) ?? "";
    const byMonth = sums.get(cur) ?? new Map<string, { sales: bigint; purchases: bigint }>();
    const t = byMonth.get(m.month) ?? { sales: 0n, purchases: 0n };
    t.sales += decimalToScaled(m.sales);
    t.purchases += decimalToScaled(m.purchases);
    byMonth.set(m.month, t);
    sums.set(cur, byMonth);
  }
  return new Map(
    [...sums].map(([cur, byMonth]) => [
      cur,
      [...byMonth]
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        .map(([month, t]) => ({ month, sales: formatScaled(t.sales), purchases: formatScaled(t.purchases), margin: formatScaled(t.sales - t.purchases) })),
    ]),
  );
}

interface TopRaw { currency: string; company_id: number; company_name: string; name: string; id: number | null; sales: string; previous: string }

/** Net value by the side of the entry: a sale adds, a return takes off. */
const NET = "CASE WHEN e.is_deemed_positive THEN -abs(e.amount) ELSE abs(e.amount) END";

/**
 * The biggest customers or items by net sales this year, best first, per currency.
 * Customers: what sales vouchers and credit notes post to Sales Accounts, by party, so the shares are of the same Sales figure.
 * Items: the value of the voucher's stock lines. A sale without stock lines (a service) has no item, so items need not add up to Sales.
 */
function top(sql: Sql, kind: "customers" | "items", scope: Scope, cur: Period, prev: Period, totals: ReadonlyMap<string, bigint>): Map<string, AnalyticsTop[]> {
  const source =
    kind === "customers"
      ? `SELECT v.company_id AS company_id, v.party_ledger AS name, v.date AS date, ${NET} AS net
           FROM voucher_ledger_entries e JOIN vouchers v ON v.id = e.voucher_id
           JOIN ledgers l ON l.company_id = e.company_id AND l.name = e.ledger_name
           JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
          WHERE v.party_ledger <> ''`
      : `SELECT v.company_id AS company_id, e.stock_item_name AS name, v.date AS date, ${NET} AS net
           FROM voucher_inventory_entries e JOIN vouchers v ON v.id = e.voucher_id
          WHERE e.stock_item_name <> ''`;
  const table = kind === "customers" ? "ledgers" : "stock_items";
  const rows = sql.all<TopRaw>(
    `WITH RECURSIVE tree(company_id, name) AS (
       SELECT id, 'Sales Accounts' FROM companies
       UNION
       SELECT g.company_id, g.name FROM ledger_groups g JOIN tree t ON g.company_id = t.company_id AND g.parent = t.name
     ),
     lines AS (${source}
        AND (@cid IS NULL OR v.company_id = @cid) AND v.is_cancelled = 0 AND v.is_optional = 0 AND ${isFamily("v", "Sales")}
        AND ((v.date >= @cs AND v.date <= @ce) OR (v.date >= @ps AND v.date <= @pe))),
     sums AS (
       SELECT company_id, name, SUM(CASE WHEN date >= @cs THEN net ELSE 0 END) AS sales, SUM(CASE WHEN date < @cs THEN net ELSE 0 END) AS previous
         FROM lines GROUP BY company_id, name
     ),
     ranked AS (
       SELECT s.*, c.name AS company_name, c.currency AS currency, row_number() OVER (PARTITION BY c.currency ORDER BY s.sales DESC, s.name, s.company_id) AS place
         FROM sums s JOIN companies c ON c.id = s.company_id WHERE s.sales > 0
     )
     SELECT currency, company_id, company_name, name, (SELECT x.id FROM ${table} x WHERE x.company_id = ranked.company_id AND x.name = ranked.name) AS id,
            CAST(sales AS TEXT) AS sales, CAST(previous AS TEXT) AS previous
       FROM ranked WHERE place <= ${TOP} ORDER BY currency, place`,
    { cid: scope === "all" ? null : scope, cs: cur.start, ce: cur.end, ps: prev.start, pe: prev.end },
  );
  const out = new Map<string, AnalyticsTop[]>();
  for (const r of rows) {
    const list = out.get(r.currency) ?? [];
    list.push({
      companyId: r.company_id, companyName: r.company_name, name: r.name, id: r.id, sales: formatScaled(BigInt(r.sales)), previous: formatScaled(BigInt(r.previous)),
      sharePct: pct(BigInt(r.sales), totals.get(r.currency) ?? 0n),
    });
    out.set(r.currency, list);
  }
  return out;
}

type Period = { start: string; end: string };

/**
 * The financial year so far per currency, against the same days of the year before: months, sales and purchases, the biggest customers and
 * items, and four ratios. All in exact integers. Margins use the profit and loss; receivable and payable are the overview's ledger balances.
 */
export function analytics(sql: Sql, p: ParsedReport, now: Date): AnalyticsResult {
  const fy = financialYear(now);
  const scope = p.company;
  const before = yearBefore(now);
  const sameDays = financialYear(before);
  const previousEnd = new Date(Number(fy.start.slice(0, 4)), 2, 31, 12);
  const previousFy = financialYear(previousEnd);
  const k = kpis(sql, now, scope);
  const kBefore = new Map(kpis(sql, before, scope).groups.map((g) => [g.currency, g.totals]));
  const currencyOf = new Map(sql.all<{ id: number; currency: string }>("SELECT id, currency FROM companies").map((c) => [c.id, c.currency]));
  const months = monthsByCurrency(sql, now, scope, currencyOf);
  const previousMonths = monthsByCurrency(sql, previousEnd, scope, currencyOf);
  const totals = new Map(k.groups.map((g) => [g.currency, decimalToScaled(g.totals?.sales ?? "0.00")]));
  const customers = top(sql, "customers", scope, fy, sameDays, totals);
  const items = top(sql, "items", scope, fy, sameDays, totals);
  const statements = new Map(profitLoss(sql, { ...p, kind: "profit-loss", dateFrom: fy.start, dateTo: fy.end }).statements.map((s) => [s.currency, s]));
  const groups: AnalyticsGroup[] = k.groups.map((g) => {
    const was = kBefore.get(g.currency);
    const st = statements.get(g.currency);
    const base = {
      currency: g.currency,
      months: months.get(g.currency) ?? [],
      previousMonths: previousMonths.get(g.currency) ?? [],
      sales: compare(g.totals?.sales ?? "0.00", was?.sales ?? "0.00"),
      purchases: compare(g.totals?.purchases ?? "0.00", was?.purchases ?? "0.00"),
      topCustomers: customers.get(g.currency) ?? [],
      topItems: items.get(g.currency) ?? [],
      stockIncluded: st !== undefined && st.stock !== null,
    };
    if (g.totals === null || st === undefined) {
      return { ...base, ratios: { grossMarginPct: null, netMarginPct: null, receivableOfSalesPct: null, payableOfPurchasesPct: null } };
    }
    const plSales = decimalToScaled(st.sections.find((s) => s.key === "sales")?.total ?? "0.00");
    return {
      ...base,
      ratios: {
        grossMarginPct: pct(decimalToScaled(st.grossProfit), plSales),
        netMarginPct: pct(decimalToScaled(st.netProfit), plSales),
        receivableOfSalesPct: pct(decimalToScaled(g.totals.receivable), decimalToScaled(g.totals.sales)),
        payableOfPurchasesPct: pct(decimalToScaled(g.totals.payable), decimalToScaled(g.totals.purchases)),
      },
    };
  });
  return { kind: "analytics", fy, previousFy, groups };
}
