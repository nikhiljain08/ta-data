import type { Sql } from "./db";
import { money } from "./money";
import { QueryInputError, type ParsedList } from "./validate";
import type { ListKind, ListResult, PoStatusFilter, Row, SortDir } from "./types";

interface ListSpec {
  /** FROM clause; the main table is `x`, its company is `c`. */
  from: string;
  /** Extra select columns. Money comes out as CAST(.. AS TEXT) and is formatted by name in `moneyCols`. */
  columns: string;
  moneyCols: readonly string[];
  boolCols: readonly string[];
  searchCols: readonly string[];
  /** Allow-listed sort keys -> SQL expression. Nothing from the request is ever put into SQL text. */
  sorts: Readonly<Record<string, { expr: string; text?: boolean }>>;
  defaultSort: string;
  defaultDir: SortDir;
  /** Per-row money expression summed per currency over the matching rows; null = the list has no meaningful total. */
  total: { expr: string; live: string } | null;
  dateCol?: string;
  /** The rows are grouped from vouchers, so picking the page's ids first would do the grouping twice. */
  grouped?: boolean;
}

const COMMON = "x.id AS id, x.company_id AS company_id, c.name AS company_name, c.currency AS currency";
const JOIN_CO = "JOIN companies c ON c.id = x.company_id";
const txt = (expr: string) => ({ expr, text: true });
const num = (expr: string) => ({ expr });

const VOUCHER_AMOUNT = "(SELECT coalesce(SUM(abs(e.amount)), 0) FROM voucher_ledger_entries e WHERE e.voucher_id = x.id AND e.is_deemed_positive = 1)";
const PO_AMOUNT = "(SELECT coalesce(SUM(i.amount), 0) FROM purchase_order_items i WHERE i.purchase_order_id = x.id)";
const PO_ORDERED = "(SELECT coalesce(SUM(i.quantity), 0) FROM purchase_order_items i WHERE i.purchase_order_id = x.id)";
// Item by item: one item billed twice over must not hide another that was never billed.
const PO_PENDING = "(SELECT coalesce(SUM(max(i.quantity - i.billed_qty, 0)), 0) FROM purchase_order_items i WHERE i.purchase_order_id = x.id)";
const PO_BILLED = "(SELECT coalesce(SUM(i.billed_qty), 0) FROM purchase_order_items i WHERE i.purchase_order_id = x.id)";
// A ledger's balance on its own side: positive = normal side, negative = the opposite side (an advance, an overdraft).
// Tally exports a debit balance as negative (checked on live TallyPrime 7, Plan 0), so a debit-side ledger is -closing.
export const LEDGER_BALANCE = "CASE WHEN x.is_deemed_positive THEN -x.closing_balance ELSE x.closing_balance END";


/**
 * A party "by usage": the party ledger on live (not cancelled, not optional) vouchers of one family.
 * The family is the built-in name and its invoice form, plus any custom voucher type whose parent is that family.
 * Orders, returns, receipts and payments do not make a customer or a supplier. One row per company and party name;
 * a party with no ledger row still lists (ledger_id and balance empty).
 */
