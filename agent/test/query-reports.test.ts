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
