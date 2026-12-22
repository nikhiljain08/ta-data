import type { Sql } from "./db";
import { decimalToScaled, formatScaled, parseScaledText } from "./money";
import { periodStock } from "./stock";
import { isNonPosting } from "./voucher-family";
import type { ParsedReport } from "./validate";
import type {
  BalanceSheetResult, BalanceSheetStatement, StockMissing, ProfitLossResult, ProfitLossSectionKey, ProfitLossStatement, StatementRow, StatementSection,
} from "./types";

const cid = (p: ParsedReport): number | null => (p.company === "all" ? null : p.company);
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sql1 = (s: string): string => `'${s.replace(/'/g, "''")}'`;

interface Company {
  id: number;
  name: string;
  currency: string;
}

function companiesIn(sql: Sql, p: ParsedReport): Company[] {
  return sql.all<Company>("SELECT id, name, currency FROM companies WHERE (@cid IS NULL OR id = @cid) ORDER BY currency, id", { cid: cid(p) });
}

/**
 * Group tree seeded from fixed (root, group) pairs, so it works even when Tally did not export the reserved groups, then extended
 * with the synced child groups. A group reachable from two roots (damaged data) is counted under one only, so no ledger is counted twice.
 */
function treeSql(seed: readonly (readonly [string, string])[]): string {
  const values = seed.map(([root, name]) => `(${sql1(root)}, ${sql1(name)})`).join(", ");
  return `seed(root, name) AS (VALUES ${values}),
    tree0(company_id, name, root) AS (
      SELECT c.id, s.name, s.root FROM companies c, seed s WHERE (@cid IS NULL OR c.id = @cid)
      UNION
      SELECT g.company_id, g.name, t.root FROM ledger_groups g JOIN tree0 t ON g.company_id = t.company_id AND g.parent = t.name
    ),
    tree(company_id, name, root) AS (SELECT company_id, name, MIN(root) FROM tree0 GROUP BY company_id, name)`;
}

/** Group chain from the section's root down to `group`, from the synced parents (the reserved ones are exported without a parent chain in some versions). */
function pathFinder(sql: Sql, p: ParsedReport): (companyId: number, root: string, group: string) => string[] {
  const parents = new Map<string, string>();
  for (const g of sql.all<{ company_id: number; name: string; parent: string | null }>(
    "SELECT company_id, name, parent FROM ledger_groups WHERE (@cid IS NULL OR company_id = @cid)", { cid: cid(p) })) {
    parents.set(`${g.company_id}\u0000${g.name}`, g.parent ?? "");
  }
  return (companyId, root, group) => {
    const path = [group];
    const seen = new Set(path);
    while (path[0] !== root) {
      const up = parents.get(`${companyId}\u0000${path[0]}`) ?? "";
      if (up === "" || seen.has(up)) break;
      path.unshift(up);
      seen.add(up);
    }
    if (path[0] !== root) path.unshift(root);
    return path;
  };
}

interface SectionSpec<K extends string> {
  key: K;
  label: string;
  /** The side the section's amounts are shown on: credit-positive (income, liabilities) or debit-positive (expense, assets). */
  side: "credit" | "debit";
  /** Group names that belong to this section, the first being the primary group itself. */
  groups: readonly string[];
}

interface Raw {
  company_id: number;
  root: string;
  grp: string;
  /** Credit-positive net, as text of a scaled integer. */
  cr: string;
}

/** Sum rows per currency and section; companies of one currency are added, currencies never. */
function build<K extends string>(
  companies: Company[], raw: Raw[], specs: readonly SectionSpec<K>[], pathOf: (companyId: number, root: string, group: string) => string[],
): Map<string, { companyIds: number[]; sections: StatementSection<K>[] }> {
  const currencyOf = new Map(companies.map((c) => [c.id, c.currency]));
  const out = new Map<string, { companyIds: number[]; sections: StatementSection<K>[] }>();
  for (const c of companies) {
    if (!out.has(c.currency)) out.set(c.currency, { companyIds: [], sections: [] });
    out.get(c.currency)!.companyIds.push(c.id);
  }
  for (const [currency, entry] of out) {
    entry.sections = specs.map((spec) => {
      const rows = new Map<string, { path: string[]; amount: bigint }>();
      for (const r of raw) {
        if (currencyOf.get(r.company_id) !== currency || r.root !== spec.groups[0]) continue;
        const net = parseScaledText(r.cr);
        const amount = spec.side === "credit" ? net : -net;
        const path = pathOf(r.company_id, r.root, r.grp);
        const key = path.join("\u0000");
        const row = rows.get(key) ?? { path, amount: 0n };
        row.amount += amount;
        rows.set(key, row);
      }
      const list: StatementRow[] = [...rows.values()]
        .sort((a, b) => cmp(a.path.join(">").toLowerCase(), b.path.join(">").toLowerCase()))
        .map((r) => ({ group: r.path[r.path.length - 1] as string, path: r.path, amount: formatScaled(r.amount) }));
      const total = [...rows.values()].reduce((t, r) => t + r.amount, 0n);
      return { key: spec.key, label: spec.label, total: formatScaled(total), rows: list };
    });
  }
  return out;
}