function partySpec(family: "Sales" | "Purchase"): ListSpec {
  const names = `'${family.toLowerCase()}', '${family.toLowerCase()} invoice'`;
  const billed = "(SELECT coalesce(SUM(abs(e.amount)), 0) FROM voucher_ledger_entries e WHERE e.voucher_id = v.id AND e.is_deemed_positive = 1)";
  const balance = "CASE WHEN l.is_deemed_positive THEN -l.closing_balance ELSE l.closing_balance END";
  return {
    from: `(SELECT MIN(v.id) AS id, v.company_id AS company_id, v.party_ledger AS name, count(*) AS voucher_count, max(v.date) AS last_date, SUM(${billed}) AS billed
              FROM vouchers v
             WHERE v.is_cancelled = 0 AND v.is_optional = 0 AND v.party_ledger <> ''
               AND (lower(v.voucher_type) IN (${names})
                    OR v.voucher_type IN (SELECT t.name FROM voucher_types t WHERE t.company_id = v.company_id AND t.parent = '${family}'))
             GROUP BY v.company_id, v.party_ledger) x
            ${JOIN_CO}
            LEFT JOIN ledgers l ON l.id = coalesce(
              (SELECT e.id FROM ledgers e WHERE e.company_id = x.company_id AND e.name = x.name),
              (SELECT min(e.id) FROM ledgers e WHERE e.company_id = x.company_id AND e.name = x.name COLLATE NOCASE))`,
    columns: `x.name AS name, x.voucher_count AS voucher_count, x.last_date AS last_date, CAST(x.billed AS TEXT) AS billed,
      l.id AS ledger_id, l.parent AS parent, CAST(${balance} AS TEXT) AS balance, CAST(l.closing_balance AS TEXT) AS closing_balance, l.gstin AS gstin, l.state AS state`,
    moneyCols: ["billed", "balance", "closing_balance"],
    boolCols: [],
    searchCols: ["x.name", "l.gstin", "l.state"],
    sorts: { name: txt("x.name"), voucher_count: num("x.voucher_count"), last_date: txt("x.last_date"), billed: num("x.billed"), balance: num(balance) },
    defaultSort: "name",
    defaultDir: "asc",
    total: { expr: "x.billed", live: "1 = 1" },
    grouped: true,
  };
}

// Same rules as the website's status chip: fully billed = something billed and nothing left to bill.
const PO_FULLY_BILLED = `(${PO_BILLED} <> 0 AND ${PO_PENDING} <= 0)`;
const PO_STATUS_SQL: Readonly<Record<PoStatusFilter, string>> = {
  pending: `(x.is_cancelled = 0 AND x.is_optional = 0 AND NOT ${PO_FULLY_BILLED})`,
  billed: `(x.is_cancelled = 0 AND x.is_optional = 0 AND ${PO_FULLY_BILLED})`,
  cancelled: "x.is_cancelled = 1",
};

