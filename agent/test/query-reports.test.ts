import { afterEach, describe, expect, it } from "vitest";
import { QueryInputError, openReader } from "../src/main/query";
import type { OutstandingResult, QueryApi, RegisterResult, ReportRequest, TrialBalanceResult } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: (QueryApi & { close(): void }) | undefined;
afterEach(() => {
  q?.close();
  q = undefined;
  fx?.close();
});
const open = () => {
  fx = seed();
  q = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
  return q;
};
const FY = { dateFrom: "20260401", dateTo: "20261219" };
const tb = (req: Omit<ReportRequest, "kind">) => open().report({ kind: "trial-balance", ...req }) as TrialBalanceResult;
const reg = (kind: "day-book" | "sales-register" | "purchase-register", req: Omit<ReportRequest, "kind">) => open().report({ kind, ...req }) as RegisterResult;
const out = (req: Omit<ReportRequest, "kind">) => open().report({ kind: "outstanding", ...req }) as OutstandingResult;
const nums = (rows: { voucher_number?: unknown }[]) => rows.map((r) => String(r.voucher_number));

describe("trial balance by group", () => {
  it("groups ledgers by their group, debit and credit from the closing balance sign (debit is negative in Tally)", () => {
    const r = tb({ company: fx_acme() });
    const by = Object.fromEntries(r.rows.map((x) => [x.group, x]));
    expect(by["Sundry Debtors"]).toMatchObject({ debit: "750.50", credit: "0.00", ledgerCount: 3, currency: "INR", companyName: "Acme Ltd" });
    expect(by["Retail Debtors"]).toMatchObject({ debit: "200.00", credit: "0.00", ledgerCount: 1 });
    expect(by["Sundry Creditors"]).toMatchObject({ debit: "0.00", credit: "700.25", ledgerCount: 2 });
    expect(by["Bank Accounts"]).toMatchObject({ debit: "4800.00", credit: "0.00", ledgerCount: 2 });
    expect(by["Sales Accounts"]).toMatchObject({ debit: "0.00", credit: "0.00" });
  });

  it("shows the group path from the group tree, falling back to the group name", () => {
    const r = tb({ company: fx_acme() });
    const by = Object.fromEntries(r.rows.map((x) => [x.group, x.path]));
    expect(by["Retail Debtors"]).toEqual(["Current Assets", "Sundry Debtors", "Retail Debtors"]);
    expect(by["Sundry Debtors"]).toEqual(["Current Assets", "Sundry Debtors"]);
    expect(by["Duties & Taxes"]).toEqual(["Duties & Taxes"]);
  });

  it("totals per currency are the exact sum of the rows, and an unbalanced book is flagged with its difference", () => {
    const r = tb({ company: fx_acme() });
    expect(r.totals).toEqual([{ currency: "INR", debit: "5750.50", credit: "700.25", difference: "5050.25", balanced: false }]);
  });

  it("all companies: one total per currency, USD never added to INR, never-synced company has no rows", () => {
    const r = tb({ company: "all" });
    expect(r.totals).toEqual([
      { currency: "INR", debit: "6050.50", credit: "700.25", difference: "5350.25", balanced: false },
      { currency: "USD", debit: "50.00", credit: "0.00", difference: "50.00", balanced: false },
    ]);
    expect(new Set(r.rows.map((x) => x.companyId))).toEqual(new Set([fx.ids.acme, fx.ids.beta, fx.ids.gamma]));
  });

  it("a book whose debits equal its credits is balanced with a zero difference", () => {
    const qq = open();
    fx.store.writeBatch({ company_guid: "g-beta", entity: "ledgers", max_alter_id: 11, records: [{ name: "B Cap", parent: "Capital Account", is_deemed_positive: false, closing_balance: "300", opening_balance: "0" }] as never });
    const r = qq.report({ kind: "trial-balance", company: fx.ids.beta }) as TrialBalanceResult;
    expect(r.totals).toEqual([{ currency: "INR", debit: "300.00", credit: "300.00", difference: "0.00", balanced: true }]);
  });

  it("sums are exact past 2^53 (BigInt, not floats)", () => {
    const qq = open();
    fx.store.writeBatch({ company_guid: "g-beta", entity: "ledgers", max_alter_id: 12, records: [
      { name: "Big1", parent: "Big", is_deemed_positive: true, closing_balance: "-900000000000.0001", opening_balance: "0" },
      { name: "Big2", parent: "Big", is_deemed_positive: true, closing_balance: "-900000000000.0001", opening_balance: "0" },
      { name: "Big3", parent: "Big", is_deemed_positive: true, closing_balance: "-900000000000.0001", opening_balance: "0" },
    ] as never });
    const r = qq.report({ kind: "trial-balance", company: fx.ids.beta }) as TrialBalanceResult;
    expect(r.rows.find((x) => x.group === "Big")!.debit).toBe("2700000000000.0003");
  });

  it("refuses dates and sides", () => {
    const qq = open();
    expect(() => qq.report({ kind: "trial-balance", company: "all", dateFrom: "20260101" })).toThrow(QueryInputError);
    expect(() => qq.report({ kind: "trial-balance", company: "all", side: "payable" })).toThrow(QueryInputError);
  });
});

