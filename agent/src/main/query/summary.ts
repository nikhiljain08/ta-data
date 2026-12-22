import { isFamily } from "./voucher-family";
import type { Sql } from "./db";
import { financialYear } from "./kpis";
import { money } from "./money";
import type { GroupSum, MonthlyRow, Scope } from "./types";

/**
 * Per ledger group: how many ledgers, and the sums of their balances on their own side (see LEDGER_BALANCE in lists.ts):
 * `credit` adds up the positive balances, `opposite` the negative ones (as positive numbers). The group name is the ledger's own parent,
 * so a ledger inside a nested group is counted under that nested group.
 */
export function groupSums(sql: Sql, scope: Scope): GroupSum[] {
  const norm = "CASE WHEN l.is_deemed_positive THEN -l.closing_balance ELSE l.closing_balance END";
  const rows = sql.all<{ company_id: number; parent: string; n: number; pos: string; neg: string; raw: string }>(
    `SELECT l.company_id AS company_id, l.parent AS parent, count(*) AS n,
            CAST(SUM(max(${norm}, 0)) AS TEXT) AS pos, CAST(SUM(max(-(${norm}), 0)) AS TEXT) AS neg, CAST(SUM(${norm}) AS TEXT) AS raw
       FROM ledgers l WHERE (@cid IS NULL OR l.company_id = @cid)
      GROUP BY l.company_id, l.parent ORDER BY l.company_id, l.parent`,
    { cid: scope === "all" ? null : scope },
  );
  return rows.map((r) => ({ companyId: r.company_id, group: r.parent, count: r.n, positive: money(r.pos), opposite: money(r.neg), net: money(r.raw) }));
}

/** Sales and purchases per month of the current financial year, by the same rule as the overview figures (kpis.ts). */
export function monthly(sql: Sql, now: Date, scope: Scope): MonthlyRow[] {
  const fy = financialYear(now);
  const rows = sql.all<{ company_id: number; month: string; sales: string; purchases: string }>(
    `WITH RECURSIVE roots(name) AS (VALUES ('Sales Accounts'), ('Purchase Accounts')),
     tree(company_id, name, root) AS (
       SELECT c.id, r.name, r.name FROM companies c, roots r WHERE (@cid IS NULL OR c.id = @cid)
       UNION
       SELECT g.company_id, g.name, t.root FROM ledger_groups g JOIN tree t ON g.company_id = t.company_id AND g.parent = t.name
     )
     SELECT e.company_id AS company_id, substr(v.date, 1, 6) AS month,
            CAST(coalesce(SUM(CASE WHEN t.root = 'Sales Accounts' AND ${isFamily("v", "Sales")}
                     THEN CASE WHEN e.is_deemed_positive THEN -abs(e.amount) ELSE abs(e.amount) END END), 0) AS TEXT) AS sales,
            CAST(coalesce(SUM(CASE WHEN t.root = 'Purchase Accounts' AND ${isFamily("v", "Purchase")}
                     THEN CASE WHEN e.is_deemed_positive THEN abs(e.amount) ELSE -abs(e.amount) END END), 0) AS TEXT) AS purchases
       FROM voucher_ledger_entries e
       JOIN vouchers v ON v.id = e.voucher_id
       JOIN ledgers l ON l.company_id = e.company_id AND l.name = e.ledger_name
       JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
      WHERE v.is_cancelled = 0 AND v.is_optional = 0 AND v.date >= @fs AND v.date <= @fe AND t.root IN ('Sales Accounts', 'Purchase Accounts')
      GROUP BY e.company_id, substr(v.date, 1, 6) ORDER BY month, company_id`,
    { cid: scope === "all" ? null : scope, fs: fy.start, fe: fy.end },
  );
  return rows.map((r) => ({ companyId: r.company_id, month: r.month, sales: money(r.sales), purchases: money(r.purchases) }));
}
