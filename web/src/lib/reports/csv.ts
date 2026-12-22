import { toCsv, type Decimal } from "@/lib/csv";
import { tallyToIso } from "./period";
import type { BalanceSheetResult, OutstandingResult, ProfitLossResult, ProfitLossSectionKey, RegisterResult, ReportResult, ReportRow, StatementSection, TrialBalanceResult } from "./types";

const dec = (v: unknown): Decimal => ({ decimal: String(v ?? "0") });
const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const unsigned = (v: unknown): Decimal => ({ decimal: text(v).replace(/^-/, "") });

export function trialBalanceCsv(r: TrialBalanceResult): string {
  const rows: (string | number | Decimal | null)[][] = r.rows.map((x) => [x.companyName, x.currency, x.group, x.path.join(" > "), x.ledgerCount, dec(x.debit), dec(x.credit)]);
  for (const t of r.totals) {
    rows.push(["Total", t.currency, "", "", "", dec(t.debit), dec(t.credit)]);
    if (!t.balanced) rows.push(["Difference (debit - credit)", t.currency, "", "", "", dec(t.difference), ""]);
  }
  return toCsv(["Company", "Currency", "Group", "Group path", "Ledgers", "Debit", "Credit"], rows);
}

export function registerCsv(r: RegisterResult): string {
  const withTotal = r.kind !== "day-book";
  const head = ["Date", "Voucher no", "Type", "Party", "Narration", "Company", "Currency", "Amount", ...(withTotal ? ["Voucher total"] : [])];
  const rows: (string | Decimal)[][] = r.rows.map((x) => [
    tallyToIso(text(x["date"])), text(x["voucher_number"]), text(x["voucher_type"]), text(x["party_ledger"]), text(x["narration"]), text(x["company_name"]), text(x["currency"]),
    dec(x["amount"]), ...(withTotal ? [dec(x["voucher_total"])] : []),
  ]);
  for (const t of r.totals) {
    rows.push([`Total (${t.count} voucher${t.count === 1 ? "" : "s"})`, "", "", "", "", "", t.currency, dec(t.amount), ...(withTotal ? [dec(t.voucherTotal)] : [])]);
  }
  return toCsv(head, rows);
}

export function outstandingCsv(r: OutstandingResult): string {
  const rows: (string | Decimal)[][] = r.rows.map((x) => [
    text(x["name"]), text(x["parent"]), text(x["company_name"]), text(x["currency"]), unsigned(x["closing_balance"]), text(x["side"]), x["is_advance"] === true ? "Advance" : "Outstanding",
  ]);
  for (const t of r.totals) {
    rows.push(["Total outstanding", "", "", t.currency, dec(t.outstanding), "", ""]);
    rows.push(["Total advances", "", "", t.currency, dec(t.advances), "", ""]);
    rows.push(["Net", "", "", t.currency, dec(t.net), "", ""]);
  }
  return toCsv(["Party", "Group", "Company", "Currency", "Balance", "Side", "Kind"], rows);
}

const abs = (v: string): string => v.replace(/^-/, "");
const PL_SIDE: Record<ProfitLossSectionKey, string> = { sales: "Cr", "direct-income": "Cr", purchases: "Dr", "direct-expense": "Dr", "indirect-income": "Cr", "indirect-expense": "Dr" };

export function profitLossCsv(r: ProfitLossResult): string {
  const rows: (string | Decimal)[][] = [];
  for (const s of r.statements) {
    for (const sec of s.sections) {
      for (const x of sec.rows) rows.push([s.currency, sec.label, x.group, x.path.join(" > "), dec(x.amount), PL_SIDE[sec.key]]);
      rows.push([s.currency, sec.label, "Total", "", dec(sec.total), PL_SIDE[sec.key]]);
    }
    if (s.stock !== null) {
      rows.push([s.currency, "Opening stock", "Total", "", dec(s.stock.opening), "Dr"]);
      rows.push([s.currency, "Closing stock", "Total", "", dec(s.stock.closing), "Cr"]);
    } else rows.push([s.currency, "Stock not counted", "", "", "", ""]);
    const gross = s.grossProfit.startsWith("-");
    rows.push([s.currency, gross ? "Gross loss" : "Gross profit", "", "", dec(abs(s.grossProfit)), gross ? "Dr" : "Cr"]);
    rows.push([s.currency, s.netIsLoss ? "Net loss" : "Net profit", "", "", dec(abs(s.netProfit)), s.netIsLoss ? "Dr" : "Cr"]);
  }
  return toCsv(["Currency", "Section", "Group", "Group path", "Amount", "Side"], rows);
}

export function balanceSheetCsv(r: BalanceSheetResult): string {
  const rows: (string | Decimal)[][] = [];
  for (const s of r.statements) {
    const side = (list: StatementSection[], name: string, drcr: string, total: string) => {
      for (const sec of list) {
        for (const x of sec.rows) rows.push([s.currency, name, sec.label, x.group, x.path.join(" > "), dec(x.amount), drcr]);
        rows.push([s.currency, name, sec.label, "Total", "", dec(sec.total), drcr]);
      }
      rows.push([s.currency, name, `Total ${name.toLowerCase()}`, "", "", dec(total), drcr]);
    };
    side(s.assets, "Assets", "Dr", s.totalAssets);
    side(s.liabilities, "Liabilities", "Cr", s.totalLiabilities);
    if (!s.balanced) rows.push([s.currency, "Difference", "Assets less liabilities", "", "", dec(s.difference), ""]);
  }
  return toCsv(["Currency", "Side", "Section", "Group", "Group path", "Amount", "Dr/Cr"], rows);
}