const SPECS: Readonly<Record<ListKind, ListSpec>> = {
  customers: partySpec("Sales"),
  suppliers: partySpec("Purchase"),
  ledgers: {
    from: `ledgers x ${JOIN_CO}`,
    columns: `x.name AS name, x.parent AS parent, CAST(x.opening_balance AS TEXT) AS opening_balance, CAST(x.closing_balance AS TEXT) AS closing_balance,
      CAST(${LEDGER_BALANCE} AS TEXT) AS balance, x.gstin AS gstin, x.pan AS pan, x.state AS state, x.mobile AS mobile, x.email AS email`,
    moneyCols: ["opening_balance", "closing_balance", "balance"],
    boolCols: [],
    searchCols: ["x.name", "x.parent", "x.gstin", "x.pan"],
    sorts: { name: txt("x.name"), parent: txt("x.parent"), balance: num(LEDGER_BALANCE), closing_balance: num("x.closing_balance"), opening_balance: num("x.opening_balance"), gstin: txt("x.gstin"), state: txt("x.state") },
    defaultSort: "name",
    defaultDir: "asc",
    total: null,
  },
  vouchers: {
    from: `vouchers x ${JOIN_CO}`,
    columns: `x.voucher_number AS voucher_number, x.voucher_type AS voucher_type, x.date AS date, x.party_ledger AS party_ledger, x.narration AS narration,
      CAST(${VOUCHER_AMOUNT} AS TEXT) AS amount, x.is_invoice AS is_invoice, x.is_cancelled AS is_cancelled, x.is_optional AS is_optional`,
    moneyCols: ["amount"],
    boolCols: ["is_invoice", "is_cancelled", "is_optional"],
    searchCols: ["x.voucher_number", "x.voucher_type", "x.party_ledger", "x.narration"],
    sorts: { date: num("x.date"), voucher_number: txt("x.voucher_number"), voucher_type: txt("x.voucher_type"), party_ledger: txt("x.party_ledger"), amount: num(VOUCHER_AMOUNT) },
    defaultSort: "date",
    defaultDir: "desc",
    total: { expr: VOUCHER_AMOUNT, live: "x.is_cancelled = 0 AND x.is_optional = 0" },
    dateCol: "x.date",
  },
  "stock-items": {
    from: `stock_items x ${JOIN_CO}`,
    columns: `x.name AS name, x.parent AS parent, x.category AS category, x.base_units AS base_units, x.hsn_code AS hsn_code,
      CAST(x.closing_balance AS TEXT) AS closing_balance, CAST(x.closing_rate AS TEXT) AS closing_rate, CAST(x.closing_value AS TEXT) AS closing_value,
      (c.stock_synced_at IS NOT NULL) AS stock_synced`,
    moneyCols: ["closing_balance", "closing_rate", "closing_value"],
    boolCols: ["stock_synced"],
    searchCols: ["x.name", "x.parent", "x.category", "x.hsn_code"],
    sorts: { name: txt("x.name"), parent: txt("x.parent"), closing_balance: num("x.closing_balance"), closing_rate: num("x.closing_rate"), closing_value: num("x.closing_value") },
    defaultSort: "name",
    defaultDir: "asc",
    total: { expr: "x.closing_value", live: "1 = 1" },
  },
  "purchase-orders": {
    from: `purchase_orders x ${JOIN_CO}`,
    columns: `x.voucher_number AS voucher_number, x.date AS date, x.party_ledger AS party_ledger, x.narration AS narration, x.order_due_date AS order_due_date,
      CAST(${PO_AMOUNT} AS TEXT) AS amount, CAST(${PO_ORDERED} AS TEXT) AS ordered_qty, CAST(${PO_BILLED} AS TEXT) AS billed_qty,
      CAST(${PO_PENDING} AS TEXT) AS pending_qty,
      (SELECT count(*) FROM purchase_order_items i WHERE i.purchase_order_id = x.id) AS item_count,
      x.is_cancelled AS is_cancelled, x.is_optional AS is_optional`,
    moneyCols: ["amount", "ordered_qty", "billed_qty", "pending_qty"],
    boolCols: ["is_cancelled", "is_optional"],
    searchCols: ["x.voucher_number", "x.party_ledger", "x.narration"],
    sorts: {
      date: num("x.date"), voucher_number: txt("x.voucher_number"), party_ledger: txt("x.party_ledger"), order_due_date: txt("x.order_due_date"),
      amount: num(PO_AMOUNT), pending_qty: num(PO_PENDING),
    },
    defaultSort: "date",
    defaultDir: "desc",
    total: { expr: PO_AMOUNT, live: "x.is_cancelled = 0 AND x.is_optional = 0" },
    dateCol: "x.date",
  },
};

