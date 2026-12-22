import type { Sql } from "./db";
import { isFamily, isNote } from "./voucher-family";
import { formatScaled, money, parseScaledText } from "./money";
import { analytics } from "./analytics";
import { balanceSheet, profitLoss } from "./statements";
import type { ParsedReport } from "./validate";
import type {
  OutstandingResult, OutstandingTotal, RegisterResult, RegisterTotal, ReportResult, Row, TrialBalanceResult, TrialBalanceRow, TrialBalanceTotal,
  VoucherTypeTotal,
} from "./types";

export function report(sql: Sql, p: ParsedReport, now: Date = new Date()): ReportResult {
  switch (p.kind) {
    case "profit-loss":
      return profitLoss(sql, p);
    case "balance-sheet":
      return balanceSheet(sql, p);
    case "analytics":
      return analytics(sql, p, now);
    case "trial-balance":
      return trialBalance(sql, p);
    case "outstanding":
      return outstanding(sql, p);
    default:
      return register(sql, p);
  }
}

const cid = (p: ParsedReport): number | null => (p.company === "all" ? null : p.company);
const lower = (s: string): string => s.toLowerCase();
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Trial balance by group. A group's figure is the net of its ledgers' closing balances (current balances as of the last sync).
 * Tally exports a debit balance as negative, so a negative net is a debit and a positive net a credit, whatever the ledger's nature.
 * A group is the ledger's own parent; there is no roll-up into parent groups, so nothing is counted twice.
 */
function trialBalance(sql: Sql, p: ParsedReport): TrialBalanceResult {
  const params = { cid: cid(p) };
  const raw = sql.all<{ company_id: number; company_name: string; currency: string; grp: string; n: number; net: string }>(
    `SELECT l.company_id AS company_id, c.name AS company_name, c.currency AS currency, coalesce(l.parent, '') AS grp, count(*) AS n,
            CAST(SUM(l.closing_balance) AS TEXT) AS net
       FROM ledgers l JOIN companies c ON c.id = l.company_id
      WHERE (@cid IS NULL OR l.company_id = @cid)
      GROUP BY l.company_id, coalesce(l.parent, '')`,
    params,
  );
  const tree = new Map<string, string>();
  for (const g of sql.all<{ company_id: number; name: string; parent: string | null }>(
    "SELECT company_id, name, parent FROM ledger_groups WHERE (@cid IS NULL OR company_id = @cid)", params)) {
    tree.set(`${g.company_id}\u0000${g.name}`, g.parent ?? "");
  }
  const pathOf = (companyId: number, group: string): string[] => {
    const path = [group];
    const seen = new Set(path);
    let up = tree.get(`${companyId}\u0000${group}`) ?? "";
    while (up !== "" && !seen.has(up)) {
      path.unshift(up);
      seen.add(up);
      up = tree.get(`${companyId}\u0000${up}`) ?? "";
    }
    return path;
  };
  const scaled = raw.map((r) => {
    const net = parseScaledText(r.net);
    const group = r.grp === "" ? "(no group)" : r.grp;
    return { r, group, debit: net < 0n ? -net : 0n, credit: net > 0n ? net : 0n, path: r.grp === "" ? [group] : pathOf(r.company_id, r.grp) };
  });
  scaled.sort((a, b) => cmp(a.r.currency, b.r.currency) || cmp(lower(a.r.company_name), lower(b.r.company_name)) || a.r.company_id - b.r.company_id || cmp(lower(a.path.join(">")), lower(b.path.join(">"))));
  const rows: TrialBalanceRow[] = scaled.map((s) => ({
    companyId: s.r.company_id, companyName: s.r.company_name, currency: s.r.currency, group: s.group, path: s.path, ledgerCount: s.r.n,
    debit: formatScaled(s.debit), credit: formatScaled(s.credit),
  }));
  const byCur = new Map<string, { debit: bigint; credit: bigint }>();
  for (const s of scaled) {
    const t = byCur.get(s.r.currency) ?? { debit: 0n, credit: 0n };
    t.debit += s.debit;
    t.credit += s.credit;
    byCur.set(s.r.currency, t);
  }
  const totals: TrialBalanceTotal[] = [...byCur.keys()].sort().map((currency) => {
    const t = byCur.get(currency)!;
    return { currency, debit: formatScaled(t.debit), credit: formatScaled(t.credit), difference: formatScaled(t.debit - t.credit), balanced: t.debit === t.credit };
  });
  return { kind: "trial-balance", rows, totals };
}

