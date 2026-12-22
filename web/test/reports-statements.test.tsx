import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { BalanceSheetTable, ProfitLossTable } from "@/components/reports/statement-tables";
import { reportBySlug } from "@/lib/reports/catalog";
import { reportCsv, totalsMatch } from "@/lib/reports/csv";
import { reportQuery } from "@/lib/reports/params";
import { resolvePeriod } from "@/lib/reports/period";
import type { BalanceSheetResult, ProfitLossResult, ProfitLossStatement } from "@/lib/reports/types";

const sec = (key: ProfitLossStatement["sections"][number]["key"], label: string, total: string, rows: { group: string; path: string[]; amount: string }[] = []) => ({ key, label, total, rows });
const inr = (net: string, over: Partial<ProfitLossStatement> = {}): ProfitLossStatement => ({
  companyIds: [1], currency: "INR",
  sections: [
    sec("sales", "Sales Accounts", "1234567.50", [
      { group: "Sales Accounts", path: ["Sales Accounts"], amount: "1000000.00" },
      { group: "Export Sales", path: ["Sales Accounts", "Export Sales"], amount: "234567.50" },
    ]),
    sec("direct-income", "Direct Incomes", "0.00"),
    sec("purchases", "Purchase Accounts", "400.00", [{ group: "Purchase Accounts", path: ["Purchase Accounts"], amount: "400.00" }]),
    sec("direct-expense", "Direct Expenses", "0.00"),
    sec("indirect-income", "Indirect Incomes", "0.00"),
    sec("indirect-expense", "Indirect Expenses", "0.00"),
  ],
  stock: null, stockMissing: { reason: "reading", companies: ["Acme"] },
  grossProfit: "1234167.50", netProfit: net, netIsLoss: net.startsWith("-"), ...over,
});
const pl = (statements: ProfitLossStatement[]): ProfitLossResult => ({ kind: "profit-loss", period: { from: "20260401", to: "20270331" }, statements, cancelledCount: 2, optionalCount: 1 });

describe("ProfitLossTable", () => {
  it("shows sections, indented sub-groups, gross and net profit with Indian grouping and the stock note", () => {
    const m = html(<ProfitLossTable result={pl([inr("1234167.50")])} />);
    expect(m).toContain("12,34,567.50");
    expect(m).toContain("Export Sales");
    expect(m).toContain("Gross profit");
    expect(m).toContain("Net profit");
    expect(m).not.toContain("Net loss");
    expect(m).toContain("not counted, so profit can differ from Tally&#x27;s");
    expect(m).toContain("has not been read from Tally yet");
    expect(m).not.toContain(">Closing stock<");
    expect(m).toContain("2 cancelled");
  });
  it("with stock: an opening and a closing line and no warning; negative stock is marked Cr, never with a minus", () => {
    const m = html(<ProfitLossTable result={pl([inr("1234667.50", { stock: { opening: "-500.00", closing: "150000.00" }, stockMissing: null })])} />);
    expect(m).toContain("Opening stock");
    expect(m).toContain("500.00 Cr");
    expect(m).toContain("1,50,000.00");
    expect(m).not.toContain("not counted");
  });
  it("names the company that has no stock value when several are added up", () => {
    const m = html(<ProfitLossTable result={pl([inr("1.00", { companyIds: [1, 2], stockMissing: { reason: "by-hand", companies: ["Beta"] } })])} />);
    expect(m).toContain("Stock-in-Hand");
    expect(m).toContain("This is about Beta.");
  });
  it("labels a loss as a loss, with no bare minus on the amount", () => {
    const m = html(<ProfitLossTable result={pl([inr("-300.00", { grossProfit: "-100.00" })])} />);
    expect(m).toContain("Net loss");
    expect(m).toContain("Gross loss");
    expect(m).not.toContain("Net profit");
    expect(m).not.toContain("-300.00");
    expect(m).toContain("300.00");
  });
  it("one block per currency", () => {
    const m = html(<ProfitLossTable result={pl([inr("10.00"), { ...inr("5.00"), currency: "USD" }])} />);
    expect(m).toContain("Profit and loss (INR)");
    expect(m).toContain("Profit and loss (USD)");
  });
  it("an empty statement shows zeros, not an error", () => {
    const empty = inr("0.00", { grossProfit: "0.00", sections: inr("0").sections.map((s) => ({ ...s, total: "0.00", rows: [] })) });
    const m = html(<ProfitLossTable result={pl([empty])} />);
    expect(m).toContain("Net profit");
    expect(m).toContain("0.00");
  });
});