const PL_SPECS: readonly SectionSpec<ProfitLossSectionKey>[] = [
  { key: "sales", label: "Sales Accounts", side: "credit", groups: ["Sales Accounts"] },
  { key: "direct-income", label: "Direct Incomes", side: "credit", groups: ["Direct Incomes"] },
  { key: "purchases", label: "Purchase Accounts", side: "debit", groups: ["Purchase Accounts"] },
  { key: "direct-expense", label: "Direct Expenses", side: "debit", groups: ["Direct Expenses"] },
  { key: "indirect-income", label: "Indirect Incomes", side: "credit", groups: ["Indirect Incomes"] },
  { key: "indirect-expense", label: "Indirect Expenses", side: "debit", groups: ["Indirect Expenses"] },
];

const NON_ACCOUNTING = `NOT ${isNonPosting("v")}`;

/**
 * Profit and loss per currency. Each section is the net of the live voucher entries (not cancelled, not optional) dated in the period on
 * ledgers under that primary group, sub-groups rolled up, each ledger counted once. Income sections show credit positive, expense sections
 * debit positive. The few income and expense ledgers are found first and their entries read by index: most entries are on parties and banks.
 * Opening and closing stock are Tally's own values (`stock.ts`, D85). When one company of the statement has none, stock is left out of both
 * profits for all of them and the reason is given: half a stock figure would be worse than none.
 */
export function profitLoss(sql: Sql, p: ParsedReport): ProfitLossResult {
  const where = ["v.is_cancelled = 0", "v.is_optional = 0", NON_ACCOUNTING, "(@cid IS NULL OR e.company_id = @cid)"];
  const params: Record<string, unknown> = { cid: cid(p) };
  if (p.dateFrom !== null) {
    where.push("v.date >= @df");
    params["df"] = p.dateFrom;
  }
  if (p.dateTo !== null) {
    where.push("v.date <= @dt");
    params["dt"] = p.dateTo;
  }
  const raw = sql.all<Raw>(
    `WITH RECURSIVE ${treeSql(PL_SPECS.map((s) => [s.groups[0] as string, s.groups[0] as string] as const))}
     , pl AS MATERIALIZED (
       SELECT l.company_id AS company_id, l.name AS name, l.parent AS grp, t.root AS root
         FROM ledgers l JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
     )
     SELECT pl.company_id AS company_id, pl.root AS root, pl.grp AS grp,
            CAST(SUM(CASE WHEN e.is_deemed_positive THEN -abs(e.amount) ELSE abs(e.amount) END) AS TEXT) AS cr
       FROM pl CROSS JOIN voucher_ledger_entries e ON e.company_id = pl.company_id AND e.ledger_name = pl.name
       JOIN vouchers v ON v.id = e.voucher_id
      WHERE ${where.join(" AND ")}
      GROUP BY pl.company_id, pl.root, pl.grp`,
    params,
  );
  const companies = companiesIn(sql, p);
  const built = build(companies, raw, PL_SPECS, pathFinder(sql, p));
  const stocks = periodStock(sql, cid(p), p.dateFrom, p.dateTo);
  const statements: ProfitLossStatement[] = [...built.keys()].sort().map((currency) => {
    const b = built.get(currency)!;
    const t = (k: ProfitLossSectionKey): bigint => parseScaledSection(b.sections, k);
    const { stock, stockMissing } = stockOf(companies.filter((c) => c.currency === currency), stocks);
    const moved = stock === null ? 0n : stock.closing - stock.opening;
    const gross = t("sales") + t("direct-income") - t("purchases") - t("direct-expense") + moved;
    const net = gross + t("indirect-income") - t("indirect-expense");
    return { companyIds: b.companyIds, currency, sections: b.sections,
      stock: stock === null ? null : { opening: formatScaled(stock.opening), closing: formatScaled(stock.closing) }, stockMissing, grossProfit: formatScaled(gross), netProfit: formatScaled(net), netIsLoss: net < 0n };
  });
  const ex = sql.get<{ cancelled: number | null; optional: number | null }>(
    `SELECT SUM(v.is_cancelled = 1) AS cancelled, SUM(v.is_cancelled = 0 AND v.is_optional = 1) AS optional FROM vouchers v
      WHERE (@cid IS NULL OR v.company_id = @cid) AND ${NON_ACCOUNTING}${p.dateFrom !== null ? " AND v.date >= @df" : ""}${p.dateTo !== null ? " AND v.date <= @dt" : ""}`,
    params,
  );
  return { kind: "profit-loss", period: { from: p.dateFrom, to: p.dateTo }, statements, cancelledCount: ex?.cancelled ?? 0, optionalCount: ex?.optional ?? 0 };
}