/** Search text is data: LIKE wildcards and the escape character are escaped, so `%` finds a percent sign. */
const likePattern = (q: string): string => `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

export function sortKeys(kind: ListKind): string[] {
  return Object.keys(SPECS[kind].sorts);
}

/**
 * Offset paging over a total order: the chosen sort, then id. The same request always returns the same rows
 * in the same order; a sync that lands between two page requests can still shift rows between pages.
 */
export function list(sql: Sql, p: ParsedList): ListResult {
  const spec = SPECS[p.kind];
  const sortKey = p.sort ?? spec.defaultSort;
  const sort = Object.hasOwn(spec.sorts, sortKey) ? spec.sorts[sortKey] : undefined;
  if (sort === undefined) throw new QueryInputError(`cannot sort ${p.kind} by that column`);
  const dir: SortDir = p.dir ?? (p.sort === null ? spec.defaultDir : "asc");

  const where: string[] = [];
  const params: Record<string, unknown> = {};
  if (p.company !== "all") {
    where.push("x.company_id = @cid");
    params["cid"] = p.company;
  }
  if (p.q !== "") {
    where.push(`(${spec.searchCols.map((c) => `${c} LIKE @q ESCAPE '\\'`).join(" OR ")})`);
    params["q"] = likePattern(p.q);
  }
  if (p.voucherType !== null) {
    where.push("x.voucher_type = @vt");
    params["vt"] = p.voucherType;
  }
  if (p.poStatus !== null) where.push(PO_STATUS_SQL[p.poStatus]);
  if (p.parents !== null) {
    if (p.parents.length === 0) where.push("0 = 1");
    else {
      // Each given group plus every group below it in the same company's tree. UNION (not UNION ALL) drops repeats, so a cycle in bad data ends.
      const seeds = p.parents.map((_, i) => `SELECT @pa${i} AS name`).join(" UNION ");
      where.push(`(x.company_id, x.parent) IN (
        WITH RECURSIVE tree(company_id, name) AS (
          SELECT c2.id, s.name FROM companies c2, (${seeds}) s
          UNION
          SELECT g.company_id, g.name FROM ledger_groups g JOIN tree t ON g.company_id = t.company_id AND g.parent = t.name
        ) SELECT company_id, name FROM tree)`);
      p.parents.forEach((g, i) => (params[`pa${i}`] = g));
    }
  }
  if (spec.dateCol !== undefined) {
    if (p.dateFrom !== null) {
      where.push(`${spec.dateCol} >= @df`);
      params["df"] = p.dateFrom;
    }
    if (p.dateTo !== null) {
      where.push(`${spec.dateCol} <= @dt`);
      params["dt"] = p.dateTo;
    }
  }
  const w = where.length === 0 ? "" : `WHERE ${where.join(" AND ")}`;

  const total = (sql.get<{ n: number }>(`SELECT count(*) AS n FROM ${spec.from} ${w}`, params) ?? { n: 0 }).n;
  const order = `${sort.expr}${sort.text === true ? " COLLATE NOCASE" : ""} ${dir === "desc" ? "DESC" : "ASC"}, x.id ASC`;
  // The page's ids are picked first (an index walk where one fits), then the columns, some of them sub-selects, are read for those rows only.
  // Selecting everything in one pass computes them for every row an OFFSET skips: seconds on the last page of 100,000 rows.
  const raw = sql.all<Record<string, unknown>>(
    spec.grouped === true
      ? `SELECT ${COMMON}, ${spec.columns} FROM ${spec.from} ${w} ORDER BY ${order} LIMIT @limit OFFSET @offset`
      : `SELECT ${COMMON}, ${spec.columns} FROM ${spec.from}
      WHERE x.id IN (SELECT x.id FROM ${spec.from} ${w} ORDER BY ${order} LIMIT @limit OFFSET @offset) ORDER BY ${order}`,
    { ...params, limit: p.pageSize, offset: p.page * p.pageSize },
  );
  const rows: Row[] = raw.map((r) => {
    const row = { ...r } as Row;
    for (const k of spec.moneyCols) row[k] = money(r[k]);
    for (const k of spec.boolCols) row[k] = r[k] === 1;
    return row;
  });

  let totals: ListResult["totals"] = [];
  if (spec.total !== null && p.totals) {
    const t = sql.all<{ currency: string; amount: string }>(
      `SELECT c.currency AS currency, CAST(SUM(CASE WHEN ${spec.total.live} THEN ${spec.total.expr} ELSE 0 END) AS TEXT) AS amount
         FROM ${spec.from} ${w} GROUP BY c.currency ORDER BY c.currency`,
      params,
    );
    totals = t.map((x) => ({ currency: x.currency, amount: money(x.amount) }));
  }
  return { kind: p.kind, rows, total, page: p.page, pageSize: p.pageSize, totals, sortable: sortKeys(p.kind) };
}
