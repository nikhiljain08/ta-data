import { describe, expect, it } from "vitest";
import { REPORTS, reportBySlug } from "@/lib/reports/catalog";
import { resolvePeriod, tallyToIso, isoToTally } from "@/lib/reports/period";
import { reportQuery, reportApiUrl } from "@/lib/reports/params";
import { outstandingCsv, registerCsv, totalsMatch, trialBalanceCsv } from "@/lib/reports/csv";
import type { OutstandingResult, RegisterResult, TrialBalanceResult } from "@/lib/reports/types";

const now = new Date(2026, 11, 22); // 22 Dec 2026 local

describe("catalog", () => {
  it("lists the seven reports with unique slugs and a definition each", () => {
    expect(REPORTS.map((r) => r.slug)).toEqual(["trial-balance", "day-book", "sales-register", "purchase-register", "outstanding", "profit-loss", "balance-sheet"]);
    for (const r of REPORTS) {
      expect(r.title.length).toBeGreaterThan(3);
      expect(r.definition.length).toBeGreaterThan(20);
    }
    expect(reportBySlug("day-book")?.title).toBe("Day book");
    expect(reportBySlug("nope")).toBeUndefined();
    expect(reportBySlug("__proto__")).toBeUndefined();
  });
  it("only the date-based reports take a period", () => {
    expect(REPORTS.filter((r) => r.hasPeriod).map((r) => r.slug)).toEqual(["day-book", "sales-register", "purchase-register", "profit-loss"]);
  });
});

describe("period", () => {
  it("defaults to the current financial year (1 Apr to 31 Mar)", () => {
    expect(resolvePeriod({}, now)).toMatchObject({ key: "fy", from: "20260401", to: "20270331", label: "FY 2026-27" });
  });
  it("before April the year started the previous calendar year", () => {
    expect(resolvePeriod({}, new Date(2027, 1, 3))).toMatchObject({ from: "20260401", to: "20270331" });
  });
  it("last financial year, this month, all time", () => {
    expect(resolvePeriod({ period: "last-fy" }, now)).toMatchObject({ from: "20250401", to: "20260331", label: "FY 2025-26" });
    expect(resolvePeriod({ period: "month" }, now)).toMatchObject({ from: "20261201", to: "20261231", label: "December 2026" });
    expect(resolvePeriod({ period: "month" }, new Date(2028, 1, 10))).toMatchObject({ from: "20280201", to: "20280229" });
    expect(resolvePeriod({ period: "all" }, now)).toMatchObject({ key: "all", from: null, to: null, label: "All dates" });
  });
  it("custom takes YYYYMMDD from the URL, either end may be open", () => {
    expect(resolvePeriod({ period: "custom", from: "20260501", to: "20260630" }, now)).toMatchObject({ key: "custom", from: "20260501", to: "20260630" });
    expect(resolvePeriod({ period: "custom", from: "20260501" }, now)).toMatchObject({ from: "20260501", to: null, label: "From 01 May 2026" });
    expect(resolvePeriod({ period: "custom", from: "20260501", to: "20260630" }, now).label).toBe("01 May 2026 to 30 Jun 2026");
  });
  it("bad custom dates are flagged, not sent", () => {
    expect(resolvePeriod({ period: "custom", from: "20260631" }, now).error).toMatch(/date/i);
    expect(resolvePeriod({ period: "custom", from: "2026" }, now).error).toMatch(/date/i);
    expect(resolvePeriod({ period: "custom", from: "20260701", to: "20260601" }, now).error).toMatch(/before/i);
  });
  it("an unknown period falls back to the financial year", () => {
    expect(resolvePeriod({ period: "weird" }, now).key).toBe("fy");
  });
  it("converts between input dates and Tally dates", () => {
    expect(tallyToIso("20260501")).toBe("2026-05-01");
    expect(isoToTally("2026-05-01")).toBe("20260501");
    expect(isoToTally("")).toBeNull();
    expect(isoToTally("nope")).toBeNull();
    expect(tallyToIso(null)).toBe("");
  });
});

describe("request building", () => {
  it("builds the data URL with company name, dates, page and side", () => {
    const p = resolvePeriod({}, now);
    expect(reportApiUrl("day-book", { company: "Acme Ltd", period: p, page: 2 })).toBe("/api/data/reports/day-book?company=Acme+Ltd&from=20260401&to=20270331&page=2");
    expect(reportApiUrl("outstanding", { company: null, period: p, side: "payable" })).toBe("/api/data/reports/outstanding?side=payable");
    expect(reportApiUrl("trial-balance", { company: null, period: p })).toBe("/api/data/reports/trial-balance");
    expect(reportApiUrl("sales-register", { company: "A&B", period: resolvePeriod({ period: "all" }, now), format: "csv" })).toBe("/api/data/reports/sales-register?company=A%26B&format=csv");
  });
  it("the agent request carries only what the report takes", () => {
    const p = resolvePeriod({}, now);
    expect(reportQuery("trial-balance", { scope: 3, period: p, page: 1, side: "payable" })).toEqual({ kind: "trial-balance", company: 3 });
    expect(reportQuery("day-book", { scope: "all", period: p, page: 1 })).toEqual({ kind: "day-book", company: "all", dateFrom: "20260401", dateTo: "20270331", page: 1, pageSize: 50 });
    expect(reportQuery("outstanding", { scope: 3, period: p, side: "payable" })).toEqual({ kind: "outstanding", company: 3, side: "payable", page: 0, pageSize: 50 });
    expect(reportQuery("sales-register", { scope: 3, period: resolvePeriod({ period: "all" }, now), pageSize: 200 })).toEqual({ kind: "sales-register", company: 3, page: 0, pageSize: 200 });
  });
});