const bsSec = (key: string, total: string, rows: { group: string; path: string[]; amount: string }[] = []) => ({ key, label: key, total, rows });
const bsRes = (difference: string): BalanceSheetResult => ({
  kind: "balance-sheet",
  statements: [{
    companyIds: [1], currency: "INR",
    assets: [bsSec("Current Assets", "5750.50", [{ group: "Bank Accounts", path: ["Current Assets", "Bank Accounts"], amount: "4800.00" }, { group: "Sundry Debtors", path: ["Current Assets", "Sundry Debtors"], amount: "950.50" }]), bsSec("Fixed Assets", "0.00")],
    liabilities: [bsSec("Current Liabilities", "700.25", [{ group: "Sundry Creditors", path: ["Current Liabilities", "Sundry Creditors"], amount: "700.25" }])],
    totalAssets: "5750.50", totalLiabilities: "700.25", difference, balanced: difference === "0.00",
  }],
});

describe("BalanceSheetTable", () => {
  it("assets and liabilities with totals, and a difference line when they do not agree", () => {
    const m = html(<BalanceSheetTable result={bsRes("5050.25")} />);
    expect(m).toContain("Total assets");
    expect(m).toContain("Total liabilities");
    expect(m).toContain("Difference");
    expect(m).toContain("5,050.25");
    expect(m).toContain("more on the assets side");
    expect(m).toContain("Profit for the period is not carried into capital here.");
  });
  it("no difference line when balanced; empty sections are hidden", () => {
    const m = html(<BalanceSheetTable result={bsRes("0.00")} />);
    expect(m).not.toContain("do not agree");
    expect(m).not.toContain("Fixed Assets");
  });
});

describe("statement CSV and the export guard", () => {
  it("one row per group plus section totals, gross and net, as exact decimals", () => {
    const csv = reportCsv(pl([inr("1234167.50")]));
    expect(csv).toContain("INR,Sales Accounts,Export Sales,Sales Accounts > Export Sales,234567.50");
    expect(csv).toContain("Net profit");
    expect(csv).toContain("1234167.50");
  });
  it("stock is in the file and in the check that the file adds up", () => {
    const s = inr("1234267.50", { grossProfit: "1234267.50", stock: { opening: "50.00", closing: "150.00" }, stockMissing: null });
    expect(totalsMatch(pl([s]))).toBe(true);
    expect(totalsMatch(pl([{ ...s, stock: { opening: "50.00", closing: "151.00" } }]))).toBe(false);
    expect(reportCsv(pl([s]))).toContain("INR,Closing stock,Total,,150.00,Cr");
    expect(reportCsv(pl([inr("1.00")]))).toContain("Stock not counted");
  });
  it("a loss is written as a Net loss row, not a negative profit", () => {
    expect(reportCsv(pl([inr("-300.00")]))).toContain("Net loss");
  });
  it("totalsMatch holds for consistent figures and fails when a row or a total is off", () => {
    expect(totalsMatch(pl([inr("1234167.50")]))).toBe(true);
    const bad = inr("1234167.50");
    bad.sections[0]!.rows[0]!.amount = "1.00";
    expect(totalsMatch(pl([bad]))).toBe(false);
    expect(totalsMatch(pl([inr("5.00")]))).toBe(false);
    expect(totalsMatch(bsRes("5050.25"))).toBe(true);
    const b = bsRes("5050.25");
    b.statements[0]!.assets[0]!.rows[0]!.amount = "1.00";
    expect(totalsMatch(b)).toBe(false);
  });
  it("balance sheet csv has both sides and a difference row only when unbalanced", () => {
    expect(reportCsv(bsRes("5050.25"))).toContain("Difference");
    expect(reportCsv(bsRes("0.00"))).not.toContain("Difference");
  });
});

describe("catalog and request", () => {
  it("both statements are in the catalog; only the P&L has a period", () => {
    expect(reportBySlug("profit-loss")?.hasPeriod).toBe(true);
    expect(reportBySlug("balance-sheet")?.hasPeriod).toBe(false);
  });
  it("requests carry dates only for the P&L and never a page", () => {
    const period = resolvePeriod({ period: "custom", from: "20260401", to: "20270331" });
    expect(reportQuery("profit-loss", { scope: 3, period })).toEqual({ kind: "profit-loss", company: 3, dateFrom: "20260401", dateTo: "20270331" });
    expect(reportQuery("balance-sheet", { scope: "all", period })).toEqual({ kind: "balance-sheet", company: "all" });
  });
});