const VOUCHER_AMOUNT = "(SELECT coalesce(SUM(abs(e.amount)), 0) FROM voucher_ledger_entries e WHERE e.voucher_id = x.id AND e.is_deemed_positive = 1)";

/** Companies' group trees below one root group (the root itself included), the same walk the overview uses. */
const treeCte = (root: string): string =>
  `tree(company_id, name) AS (
     SELECT c.id, '${root}' FROM companies c WHERE (@cid IS NULL OR c.id = @cid)
     UNION
     SELECT g.company_id, g.name FROM ledger_groups g JOIN tree t ON g.company_id = t.company_id AND g.parent = t.name
   )`;

const REGISTERS = {
  "sales-register": { root: "Sales Accounts", family: "Sales", net: "CASE WHEN e.is_deemed_positive THEN -abs(e.amount) ELSE abs(e.amount) END" },
  "purchase-register": { root: "Purchase Accounts", family: "Purchase", net: "CASE WHEN e.is_deemed_positive THEN abs(e.amount) ELSE -abs(e.amount) END" },
} as const;

/**
 * Day book and the two registers share one shape: live vouchers (not cancelled, not optional) in an inclusive date range, oldest first.
 * Sales and purchase registers take the sales / purchase vouchers (voucher-family.ts) and value them like the overview's sales and
 * purchases (entries on ledgers under Sales Accounts / Purchase Accounts), so a register over the financial year equals that figure.
 * `voucher_total` is the voucher's debit-side total, negative when the sales or purchase value is, so a return reduces both columns.
 */
function register(sql: Sql, p: ParsedReport): RegisterResult {
  const kind = p.kind as RegisterResult["kind"];
  const spec = kind === "day-book" ? null : REGISTERS[kind];
  const where = ["x.is_cancelled = 0", "x.is_optional = 0"];
  const scope: string[] = ["(@cid IS NULL OR x.company_id = @cid)"];
  const params: Record<string, unknown> = { cid: cid(p) };
  if (p.dateFrom !== null) {
    scope.push("x.date >= @df");
    params["df"] = p.dateFrom;
  }
  if (p.dateTo !== null) {
    scope.push("x.date <= @dt");
    params["dt"] = p.dateTo;
  }
  if (spec !== null) {
    scope.push(isFamily("x", spec.family));
  }
  const net =
    spec === null
      ? VOUCHER_AMOUNT
      : `(SELECT coalesce(SUM(${spec.net}), 0) FROM voucher_ledger_entries e
           JOIN ledgers l ON l.company_id = e.company_id AND l.name = e.ledger_name
           JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent WHERE e.voucher_id = x.id)`;
  // A credit note for a discount or a rate difference may post nothing to sales: it is no line of the sales register.
  if (spec !== null) where.push(`(NOT ${isNote("x", spec.family)} OR ${net} <> 0)`);
  const base = `WITH RECURSIVE ${spec === null ? "tree(company_id, name) AS (SELECT 0, '')," : `${treeCte(spec.root)},`}
    reg AS (
      SELECT x.id AS id, x.company_id AS company_id, c.name AS company_name, c.currency AS currency, x.voucher_number AS voucher_number,
             x.voucher_type AS voucher_type, x.date AS date, x.party_ledger AS party_ledger, x.narration AS narration,
             ${VOUCHER_AMOUNT} AS vt, ${net} AS amount
        FROM vouchers x JOIN companies c ON c.id = x.company_id
       WHERE ${[...scope, ...where].join(" AND ")}
    )`;

  const total = (sql.get<{ n: number }>(`${base} SELECT count(*) AS n FROM reg`, params) ?? { n: 0 }).n;
  const raw = sql.all<Record<string, unknown>>(
    `${base} SELECT id, company_id, company_name, currency, voucher_number, voucher_type, date, party_ledger, narration,
            CAST(amount AS TEXT) AS amount, CAST(CASE WHEN amount < 0 THEN -vt ELSE vt END AS TEXT) AS voucher_total
       FROM reg ORDER BY date ASC, voucher_number ASC, id ASC LIMIT @limit OFFSET @offset`,
    { ...params, limit: p.pageSize, offset: p.page * p.pageSize },
  );
  const rows: Row[] = raw.map((r) => {
    const row = { ...r } as Row;
    row["amount"] = money(r["amount"]);
    if (spec === null) delete row["voucher_total"];
    else row["voucher_total"] = money(r["voucher_total"]);
    return row;
  });
  const totals: RegisterTotal[] = sql
    .all<{ currency: string; n: number; amount: string; vt: string }>(
      `${base} SELECT currency, count(*) AS n, CAST(SUM(amount) AS TEXT) AS amount, CAST(SUM(CASE WHEN amount < 0 THEN -vt ELSE vt END) AS TEXT) AS vt
         FROM reg GROUP BY currency ORDER BY currency`,
      params,
    )
    .map((t) => ({ currency: t.currency, count: t.n, amount: money(t.amount), ...(spec === null ? {} : { voucherTotal: money(t.vt) }) }));
  const byType: VoucherTypeTotal[] =
    spec !== null
      ? []
      : sql
          .all<{ currency: string; voucher_type: string; n: number; amount: string }>(
            `${base} SELECT currency, voucher_type, count(*) AS n, CAST(SUM(amount) AS TEXT) AS amount
               FROM reg GROUP BY currency, voucher_type ORDER BY currency, voucher_type COLLATE NOCASE`,
            params,
          )
          .map((t) => ({ currency: t.currency, voucherType: t.voucher_type, count: t.n, amount: money(t.amount) }));
  const ex = sql.get<{ cancelled: number | null; optional: number | null }>(
    `SELECT SUM(x.is_cancelled = 1) AS cancelled, SUM(x.is_cancelled = 0 AND x.is_optional = 1) AS optional FROM vouchers x WHERE ${scope.join(" AND ")}`,
    params,
  );
  return {
    kind, rows, total, page: p.page, pageSize: p.pageSize, period: { from: p.dateFrom, to: p.dateTo }, totals, byType,
    excluded: { cancelled: ex?.cancelled ?? 0, optional: ex?.optional ?? 0 },
  };
}