const tb: TrialBalanceResult = {
  kind: "trial-balance",
  rows: [
    { companyId: 1, companyName: "Acme Ltd", currency: "INR", group: "Sundry Debtors", path: ["Current Assets", "Sundry Debtors"], ledgerCount: 3, debit: "750.50", credit: "0.00" },
    { companyId: 1, companyName: "Acme Ltd", currency: "INR", group: "Sundry Creditors", path: ["Current Liabilities", "Sundry Creditors"], ledgerCount: 2, debit: "0.00", credit: "700.25" },
  ],
  totals: [{ currency: "INR", debit: "750.50", credit: "700.25", difference: "50.25", balanced: false }],
};

describe("CSV", () => {
  it("trial balance: plain decimals, a total row per currency, and the difference when unbalanced", () => {
    const csv = trialBalanceCsv(tb);
    const lines = csv.replace("\uFEFF", "").trim().split("\r\n");
    expect(lines[0]).toBe("Company,Currency,Group,Group path,Ledgers,Debit,Credit");
    expect(lines[1]).toBe("Acme Ltd,INR,Sundry Debtors,Current Assets > Sundry Debtors,3,750.50,0.00");
    expect(lines).toContain("Total,INR,,,,750.50,700.25");
    expect(lines).toContain("Difference (debit - credit),INR,,,,50.25,");
  });

  const reg: RegisterResult = {
    kind: "sales-register",
    rows: [
      { id: 1, company_id: 1, company_name: "Acme Ltd", currency: "INR", voucher_number: "S-1", voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", narration: "n, 1", amount: "1000.00", voucher_total: "1180.00" },
      { id: 2, company_id: 1, company_name: "Acme Ltd", currency: "INR", voucher_number: "SR-1", voucher_type: "Sales Return", date: "20260625", party_ledger: "Cust A", narration: "", amount: "-100.00", voucher_total: "-100.00" },
    ],
    total: 2, page: 0, pageSize: 50, period: { from: "20260401", to: "20270331" },
    totals: [{ currency: "INR", count: 2, amount: "900.00", voucherTotal: "1080.00" }], byType: [], excluded: { cancelled: 0, optional: 0 },
  };
  it("register: ISO dates, quoted text, totals row, and a voucher-total column only for registers", () => {
    const lines = registerCsv(reg).replace("\uFEFF", "").trim().split("\r\n");
    expect(lines[0]).toBe("Date,Voucher no,Type,Party,Narration,Company,Currency,Amount,Voucher total");
    expect(lines[1]).toBe('2026-05-10,S-1,Sales,Cust A,"n, 1",Acme Ltd,INR,1000.00,1180.00');
    expect(lines[3]).toBe("Total (2 vouchers),,,,,,INR,900.00,1080.00");
    const day = registerCsv({ ...reg, kind: "day-book", rows: reg.rows.map(({ voucher_total: _v, ...r }) => r), totals: [{ currency: "INR", count: 2, amount: "900.00" }] }).replace("\uFEFF", "").trim().split("\r\n");
    expect(day[0]).toBe("Date,Voucher no,Type,Party,Narration,Company,Currency,Amount");
    expect(day[3]).toBe("Total (2 vouchers),,,,,,INR,900.00");
  });

  const out: OutstandingResult = {
    kind: "outstanding", side: "receivable", total: 2, page: 0, pageSize: 50,
    rows: [
      { id: 1, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Cust A", parent: "Sundry Debtors", closing_balance: "-1000.50", balance: "1000.50", side: "Dr", is_advance: false, gstin: "", mobile: "" },
      { id: 2, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Cust Adv", parent: "Sundry Debtors", closing_balance: "-50.00", balance: "-50.00", side: "Dr", is_advance: true, gstin: "", mobile: "" },
    ],
    totals: [{ currency: "INR", count: 2, outstanding: "1000.50", advances: "50.00", net: "950.50" }],
  };
  it("outstanding: amount and side per party, advances marked, totals split", () => {
    const lines = outstandingCsv(out).replace("\uFEFF", "").trim().split("\r\n");
    expect(lines[0]).toBe("Party,Group,Company,Currency,Balance,Side,Kind");
    expect(lines[1]).toBe("Cust A,Sundry Debtors,Acme Ltd,INR,1000.50,Dr,Outstanding");
    expect(lines[2]).toBe("Cust Adv,Sundry Debtors,Acme Ltd,INR,50.00,Dr,Advance");
    expect(lines).toContain("Total outstanding,,,INR,1000.50,,");
    expect(lines).toContain("Total advances,,,INR,50.00,,");
    expect(lines).toContain("Net,,,INR,950.50,,");
  });

  it("totalsMatch compares the exact decimal sum of the exported rows with the query layer's totals", () => {
    expect(totalsMatch(reg)).toBe(true);
    expect(totalsMatch({ ...reg, totals: [{ currency: "INR", count: 2, amount: "900.01", voucherTotal: "1080.00" }] })).toBe(false);
    expect(totalsMatch({ ...reg, rows: reg.rows.slice(1) })).toBe(false);
    expect(totalsMatch(out)).toBe(true);
    expect(totalsMatch(tb)).toBe(true);
    expect(totalsMatch({ ...tb, totals: [{ currency: "INR", debit: "750.50", credit: "700.26", difference: "50.24", balanced: false }] })).toBe(false);
  });
});
