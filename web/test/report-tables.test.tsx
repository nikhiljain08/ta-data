import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { ExcludedNote, OutstandingTable, Pager, RegisterTable, TrialBalanceTable } from "@/components/reports/report-tables";
import type { OutstandingResult, RegisterResult, TrialBalanceResult } from "@/lib/reports/types";

const tb: TrialBalanceResult = {
  kind: "trial-balance",
  rows: [
    { companyId: 1, companyName: "Acme Ltd", currency: "INR", group: "Sundry Debtors", path: ["Current Assets", "Sundry Debtors"], ledgerCount: 3, debit: "1234567.50", credit: "0.00" },
    { companyId: 1, companyName: "Acme Ltd", currency: "INR", group: "Sundry Creditors", path: ["Sundry Creditors"], ledgerCount: 2, debit: "0.00", credit: "700.25" },
  ],
  totals: [{ currency: "INR", debit: "1234567.50", credit: "700.25", difference: "1233867.25", balanced: false }],
};

describe("TrialBalanceTable", () => {
  it("debit and credit columns with Indian grouping, a totals row, and the path under the group", () => {
    const m = html(<TrialBalanceTable result={tb} showCompany={false} />);
    expect(m).toContain("12,34,567.50");
    expect(m).toContain("700.25");
    expect(m).toContain("Current Assets");
    expect(m).toContain("<tfoot>");
    expect(m).toContain(">Total<");
    expect(m).not.toContain("Company</th>");
  });
  it("says so when debit and credit differ, with the difference and which side is larger", () => {
    const m = html(<TrialBalanceTable result={tb} showCompany={false} />);
    expect(m).toContain("Debit and credit do not match");
    expect(m).toContain("12,33,867.25");
    expect(m).toContain("more on the debit side");
  });
  it("a balanced book says it is equal and shows no warning", () => {
    const m = html(<TrialBalanceTable result={{ ...tb, totals: [{ currency: "INR", debit: "5.00", credit: "5.00", difference: "0.00", balanced: true }] }} showCompany={false} />);
    expect(m).toContain("Debit and credit are equal.");
    expect(m).not.toContain("do not match");
  });
  it("the credit side can be the larger one", () => {
    const m = html(<TrialBalanceTable result={{ ...tb, totals: [{ currency: "INR", debit: "1.00", credit: "9.00", difference: "-8.00", balanced: false }] }} showCompany={false} />);
    expect(m).toContain("more on the credit side");
    expect(m).toContain(">8.00<");
  });
  it("several currencies: one totals row each, labelled, never merged", () => {
    const two: TrialBalanceResult = {
      ...tb,
      rows: [...tb.rows, { companyId: 3, companyName: "Gamma Inc", currency: "USD", group: "Sundry Debtors", path: ["Sundry Debtors"], ledgerCount: 1, debit: "50.00", credit: "0.00" }],
      totals: [...tb.totals, { currency: "USD", debit: "50.00", credit: "0.00", difference: "50.00", balanced: false }],
    };
    const m = html(<TrialBalanceTable result={two} showCompany />);
    expect(m).toContain("Total (INR)");
    expect(m).toContain("Total (USD)");
    expect(m).toContain("Gamma Inc");
  });
});

const row = (o: Record<string, string | number | boolean>) => ({ id: 1, company_id: 1, company_name: "Acme Ltd", currency: "INR", voucher_number: "S-1", voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", narration: "", amount: "1000.00", voucher_total: "1180.00", ...o });
const reg = (kind: RegisterResult["kind"], extra: Partial<RegisterResult> = {}): RegisterResult => ({
  kind, rows: [row({}), row({ id: 2, voucher_number: "SR-1", voucher_type: "Sales Return", date: "20260625", amount: "-100.00", voucher_total: "-100.00" })], total: 2, page: 0, pageSize: 50,
  period: { from: null, to: null }, totals: [{ currency: "INR", count: 2, amount: "900.00", voucherTotal: "1080.00" }], byType: [], excluded: { cancelled: 0, optional: 0 }, ...extra,
});

describe("RegisterTable", () => {
  it("sales register: date, linked voucher, both value columns, a total over all vouchers", () => {
    const m = html(<RegisterTable result={reg("sales-register")} showCompany={false} />);
    expect(m).toContain("10 May 2026");
    expect(m).toContain('href="/voucher/1"');
    expect(m).toContain("Sales value");
    expect(m).toContain("Voucher total");
    expect(m).toContain("-100.00");
    expect(m).toContain("Total, all 2 vouchers");
    expect(m).toContain("900.00");
  });
  it("day book has one amount column and a by-type table", () => {
    const m = html(<RegisterTable result={reg("day-book", { byType: [{ currency: "INR", voucherType: "Sales", count: 2, amount: "900.00" }] })} showCompany={false} />);
    expect(m).not.toContain("Voucher total");
    expect(m).toContain("By voucher type");
    expect(m).toContain("Totals by voucher type");
  });
  it("says how many cancelled and optional vouchers were left out", () => {
    expect(html(<ExcludedNote excluded={{ cancelled: 1, optional: 2 }} />)).toContain("1 cancelled and 2 optional vouchers");
    expect(html(<ExcludedNote excluded={{ cancelled: 0, optional: 0 }} />)).toBe("");
  });
  it("shows a company column for all-company views", () => {
    expect(html(<RegisterTable result={reg("day-book")} showCompany />)).toContain("Company</th>");
  });
  it("escapes party and narration text", () => {
    const m = html(<RegisterTable result={reg("day-book", { rows: [row({ party_ledger: "<img src=x onerror=alert(1)>", narration: "<b>n</b>" })] })} showCompany={false} />);
    expect(m).not.toContain("<img");
    expect(m).not.toContain("<b>n");
  });
});

const out: OutstandingResult = {
  kind: "outstanding", side: "receivable", total: 2, page: 0, pageSize: 50,
  rows: [
    { id: 1, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Cust A", parent: "Sundry Debtors", closing_balance: "-1000.50", balance: "1000.50", side: "Dr", is_advance: false },
    { id: 2, company_id: 1, company_name: "Acme Ltd", currency: "INR", name: "Cust Adv", parent: "Sundry Debtors", closing_balance: "-50.00", balance: "-50.00", side: "Dr", is_advance: true },
  ],
  totals: [{ currency: "INR", count: 2, outstanding: "1000.50", advances: "50.00", net: "950.50" }],
};

describe("OutstandingTable", () => {
  it("balances with Dr/Cr, advances marked, totals split, and the no-ageing note", () => {
    const m = html(<OutstandingTable result={out} showCompany={false} />);
    expect(m).toContain("1,000.50 Dr");
    expect(m).toContain("Advance");
    expect(m).toContain("Total outstanding");
    expect(m).toContain("Advances (other side)");
    expect(m).toContain("Net of advances");
    expect(m).toContain("There is no ageing");
    expect(m).toContain('href="/ledger/1"');
  });
});

describe("Pager", () => {
  it("is absent for one page", () => expect(html(<Pager page={0} pageSize={50} total={50} />)).toBe(""));
  it("shows the row range and that totals cover all rows; first page cannot go back", () => {
    const m = html(<Pager page={0} pageSize={50} total={120} />);
    expect(m).toContain("Rows 1–50 of 120");
    expect(m).toContain("Totals cover all 120");
    expect(m).toMatch(/disabled=""[^>]*>Previous/);
  });
  it("last page cannot go forward", () => {
    const m = html(<Pager page={2} pageSize={50} total={120} />);
    expect(m).toContain("Rows 101–120 of 120");
    expect(m).toMatch(/disabled=""[^>]*>Next/);
  });
});
