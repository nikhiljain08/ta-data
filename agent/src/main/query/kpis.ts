import { isFamily } from "./voucher-family";
import { formatScaled, parseScaledText, sumScaled } from "./money";
import type { Sql } from "./db";
import type { CompanyInfo, CompanyKpis, CurrencyGroup, KpiResult, KpiValues, Scope } from "./types";

/** Companies with data: an ok sync of anything but the company header row. */
export const DATA_RUN = "r.status = 'ok' AND r.entity <> 'companies'";

/**
 * How fresh company `c`'s figures are; null = no data ever. A poll that found nothing new only moves its checkpoint's time.
 * While something fails, the answer is the last good read of what fails: one good small read must not make old vouchers look new.
 */
export const LAST_SYNC = `(SELECT CASE WHEN max(r.finished_at) IS NULL THEN NULL ELSE coalesce(
       (SELECT min(k.updated_at) FROM sync_checkpoints k WHERE k.company_id = c.id AND k.entity <> 'companies'
          AND (SELECT f.status FROM sync_runs f WHERE f.company_id = c.id AND f.entity = k.entity ORDER BY f.id DESC LIMIT 1) = 'error'),
       max(max(r.finished_at), coalesce((SELECT max(k.updated_at) FROM sync_checkpoints k WHERE k.company_id = c.id AND k.entity <> 'companies'), ''))) END
  FROM sync_runs r WHERE r.company_id = c.id AND ${DATA_RUN})`;