function fx_acme(): number {
  open();
  return fx.ids.acme;
}

describe("day book", () => {
  it("every live voucher in date order, cancelled and optional ones left out and counted", () => {
    const r = reg("day-book", { company: fx_acme(), ...FY });
    expect(nums(r.rows)).toEqual(["S-1", "S-2", "SR-1", "P-1", "R-1"]);
    expect(r.rows[0]).toMatchObject({ voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", amount: "1180.00", company_name: "Acme Ltd", currency: "INR" });
    expect(r.total).toBe(5);
    expect(r.excluded).toEqual({ cancelled: 1, optional: 1 });
    expect(r.period).toEqual({ from: "20260401", to: "20261219" });
  });

  it("totals equal the sum of all matching rows, with a breakdown by voucher type", () => {
    const r = reg("day-book", { company: fx_acme(), ...FY });
    expect(r.totals).toEqual([{ currency: "INR", count: 5, amount: "3270.00" }]);
    expect(r.byType).toEqual([
      { currency: "INR", voucherType: "Purchase", count: 1, amount: "400.00" },
      { currency: "INR", voucherType: "Receipt", count: 1, amount: "1000.00" },
      { currency: "INR", voucherType: "Sales", count: 2, amount: "1770.00" },
      { currency: "INR", voucherType: "Sales Return", count: 1, amount: "100.00" },
    ]);
  });

  it("without dates it covers everything; dates are inclusive", () => {
    expect(reg("day-book", { company: fx_acme() }).total).toBe(7);
    expect(nums(reg("day-book", { company: fx.ids.acme, dateFrom: "20260510", dateTo: "20260620" }).rows)).toEqual(["S-1", "S-2"]);
    expect(nums(reg("day-book", { company: fx.ids.acme, dateTo: "20250110" }).rows)).toEqual(["S-OLD"]);
  });

  it("pages are stable and the totals cover every page, not just the shown one", () => {
    const a = reg("day-book", { company: fx_acme(), ...FY, pageSize: 2, page: 0 });
    const b = reg("day-book", { company: fx.ids.acme, ...FY, pageSize: 2, page: 1 });
    const c = reg("day-book", { company: fx.ids.acme, ...FY, pageSize: 2, page: 2 });
    expect([...nums(a.rows), ...nums(b.rows), ...nums(c.rows)]).toEqual(["S-1", "S-2", "SR-1", "P-1", "R-1"]);
    expect(c.rows).toHaveLength(1);
    for (const p of [a, b, c]) expect(p.totals).toEqual([{ currency: "INR", count: 5, amount: "3270.00" }]);
    expect(a.total).toBe(5);
  });

  it("all companies: one total per currency", () => {
    const r = reg("day-book", { company: "all", ...FY });
    expect(r.totals).toEqual([{ currency: "INR", count: 6, amount: "3470.00" }, { currency: "USD", count: 1, amount: "70.00" }]);
  });

  it("a company with no vouchers gives empty rows and no totals", () => {
    const r = reg("day-book", { company: fx_acme() });
    expect(r.total).toBeGreaterThan(0);
    const e = q!.report({ kind: "day-book", company: fx.ids.delta }) as RegisterResult;
    expect(e).toMatchObject({ rows: [], total: 0, totals: [], byType: [], excluded: { cancelled: 0, optional: 0 } });
  });
});

describe("sales and purchase registers", () => {
  it("sales register: Sales-type vouchers, net sales on Sales Accounts ledgers, returns subtract", () => {
    const r = reg("sales-register", { company: fx_acme(), ...FY });
    expect(nums(r.rows)).toEqual(["S-1", "S-2", "SR-1"]);
    expect(r.rows.map((x) => [x.amount, x.voucher_total])).toEqual([["1000.00", "1180.00"], ["500.00", "590.00"], ["-100.00", "-100.00"]]);
    expect(r.totals).toEqual([{ currency: "INR", count: 3, amount: "1400.00", voucherTotal: "1670.00" }]);
    expect(r.excluded).toEqual({ cancelled: 1, optional: 1 });
    expect(r.byType).toEqual([]);
  });

  it("the sales register total over the financial year equals the overview's sales figure", () => {
    const r = reg("sales-register", { company: fx_acme(), ...FY });
    const k = q!.kpis({ company: fx.ids.acme }).companies[0]!;
    expect(r.totals[0]!.amount).toBe(k.sales);
  });

  it("purchase register mirrors it on Purchase Accounts", () => {
    const r = reg("purchase-register", { company: fx_acme(), ...FY });
    expect(nums(r.rows)).toEqual(["P-1"]);
    expect(r.totals).toEqual([{ currency: "INR", count: 1, amount: "400.00", voucherTotal: "400.00" }]);
    expect(r.totals[0]!.amount).toBe(q!.kpis({ company: fx.ids.acme }).companies[0]!.purchases);
  });

  it("dates narrow it; old and future vouchers show only when asked for", () => {
    expect(nums(reg("sales-register", { company: fx_acme() }).rows)).toEqual(["S-OLD", "S-1", "S-2", "SR-1", "S-FUT"]);
    expect(nums(reg("sales-register", { company: fx.ids.acme, dateFrom: "20260601" }).rows)).toEqual(["S-2", "SR-1", "S-FUT"]);
  });

  it("all companies keeps currencies apart", () => {
    const r = reg("sales-register", { company: "all", ...FY });
    expect(r.totals).toEqual([
      { currency: "INR", count: 4, amount: "1600.00", voucherTotal: "1870.00" },
      { currency: "USD", count: 1, amount: "70.00", voucherTotal: "70.00" },
    ]);
  });

  it("paging keeps totals over the whole set", () => {
    const r = reg("sales-register", { company: fx_acme(), ...FY, pageSize: 1, page: 2 });
    expect(nums(r.rows)).toEqual(["SR-1"]);
    expect(r.totals[0]!.amount).toBe("1400.00");
    expect(r.total).toBe(3);
  });
});

describe("outstanding receivables and payables", () => {
  it("receivables: ledgers under Sundry Debtors (nested groups too) with a balance, largest first, advances last", () => {
    const r = out({ company: fx_acme(), side: "receivable" });
    expect(r.rows.map((x) => [x.name, x.balance])).toEqual([["Cust A", "1000.50"], ["Cust C", "300.00"], ["Cust B", "200.00"], ["Cust Adv", "-50.00"]]);
    expect(r.rows[0]).toMatchObject({ parent: "Sundry Debtors", company_name: "Acme Ltd", currency: "INR", closing_balance: "-1000.50", side: "Dr" });
    expect(r.rows[3]).toMatchObject({ side: "Dr", is_advance: true });
    expect(r.total).toBe(4);
  });

  it("totals: outstanding equals the overview's receivable, advances are listed apart and never netted into it", () => {
    const r = out({ company: fx_acme(), side: "receivable" });
    expect(r.totals).toEqual([{ currency: "INR", count: 4, outstanding: "1500.50", advances: "50.00", net: "1450.50" }]);
    expect(r.totals[0]!.outstanding).toBe(q!.kpis({ company: fx.ids.acme }).companies[0]!.receivable);
  });

  it("payables", () => {
    const r = out({ company: fx_acme(), side: "payable" });
    expect(r.rows.map((x) => [x.name, x.balance, x.side])).toEqual([["Supp A", "700.00", "Cr"], ["Supp B", "0.25", "Cr"]]);
    expect(r.totals).toEqual([{ currency: "INR", count: 2, outstanding: "700.25", advances: "0.00", net: "700.25" }]);
    expect(r.totals[0]!.outstanding).toBe(q!.kpis({ company: fx.ids.acme }).companies[0]!.payable);
  });

  it("zero-balance ledgers are not listed; all companies split by currency; paging keeps totals", () => {
    const qq = open();
    fx.store.writeBatch({ company_guid: "g-acme", entity: "ledgers", max_alter_id: 13, records: [{ name: "Zero Co", parent: "Sundry Debtors", is_deemed_positive: true, closing_balance: "0", opening_balance: "0" }] as never });
    const r = qq.report({ kind: "outstanding", company: "all", side: "receivable", pageSize: 2 }) as OutstandingResult;
    expect(r.rows.map((x) => x.name)).toEqual(["Cust A", "B Cust"]);
    expect(r.total).toBe(6);
    expect(r.totals).toEqual([
      { currency: "INR", count: 5, outstanding: "1800.50", advances: "50.00", net: "1750.50" },
      { currency: "USD", count: 1, outstanding: "50.00", advances: "0.00", net: "50.00" },
    ]);
  });

  it("defaults to receivables and refuses dates", () => {
    const qq = open();
    expect((qq.report({ kind: "outstanding", company: fx.ids.acme }) as OutstandingResult).side).toBe("receivable");
    expect(() => qq.report({ kind: "outstanding", company: "all", dateFrom: "20260101" })).toThrow(QueryInputError);
  });
});

describe("report request validation", () => {
  const bad = (req: unknown) => () => open().report(req as ReportRequest);
  it("rejects malformed requests with a safe message", () => {
    expect(bad(null)).toThrow(QueryInputError);
    expect(bad({ kind: "nope", company: "all" })).toThrow(/unknown report/);
    expect(bad({ kind: "day-book", company: 0 })).toThrow(QueryInputError);
    expect(bad({ kind: "day-book", company: "all", dateFrom: "2026-01-01" })).toThrow(/YYYYMMDD/);
    expect(bad({ kind: "day-book", company: "all", dateFrom: "20261201", dateTo: "20260101" })).toThrow(/before/);
    expect(bad({ kind: "day-book", company: "all", pageSize: 5000 })).toThrow(QueryInputError);
    expect(bad({ kind: "day-book", company: "all", page: -1 })).toThrow(QueryInputError);
    expect(bad({ kind: "outstanding", company: "all", side: "both" })).toThrow(/side/);
    expect(bad({ kind: "sales-register", company: "all", side: "payable" })).toThrow(QueryInputError);
  });
  it("hostile dates are data, not SQL", () => {
    expect(bad({ kind: "day-book", company: "all", dateFrom: "1; DROP TABLE vouchers" })).toThrow(QueryInputError);
  });
});

// ---- Profit & loss, balance sheet, analytics (statements) ----
import { yearBefore } from "../src/main/query/analytics";
import type { AnalyticsResult, BalanceSheetResult, ProfitLossResult } from "../src/main/query/types";

type Rec = never;
let alter = 100;
const put = (guid: string, entity: "ledger_groups" | "ledgers" | "vouchers", records: Record<string, unknown>[]) =>
  fx.store.writeBatch({ company_guid: guid, entity, records: records as Rec, max_alter_id: ++alter });
const grp = (name: string, parent: string) => ({ name, parent, guid: `grp-${name}`, alter_id: 1 });
const led = (name: string, parent: string, deemed: boolean, closing: string) => ({ name, parent, guid: `l-${name}`, alter_id: 2, is_deemed_positive: deemed, closing_balance: closing, opening_balance: "0" });
const vch = (no: string, type: string, date: string, legs: [string, boolean, string][], extra: Record<string, unknown> = {}) => ({
  voucher_number: no, voucher_type: type, guid: `v-${type}-${no}`, alter_id: 3, date, party_ledger: "", narration: "", is_invoice: true, is_cancelled: false, is_optional: false,
  ledger_entries: legs.map(([ledger_name, is_deemed_positive, amount]) => ({ ledger_name, is_deemed_positive, amount })), ...extra,
});
const pl = (req: Omit<ReportRequest, "kind">) => open().report({ kind: "profit-loss", ...req }) as ProfitLossResult;
const sec = (s: ProfitLossResult["statements"][number], key: string) => s.sections.find((x) => x.key === key)!;

describe("profit and loss", () => {
  it("sections from voucher entries in the period: returns reduce sales, cancelled/optional/out-of-period vouchers are left out", () => {
    const r = pl({ company: fx_acme(), ...FY });
    expect(r.statements).toHaveLength(1);
    const s = r.statements[0]!;
    expect(s).toMatchObject({ currency: "INR", companyIds: [fx.ids.acme], grossProfit: "1000.00", netProfit: "1000.00", netIsLoss: false });
    expect(s.sections.map((x) => x.key)).toEqual(["sales", "direct-income", "purchases", "direct-expense", "indirect-income", "indirect-expense"]);
    expect(sec(s, "sales")).toMatchObject({ label: "Sales Accounts", total: "1400.00", rows: [{ group: "Sales Accounts", path: ["Sales Accounts"], amount: "1400.00" }] });
    expect(sec(s, "purchases")).toMatchObject({ total: "400.00", rows: [{ group: "Purchase Accounts", amount: "400.00" }] });
    expect(sec(s, "direct-income")).toMatchObject({ total: "0.00", rows: [] });
    expect(r.cancelledCount).toBe(1);
    expect(r.optionalCount).toBe(1);
  });

  it("a ledger in a custom sub-group rolls up into its primary group and is counted once", () => {
    const qq = open();
    put("g-acme", "ledger_groups", [grp("Export Sales", "Sales Accounts"), grp("Deep Export", "Export Sales")]);
    put("g-acme", "ledgers", [led("Export Led", "Deep Export", false, "0")]);
    put("g-acme", "vouchers", [vch("X-1", "Sales", "20260801", [["Export Led", false, "250"]])]);
    const s = (qq.report({ kind: "profit-loss", company: fx.ids.acme, ...FY }) as ProfitLossResult).statements[0]!;
    expect(sec(s, "sales").total).toBe("1650.00");
    expect(sec(s, "sales").rows).toEqual([
      { group: "Sales Accounts", path: ["Sales Accounts"], amount: "1400.00" },
      { group: "Deep Export", path: ["Sales Accounts", "Export Sales", "Deep Export"], amount: "250.00" },
    ]);
    expect(s.grossProfit).toBe("1250.00");
  });

  it("direct and indirect items: gross profit and net profit are exact sums", () => {
    const qq = open();
    put("g-acme", "ledger_groups", [grp("Freight", "Direct Expenses")]);
    put("g-acme", "ledgers", [led("Freight In", "Freight", true, "-30.25"), led("Rent", "Indirect Expenses", true, "-100.10"), led("Interest", "Indirect Incomes", false, "5"), led("Comm", "Direct Incomes", false, "20")]);
    put("g-acme", "vouchers", [
      vch("J-1", "Journal", "20260901", [["Freight In", true, "-30.25"], ["Supp A", false, "30.25"]]),
      vch("J-2", "Journal", "20260902", [["Rent", true, "-100.10"], ["Supp A", false, "100.10"]]),
      vch("J-3", "Journal", "20260903", [["Cust A", true, "-5"], ["Interest", false, "5"]]),
      vch("J-4", "Journal", "20260904", [["Cust A", true, "-20"], ["Comm", false, "20"]]),
    ]);
    const s = (qq.report({ kind: "profit-loss", company: fx.ids.acme, ...FY }) as ProfitLossResult).statements[0]!;
    expect(sec(s, "direct-expense").total).toBe("30.25");
    expect(sec(s, "indirect-expense").total).toBe("100.10");
    expect(s.grossProfit).toBe("989.75");
    expect(s.netProfit).toBe("894.65");
  });

  it("two currencies give two statements; same-currency companies are added, a never-synced company adds zero", () => {
    const r = pl({ company: "all", ...FY });
    expect(r.statements.map((s) => [s.currency, s.companyIds.length, sec(s, "sales").total])).toEqual([["INR", 3, "1600.00"], ["USD", 1, "70.00"]]);
  });

  it("a loss is flagged and keeps its sign", () => {
    const qq = open();
    put("g-beta", "ledgers", [led("B Rent", "Indirect Expenses", true, "-500")]);
    put("g-beta", "vouchers", [vch("B-2", "Journal", "20260601", [["B Rent", true, "-500"], ["B Cust", false, "500"]])]);
    const s = (qq.report({ kind: "profit-loss", company: fx.ids.beta, ...FY }) as ProfitLossResult).statements[0]!;
    expect(s).toMatchObject({ grossProfit: "200.00", netProfit: "-300.00", netIsLoss: true });
  });

  it("a company with no vouchers in the period gives an empty statement with zeros", () => {
    const qq = open();
    const s = (qq.report({ kind: "profit-loss", company: fx.ids.delta, ...FY }) as ProfitLossResult).statements[0]!;
    expect(s).toMatchObject({ grossProfit: "0.00", netProfit: "0.00", netIsLoss: false });
    expect(s.sections.every((x) => x.total === "0.00" && x.rows.length === 0)).toBe(true);
    const e = (qq.report({ kind: "profit-loss", company: fx.ids.acme, dateFrom: "20300101", dateTo: "20300131" }) as ProfitLossResult).statements[0]!;
    expect(e.netProfit).toBe("0.00");
  });

  it("no dates means every voucher date", () => {
    expect(sec(pl({ company: fx_acme() }).statements[0]!, "sales").total).toBe("2732.00");
  });
});

const bs = (req: Omit<ReportRequest, "kind">) => open().report({ kind: "balance-sheet", ...req }) as BalanceSheetResult;
const bsec = (list: { key: string }[], key: string) => list.find((x) => x.key === key) as { key: string; total: string; rows: { group: string; path: string[]; amount: string }[] };

describe("balance sheet", () => {
  it("sections and totals from closing balances: assets debit-positive, liabilities credit-positive, reserved sub-groups under their primary group", () => {
    const s = bs({ company: fx_acme() }).statements[0]!;
    expect(s.currency).toBe("INR");
    const ca = bsec(s.assets, "Current Assets");
    expect(ca.total).toBe("5750.50");
    expect(ca.rows).toEqual([
      { group: "Bank Accounts", path: ["Current Assets", "Bank Accounts"], amount: "4800.00" },
      { group: "Sundry Debtors", path: ["Current Assets", "Sundry Debtors"], amount: "750.50" },
      { group: "Retail Debtors", path: ["Current Assets", "Sundry Debtors", "Retail Debtors"], amount: "200.00" },
    ]);
    expect(bsec(s.liabilities, "Current Liabilities")).toMatchObject({ total: "700.25", rows: [{ group: "Duties & Taxes", amount: "0.00" }, { group: "Sundry Creditors", amount: "700.25" }] });
    expect(s.assets.map((x) => x.key)).toEqual(["Fixed Assets", "Investments", "Current Assets", "Misc. Expenses (ASSET)"]);
    expect([s.totalAssets, s.totalLiabilities, s.difference, s.balanced]).toEqual(["5750.50", "700.25", "5050.25", false]);
  });

  it("a group on the opposite side shows negative inside its own section, not netted into another", () => {
    const qq = open();
    put("g-beta", "ledgers", [led("B Over", "Bank Accounts", false, "100"), led("B Cap", "Capital Account", false, "200")]);
    const s = (qq.report({ kind: "balance-sheet", company: fx.ids.beta }) as BalanceSheetResult).statements[0]!;
    expect(bsec(s.assets, "Current Assets").rows.find((r) => r.group === "Bank Accounts")!.amount).toBe("-100.00");
    expect(bsec(s.assets, "Current Assets").total).toBe("200.00");
    expect(bsec(s.liabilities, "Capital Account").total).toBe("200.00");
    expect([s.totalAssets, s.totalLiabilities, s.difference]).toEqual(["200.00", "200.00", "0.00"]);
    expect(s.balanced).toBe(true);
  });

  it("two currencies give two statements; all INR companies are added", () => {
    const r = bs({ company: "all" });
    expect(r.statements.map((s) => [s.currency, s.totalAssets])).toEqual([["INR", "6050.50"], ["USD", "50.00"]]);
  });

  it("refuses dates", () => {
    expect(() => open().report({ kind: "balance-sheet", company: "all", dateFrom: "20260101" })).toThrow(QueryInputError);
  });
});

describe("statements agree with the trial balance", () => {
  it("P&L section rows equal the trial balance group totals when ledger closings equal the period's entries", () => {
    const qq = open();
    put("g-delta", "ledger_groups", [grp("Freight2", "Direct Expenses")]);
    put("g-delta", "ledgers", [
      led("T Sales", "Sales Accounts", false, "300"), led("T Purch", "Purchase Accounts", true, "-120"), led("T Freight", "Freight2", true, "-15"),
      led("T Rent", "Indirect Expenses", true, "-50.5"), led("T Int", "Indirect Incomes", false, "10"), led("T Comm", "Direct Incomes", false, "7"), led("T Party", "Sundry Debtors", true, "0"),
    ]);
    put("g-delta", "vouchers", [
      vch("D-1", "Sales", "20260601", [["T Party", true, "-300"], ["T Sales", false, "300"]]),
      vch("D-2", "Purchase", "20260602", [["T Purch", true, "-120"], ["T Party", false, "120"]]),
      vch("D-3", "Journal", "20260603", [["T Freight", true, "-15"], ["T Party", false, "15"]]),
      vch("D-4", "Journal", "20260604", [["T Rent", true, "-50.5"], ["T Party", false, "50.5"]]),
      vch("D-5", "Journal", "20260605", [["T Party", true, "-17"], ["T Int", false, "10"], ["T Comm", false, "7"]]),
    ]);
    const s = (qq.report({ kind: "profit-loss", company: fx.ids.delta, ...FY }) as ProfitLossResult).statements[0]!;
    const t = (qq.report({ kind: "trial-balance", company: fx.ids.delta }) as TrialBalanceResult).rows;
    const credit = new Set(["sales", "direct-income", "indirect-income"]);
    let checked = 0;
    for (const section of s.sections) {
      for (const row of section.rows) {
        const tbRow = t.find((x) => x.group === row.group)!;
        expect(row.amount, row.group).toBe(credit.has(section.key) ? tbRow.credit : tbRow.debit);
        checked++;
      }
    }
    expect(checked).toBe(6);
    expect(s.netProfit).toBe("131.50");
  });
});

const an = (req: Omit<ReportRequest, "kind">) => open().report({ kind: "analytics", ...req }) as AnalyticsResult;

describe("analytics", () => {
  it("months are the financial year's monthly sales and purchases, per currency, and equal monthly()", () => {
    const qq = open();
    const r = qq.report({ kind: "analytics", company: fx.ids.acme }) as AnalyticsResult;
    expect(r.fy).toMatchObject({ label: "FY 2026-27", start: "20260401", end: "20261219" });
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0]!.months).toEqual([
      { month: "202605", sales: "1000.00", purchases: "0.00", margin: "1000.00" },
      { month: "202606", sales: "400.00", purchases: "0.00", margin: "400.00" },
      { month: "202608", sales: "0.00", purchases: "400.00", margin: "-400.00" },
    ]);
    const m = qq.monthly({ company: fx.ids.acme });
    expect(r.groups[0]!.months.map((x) => [x.month, x.sales, x.purchases])).toEqual(m.map((x) => [x.month, x.sales, x.purchases]));
  });

  it("ratios are exact percents with one decimal; receivable and payable come from the sundry ledgers", () => {
    const r = an({ company: fx_acme() });
    expect(r.groups[0]!.ratios).toEqual({ grossMarginPct: "71.4", netMarginPct: "71.4", receivableOfSalesPct: "107.2", payableOfPurchasesPct: "175.1" });
  });

  it("rounds half up and a zero denominator gives null", () => {
    const qq = open();
    put("g-beta", "ledgers", [led("B Misc", "Indirect Expenses", true, "-0.5")]);
    put("g-beta", "vouchers", [vch("B-9", "Journal", "20260701", [["B Misc", true, "-0.5"], ["B Cust", false, "0.5"]])]);
    const b = (qq.report({ kind: "analytics", company: fx.ids.beta }) as AnalyticsResult).groups[0]!.ratios;
    expect(b.netMarginPct).toBe("99.8");
    expect(b.grossMarginPct).toBe("100.0");
    expect(b.payableOfPurchasesPct).toBeNull();
    const d = (qq.report({ kind: "analytics", company: fx.ids.delta }) as AnalyticsResult).groups[0]!;
    expect(d.months).toEqual([]);
    expect(d.ratios).toEqual({ grossMarginPct: null, netMarginPct: null, receivableOfSalesPct: null, payableOfPurchasesPct: null });
  });

  it("compares with the same days last year, and lists the biggest customers and items", () => {
    const qq = open();
    put("g-acme", "ledgers", [led("Cust Z", "Sundry Debtors", true, "0")]);
    const sold = (no: string, date: string, amt: string, party: string, type = "Sales") => vch(no, type, date, [[party, type === "Sales", type === "Sales" ? `-${amt}` : amt], ["Sales Local", type !== "Sales", type === "Sales" ? amt : `-${amt}`]], {
      party_ledger: party, inventory_entries: [{ stock_item_name: "Widget", is_deemed_positive: type !== "Sales", quantity: "1", rate: amt, amount: amt, godown_name: "" }] });
    const old0 = (qq.report({ kind: "analytics", company: fx.ids.acme }) as AnalyticsResult).groups[0]!;
    put("g-acme", "vouchers", [
      sold("L-1", "20251001", "500", "Cust Z"), // same days last year
      sold("L-2", "20260115", "900", "Cust Z"), // last year, but later than today's date: in its months, not in the comparison
      sold("N-1", "20261001", "3000", "Cust Z"),
      sold("N-2", "20261002", "1000", "Cust Z", "Credit Note"),
    ]);
    const r = qq.report({ kind: "analytics", company: fx.ids.acme }) as AnalyticsResult;
    const g = r.groups[0]!;
    expect(r.previousFy).toEqual({ label: "FY 2025-26", start: "20250401", end: "20260331" });
    expect(Number(g.sales.current) - Number(old0.sales.current)).toBe(2000);
    expect(Number(g.sales.previous) - Number(old0.sales.previous)).toBe(500);
    expect(g.previousMonths.map((m) => m.month)).toEqual(expect.arrayContaining(["202510", "202601"]));
    expect(g.topCustomers[0]).toMatchObject({ name: "Cust Z", companyId: fx.ids.acme, sales: "2000.00", previous: "500.00" });
    expect(g.topCustomers[0]?.id).toBeGreaterThan(0);
    const widget = g.topItems.find((x) => x.name === "Widget")!;
    expect(Number(widget.sales) - Number(old0.topItems.find((x) => x.name === "Widget")?.sales ?? 0)).toBe(2000);
    expect(widget.previous).toBe("500.00");
  });

  it("nothing sold last year gives no percent, and the day before a leap day's year is the 28th", () => {
    const b = (open().report({ kind: "analytics", company: fx.ids.beta }) as AnalyticsResult).groups[0]!;
    expect(b.sales.changePct).toBeNull();
    const d = yearBefore(new Date(2028, 1, 29));
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 1, 28]);
  });

  it("a loss gives a negative percent", () => {
    const qq = open();
    put("g-beta", "ledgers", [led("B Rent", "Indirect Expenses", true, "-300")]);
    put("g-beta", "vouchers", [vch("B-8", "Journal", "20260701", [["B Rent", true, "-300"], ["B Cust", false, "300"]])]);
    expect((qq.report({ kind: "analytics", company: fx.ids.beta }) as AnalyticsResult).groups[0]!.ratios.netMarginPct).toBe("-50.0");
  });

  it("two currencies give two groups, never added", () => {
    const r = an({ company: "all" });
    expect(r.groups.map((g) => g.currency)).toEqual(["INR", "USD"]);
    expect(r.groups[0]!.months.find((x) => x.month === "202605")!.sales).toBe("1200.00");
    expect(r.groups[1]!.months).toEqual([{ month: "202605", sales: "70.00", purchases: "0.00", margin: "70.00" }]);
  });

  it("refuses dates", () => {
    expect(() => open().report({ kind: "analytics", company: "all", dateFrom: "20260101" })).toThrow(QueryInputError);
  });
});