/**
 * Outstanding by party: ledgers under Sundry Debtors (receivable) or Sundry Creditors (payable), current closing balances only.
 * Same side rule as the overview: a balance on the ledger's normal side is outstanding, one on the opposite side is an advance,
 * listed (negative) but kept apart from `outstanding` so the total equals the overview's figure. The data has no bill dates, so no ageing.
 */
function outstanding(sql: Sql, p: ParsedReport): OutstandingResult {
  const root = p.side === "receivable" ? "Sundry Debtors" : "Sundry Creditors";
  const bal = "CASE WHEN l.is_deemed_positive THEN -l.closing_balance ELSE l.closing_balance END";
  const base = `WITH RECURSIVE ${treeCte(root)},
    out AS (
      SELECT l.id AS id, l.company_id AS company_id, c.name AS company_name, c.currency AS currency, l.name AS name, l.parent AS parent,
             l.closing_balance AS closing, ${bal} AS bal, l.gstin AS gstin, l.mobile AS mobile
        FROM ledgers l JOIN companies c ON c.id = l.company_id JOIN tree t ON t.company_id = l.company_id AND t.name = l.parent
       WHERE ${bal} <> 0
    )`;
  const params = { cid: cid(p) };
  const total = (sql.get<{ n: number }>(`${base} SELECT count(*) AS n FROM out`, params) ?? { n: 0 }).n;
  const raw = sql.all<Record<string, unknown>>(
    `${base} SELECT id, company_id, company_name, currency, name, parent, CAST(closing AS TEXT) AS closing_balance, CAST(bal AS TEXT) AS balance, gstin, mobile
       FROM out ORDER BY currency, bal DESC, name COLLATE NOCASE, id LIMIT @limit OFFSET @offset`,
    { ...params, limit: p.pageSize, offset: p.page * p.pageSize },
  );
  const rows: Row[] = raw.map((r) => {
    const closing = parseScaledText(r["closing_balance"]);
    const balance = parseScaledText(r["balance"]);
    return { ...r, closing_balance: formatScaled(closing), balance: formatScaled(balance), side: closing < 0n ? "Dr" : "Cr", is_advance: balance < 0n } as Row;
  });
  const totals: OutstandingTotal[] = sql
    .all<{ currency: string; n: number; pos: string; neg: string; net: string }>(
      `${base} SELECT currency, count(*) AS n, CAST(SUM(max(bal, 0)) AS TEXT) AS pos, CAST(SUM(max(-bal, 0)) AS TEXT) AS neg, CAST(SUM(bal) AS TEXT) AS net
         FROM out GROUP BY currency ORDER BY currency`,
      params,
    )
    .map((t) => ({ currency: t.currency, count: t.n, outstanding: money(t.pos), advances: money(t.neg), net: money(t.net) }));
  return { kind: "outstanding", side: p.side, rows, total, page: p.page, pageSize: p.pageSize, totals };
}