export function listCompanies(sql: Sql): CompanyInfo[] {
  const rows = sql.all<{ id: number; guid: string; name: string; currency: string; books_from: string; last_sync_at: string | null; stock_synced_at: string | null }>(
    `SELECT c.id, c.guid, c.name, c.currency, c.books_from, c.stock_synced_at,
            ${LAST_SYNC} AS last_sync_at
       FROM companies c ORDER BY c.name COLLATE NOCASE, c.id`,
  );
  return rows.map((r) => ({ id: r.id, guid: r.guid, name: r.name, currency: r.currency, booksFrom: r.books_from, lastSyncAt: r.last_sync_at, hasData: r.last_sync_at !== null, stockSyncedAt: r.stock_synced_at }));
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** Financial year as the old org_kpis: 1 April to today, in the PC's local date. */
export function financialYear(now: Date): { label: string; start: string; end: string } {
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return { label: `FY ${y}-${pad((y + 1) % 100)}`, start: `${y}0401`, end: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` };
}

/**
 * Ported from the cloud function org_kpis (v2 migration 0010), SQLite flavour:
 *  - receivable/payable: ledgers under the Sundry Debtors / Sundry Creditors group trees. A ledger counts on its own side:
 *    Tally exports a debit balance as negative, so a debit-side (deemed positive) ledger counts -closing, otherwise closing; only a positive result counts.
 *    Opposite balances (an advance) count 0, they are not netted.
 *  - sales/purchases: voucher ledger entries on ledgers under Sales Accounts / Purchase Accounts, only in sales / purchase
 *    vouchers (voucher-family.ts), in the financial year, never cancelled or optional. abs(amount) and is_deemed_positive decide.
 *  - cash/bank (new): Cash-in-Hand and Bank Accounts trees, debit positive, so an overdraft lowers it.
 *  - stock value (new): sum of closing_value of stock items.
 * The root groups are seeded from a fixed list, so the trees work even if Tally did not export the reserved groups.
 * All sums stay integers inside SQLite and come back as text.
 */
const KPI_SQL = `
WITH RECURSIVE roots(name) AS (
  VALUES ('Sales Accounts'), ('Purchase Accounts'), ('Sundry Debtors'), ('Sundry Creditors'), ('Cash-in-Hand'), ('Bank Accounts')
),
tree(company_id, name, root) AS (
  SELECT c.id, r.name, r.name FROM companies c, roots r WHERE (@cid IS NULL OR c.id = @cid)
  UNION
  SELECT g.company_id, g.name, t.root FROM ledger_groups g JOIN tree t ON g.company_id = t.company_id AND g.parent = t.name
),
bal AS (
  SELECT l.company_id AS company_id,
         SUM(CASE WHEN t.root = 'Sundry Debtors' THEN CASE WHEN l.is_deemed_positive THEN max(-l.closing_balance, 0) ELSE max(l.closing_balance, 0) END END) AS receivable,
         SUM(CASE WHEN t.root = 'Sundry Creditors' THEN CASE WHEN l.is_deemed_positive THEN max(-l.closing_balance, 0) ELSE max(l.closing_balance, 0) END END) AS payable,
         SUM(CASE WHEN t.root IN ('Cash-in-Hand', 'Bank Accounts') THEN CASE WHEN l.is_deemed_positive THEN -l.closing_balance ELSE l.closing_balance END END) AS cash_bank
    FROM ledgers l JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
   WHERE t.root IN ('Sundry Debtors', 'Sundry Creditors', 'Cash-in-Hand', 'Bank Accounts')
   GROUP BY l.company_id
),
trade AS (
  SELECT e.company_id AS company_id,
         SUM(CASE WHEN t.root = 'Sales Accounts' AND ${isFamily("v", "Sales")}
                  THEN CASE WHEN e.is_deemed_positive THEN -abs(e.amount) ELSE abs(e.amount) END END) AS sales,
         SUM(CASE WHEN t.root = 'Purchase Accounts' AND ${isFamily("v", "Purchase")}
                  THEN CASE WHEN e.is_deemed_positive THEN abs(e.amount) ELSE -abs(e.amount) END END) AS purchases
    FROM voucher_ledger_entries e
    JOIN vouchers v ON v.id = e.voucher_id
    JOIN ledgers l ON l.company_id = e.company_id AND l.name = e.ledger_name
    JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
   WHERE v.is_cancelled = 0 AND v.is_optional = 0 AND v.date >= @fs AND v.date <= @fe
     AND t.root IN ('Sales Accounts', 'Purchase Accounts')
   GROUP BY e.company_id
)
SELECT c.id AS id, c.name AS name, c.currency AS currency,
       CAST(coalesce(trade.sales, 0) AS TEXT) AS sales,
       CAST(coalesce(trade.purchases, 0) AS TEXT) AS purchases,
       CAST(coalesce(bal.receivable, 0) AS TEXT) AS receivable,
       CAST(coalesce(bal.payable, 0) AS TEXT) AS payable,
       CAST(coalesce(bal.cash_bank, 0) AS TEXT) AS cash_bank,
       CAST(coalesce((SELECT SUM(s.closing_value) FROM stock_items s WHERE s.company_id = c.id), 0) AS TEXT) AS stock_value,
       c.stock_synced_at AS stock_synced_at,
       ${LAST_SYNC} AS last_sync_at
  FROM companies c
  LEFT JOIN bal ON bal.company_id = c.id
  LEFT JOIN trade ON trade.company_id = c.id
 WHERE (@cid IS NULL OR c.id = @cid)
 ORDER BY c.name COLLATE NOCASE, c.id`;

interface Raw {
  id: number; name: string; currency: string; sales: string; purchases: string; receivable: string; payable: string;
  cash_bank: string; stock_value: string; last_sync_at: string | null; stock_synced_at: string | null;
}

interface Scaled {
  sales: bigint; purchases: bigint; receivable: bigint; payable: bigint; cashBank: bigint; stockValue: bigint;
}
const scaled = (r: Raw): Scaled => ({
  sales: parseScaledText(r.sales), purchases: parseScaledText(r.purchases), receivable: parseScaledText(r.receivable),
  payable: parseScaledText(r.payable), cashBank: parseScaledText(r.cash_bank), stockValue: parseScaledText(r.stock_value),
});
const values = (s: Scaled): KpiValues => ({
  sales: formatScaled(s.sales), purchases: formatScaled(s.purchases), margin: formatScaled(s.sales - s.purchases),
  receivable: formatScaled(s.receivable), payable: formatScaled(s.payable), cashBank: formatScaled(s.cashBank), stockValue: formatScaled(s.stockValue),
});

export function kpis(sql: Sql, now: Date, scope: Scope): KpiResult {
  const fy = financialYear(now);
  const raw = sql.all<Raw>(KPI_SQL, { cid: scope === "all" ? null : scope, fs: fy.start, fe: fy.end });
  const companies: CompanyKpis[] = raw.map((r) => ({
    companyId: r.id, name: r.name, currency: r.currency, hasData: r.last_sync_at !== null, lastSyncAt: r.last_sync_at, stockSyncedAt: r.stock_synced_at, ...values(scaled(r)),
  }));
  // Roll-up: one group per currency. Amounts are added only inside a group, and only for companies that have synced.
  const byCurrency = new Map<string, Raw[]>();
  for (const r of raw) byCurrency.set(r.currency, [...(byCurrency.get(r.currency) ?? []), r]);
  const groups: CurrencyGroup[] = [...byCurrency.keys()].sort().map((currency) => {
    const members = byCurrency.get(currency) ?? [];
    const synced = members.filter((m) => m.last_sync_at !== null);
    const parts = synced.map(scaled);
    const total: Scaled = {
      sales: sumScaled(parts.map((p) => p.sales)), purchases: sumScaled(parts.map((p) => p.purchases)), receivable: sumScaled(parts.map((p) => p.receivable)),
      payable: sumScaled(parts.map((p) => p.payable)), cashBank: sumScaled(parts.map((p) => p.cashBank)), stockValue: sumScaled(parts.map((p) => p.stockValue)),
    };
    return { currency, companyIds: members.map((m) => m.id), syncedCompanyIds: synced.map((m) => m.id), stockSynced: members.every((m) => m.stock_synced_at !== null), totals: synced.length === 0 ? null : values(total) };
  });
  return { fy, companies, groups };
}