export function reportCsv(r: ReportResult): string {
  switch (r.kind) {
    case "trial-balance":
      return trialBalanceCsv(r);
    case "outstanding":
      return outstandingCsv(r);
    case "profit-loss":
      return profitLossCsv(r);
    case "balance-sheet":
      return balanceSheetCsv(r);
    default:
      return registerCsv(r);
  }
}

const SCALE = 10_000n;
function scaled(v: unknown): bigint {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text(v));
  if (!m) throw new Error("bad amount");
  const frac = (m[3] ?? "").padEnd(4, "0").slice(0, 4);
  const n = BigInt(m[2] as string) * SCALE + BigInt(frac);
  return m[1] === "-" ? -n : n;
}
const key = (cur: unknown): string => text(cur);

function sumBy(rows: ReportRow[], col: string): Map<string, bigint> {
  const out = new Map<string, bigint>();
  for (const x of rows) out.set(key(x["currency"]), (out.get(key(x["currency"])) ?? 0n) + scaled(x[col]));
  return out;
}

/**
 * A guard for exports: the exact decimal sum of the rows being written must equal the totals the query layer returned for them.
 * A sync landing between page reads, or a cut-off list, makes this false and the export is refused instead of mislabelled.
 */
const sumRows = (sec: StatementSection): bigint => sec.rows.reduce((t, x) => t + scaled(x.amount), 0n);

export function totalsMatch(r: ReportResult): boolean {
  try {
    if (r.kind === "profit-loss") {
      return r.statements.every((s) => {
        if (!s.sections.every((sec) => sumRows(sec) === scaled(sec.total))) return false;
        const t = (k: ProfitLossSectionKey): bigint => scaled(s.sections.find((x) => x.key === k)?.total ?? "0");
        const gross = t("sales") + t("direct-income") - t("purchases") - t("direct-expense") + (s.stock === null ? 0n : scaled(s.stock.closing) - scaled(s.stock.opening));
        const net = gross + t("indirect-income") - t("indirect-expense");
        return gross === scaled(s.grossProfit) && net === scaled(s.netProfit) && s.netIsLoss === net < 0n;
      });
    }
    if (r.kind === "balance-sheet") {
      return r.statements.every((s) => {
        const all = [...s.assets, ...s.liabilities];
        if (!all.every((sec) => sumRows(sec) === scaled(sec.total))) return false;
        const ta = s.assets.reduce((t, x) => t + scaled(x.total), 0n);
        const tl = s.liabilities.reduce((t, x) => t + scaled(x.total), 0n);
        return ta === scaled(s.totalAssets) && tl === scaled(s.totalLiabilities) && ta - tl === scaled(s.difference) && s.balanced === (ta === tl);
      });
    }
    if (r.kind === "trial-balance") {
      const d = new Map<string, bigint>();
      const c = new Map<string, bigint>();
      for (const x of r.rows) {
        d.set(x.currency, (d.get(x.currency) ?? 0n) + scaled(x.debit));
        c.set(x.currency, (c.get(x.currency) ?? 0n) + scaled(x.credit));
      }
      return r.totals.length === new Set(r.rows.map((x) => x.currency)).size && r.totals.every((t) => (d.get(t.currency) ?? 0n) === scaled(t.debit) && (c.get(t.currency) ?? 0n) === scaled(t.credit));
    }
    if (r.kind === "outstanding") {
      const adv = new Map<string, bigint>();
      const pos = new Map<string, bigint>();
      const cnt = new Map<string, number>();
      for (const x of r.rows) {
        const b = scaled(x["balance"]);
        const cur = key(x["currency"]);
        cnt.set(cur, (cnt.get(cur) ?? 0) + 1);
        if (b >= 0n) pos.set(cur, (pos.get(cur) ?? 0n) + b);
        else adv.set(cur, (adv.get(cur) ?? 0n) - b);
      }
      return r.totals.every((t) => (pos.get(t.currency) ?? 0n) === scaled(t.outstanding) && (adv.get(t.currency) ?? 0n) === scaled(t.advances) && (cnt.get(t.currency) ?? 0) === t.count);
    }
    const amount = sumBy(r.rows, "amount");
    const vt = r.kind === "day-book" ? null : sumBy(r.rows, "voucher_total");
    const cnt = new Map<string, number>();
    for (const x of r.rows) cnt.set(key(x["currency"]), (cnt.get(key(x["currency"])) ?? 0) + 1);
    return (
      r.totals.length === cnt.size &&
      r.totals.every((t) => (amount.get(t.currency) ?? 0n) === scaled(t.amount) && (cnt.get(t.currency) ?? 0) === t.count && (vt === null || (vt.get(t.currency) ?? 0n) === scaled(t.voucherTotal)))
    );
  } catch {
    return false;
  }
}