/** The stock of one statement: every company's added up, or the reason there is none (the one that will not go away by itself first). */
function stockOf(companies: Company[], stocks: ReturnType<typeof periodStock>): { stock: { opening: bigint; closing: bigint } | null; stockMissing: ProfitLossStatement["stockMissing"] } {
  const sum = { opening: 0n, closing: 0n };
  const missing = new Map<StockMissing, string[]>();
  for (const c of companies) {
    const s = stocks.get(c.id) ?? "reading";
    if (typeof s === "string") missing.set(s, [...(missing.get(s) ?? []), c.name]);
    else {
      sum.opening += s.opening;
      sum.closing += s.closing;
    }
  }
  const reason = (["by-hand", "date", "reading"] as const).find((r) => missing.has(r));
  return reason === undefined ? { stock: sum, stockMissing: null } : { stock: null, stockMissing: { reason, companies: missing.get(reason) as string[] } };
}

/** A section total is formatted text; turn it back to scaled units without going through a float. */
function parseScaledSection(sections: StatementSection[], key: string): bigint {
  const s = sections.find((x) => x.key === key);
  return s === undefined ? 0n : decimalToScaled(s.total);
}

const A_CURRENT = ["Current Assets", "Bank Accounts", "Cash-in-Hand", "Sundry Debtors", "Stock-in-Hand", "Deposits (Asset)", "Loans & Advances (Asset)"] as const;
const L_CAPITAL = ["Capital Account", "Reserves & Surplus"] as const;
const L_LOANS = ["Loans (Liability)", "Secured Loans", "Unsecured Loans", "Bank OD A/c"] as const;
const L_CURRENT = ["Current Liabilities", "Duties & Taxes", "Provisions", "Sundry Creditors"] as const;

const BS_ASSETS: readonly SectionSpec<string>[] = [
  { key: "Fixed Assets", label: "Fixed Assets", side: "debit", groups: ["Fixed Assets"] },
  { key: "Investments", label: "Investments", side: "debit", groups: ["Investments"] },
  { key: "Current Assets", label: "Current Assets", side: "debit", groups: A_CURRENT },
  { key: "Misc. Expenses (ASSET)", label: "Misc. Expenses (ASSET)", side: "debit", groups: ["Misc. Expenses (ASSET)"] },
];
const BS_LIABILITIES: readonly SectionSpec<string>[] = [
  { key: "Capital Account", label: "Capital Account", side: "credit", groups: L_CAPITAL },
  { key: "Loans (Liability)", label: "Loans (Liability)", side: "credit", groups: L_LOANS },
  { key: "Current Liabilities", label: "Current Liabilities", side: "credit", groups: L_CURRENT },
  { key: "Branch / Divisions", label: "Branch / Divisions", side: "credit", groups: ["Branch / Divisions"] },
  { key: "Suspense A/c", label: "Suspense A/c", side: "credit", groups: ["Suspense A/c"] },
];

/**
 * Balance sheet from current ledger closing balances (no period). Tally exports a debit balance as negative, so an asset group's amount is
 * minus its net closing and a liability group's is its net closing: a group on the opposite side shows negative inside its own section.
 * Ledgers are grouped like the trial balance (own parent). Profit for the period is not carried into capital, so the difference line
 * is what is left; it is shown, never forced to zero.
 */
export function balanceSheet(sql: Sql, p: ParsedReport): BalanceSheetResult {
  const all = [...BS_ASSETS, ...BS_LIABILITIES];
  const seed = all.flatMap((s) => s.groups.map((g) => [s.groups[0] as string, g] as const));
  const raw = sql.all<Raw>(
    `WITH RECURSIVE ${treeSql(seed)}
     SELECT l.company_id AS company_id, t.root AS root, l.parent AS grp, CAST(SUM(l.closing_balance) AS TEXT) AS cr
       FROM ledgers l JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
      WHERE (@cid IS NULL OR l.company_id = @cid)
      GROUP BY l.company_id, t.root, l.parent`,
    { cid: cid(p) },
  );
  const companies = companiesIn(sql, p);
  const pathOf = pathFinder(sql, p);
  const assets = build(companies, raw, BS_ASSETS, pathOf);
  const liabilities = build(companies, raw, BS_LIABILITIES, pathOf);
  const statements: BalanceSheetStatement[] = [...assets.keys()].sort().map((currency) => {
    const a = assets.get(currency)!;
    const l = liabilities.get(currency)!;
    const sum = (s: StatementSection[]): bigint => s.reduce((t, x) => t + decimalToScaled(x.total), 0n);
    const ta = sum(a.sections);
    const tl = sum(l.sections);
    return {
      companyIds: a.companyIds, currency, assets: a.sections, liabilities: l.sections,
      totalAssets: formatScaled(ta), totalLiabilities: formatScaled(tl), difference: formatScaled(ta - tl), balanced: ta === tl,
    };
  });
  return { kind: "balance-sheet", statements };
}
