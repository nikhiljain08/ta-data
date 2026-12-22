import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { AnalyticsSections, Change, chartData } from "@/components/analytics/analytics-sections";
import type { AnalyticsResult } from "@/lib/reports/types";

const none = { grossMarginPct: null, netMarginPct: null, receivableOfSalesPct: null, payableOfPurchasesPct: null };
const result = (groups: AnalyticsResult["groups"]): AnalyticsResult => ({ kind: "analytics", fy: { label: "FY 2026-27", start: "20260401", end: "20261219" }, previousFy: { label: "FY 2025-26", start: "20250401", end: "20260331" }, groups });
const empty = {
  months: [], previousMonths: [], topCustomers: [], topItems: [], ratios: none, stockIncluded: false,
  sales: { current: "0.00", previous: "0.00", changePct: null }, purchases: { current: "0.00", previous: "0.00", changePct: null },
};
const inr: AnalyticsResult["groups"][number] = {
  currency: "INR",
  months: [{ month: "202605", sales: "1234567.50", purchases: "400.00", margin: "1234167.50" }],
  previousMonths: [{ month: "202505", sales: "1000000.00", purchases: "0.00", margin: "1000000.00" }],
  sales: { current: "1234567.50", previous: "1000000.00", changePct: "23.5" },
  purchases: { current: "400.00", previous: "0.00", changePct: null },
  topCustomers: [{ companyId: 1, companyName: "A1 (mock)", name: "Cust A", id: 7, sales: "1234567.50", previous: "0.00", sharePct: "100.0" }],
  topItems: [{ companyId: 1, companyName: "A1 (mock)", name: "Pipe", id: null, sales: "500000.00", previous: "250000.00", sharePct: "40.5" }],
  ratios: { grossMarginPct: "32.5", netMarginPct: "-3.5", receivableOfSalesPct: "107.2", payableOfPurchasesPct: null },
  stockIncluded: true,
};

describe("AnalyticsSections", () => {
  it("ratio cards show the percent string as is, and a dash for null (never NaN)", () => {
    const m = html(<AnalyticsSections result={result([inr])} />);
    expect(m).toContain("32.5%");
    expect(m).toContain("-3.5%");
    expect(m).toContain("107.2%");
    expect(m).toContain("—");
    expect(m).not.toContain("NaN");
    expect(m).not.toContain("null%");
  });
  it("two currencies give two sections, never one combined", () => {
    const m = html(<AnalyticsSections result={result([inr, { ...empty, currency: "USD" }])} />);
    expect(m).toContain('aria-label="Analytics (INR)"');
    expect(m).toContain('aria-label="Analytics (USD)"');
  });
  it("says whether the margins count stock", () => {
    expect(html(<AnalyticsSections result={result([inr])} />)).toContain("Margins count opening and closing stock.");
    expect(html(<AnalyticsSections result={result([inr, { ...empty, currency: "USD" }])} />)).toContain("Margins leave out opening and closing stock");
  });
  it("links to both statements", () => {
    const m = html(<AnalyticsSections result={result([inr])} />);
    expect(m).toContain('href="/reports/profit-loss"');
    expect(m).toContain('href="/reports/balance-sheet"');
  });
  it("a currency with no months says so instead of drawing an empty chart", () => {
    expect(html(<AnalyticsSections result={result([{ ...empty, currency: "USD" }])} />)).toContain("No sales in this year or the last");
  });
  it("chart points put this year and last side by side in financial-year order; a month with nothing is empty, not zero", () => {
    const d = chartData(inr, "sales");
    expect(d.map((x) => x.label)).toEqual(["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"]);
    expect(d[1]).toEqual({ label: "May", currentText: "1234567.50", previousText: "1000000.00", current: 1234567.5, previous: 1000000 });
    expect(d[0]?.current).toBeNull();
  });
  it("says more, less, the same, or that there is nothing to compare with", () => {
    expect(html(<Change pct="23.5" />)).toContain("23.5% more than last year");
    expect(html(<Change pct="-4.0" />)).toContain("4.0% less than last year");
    expect(html(<Change pct="0.0" />)).toContain("Same as last year");
    expect(html(<Change pct={null} />)).toContain("Nothing last year");
  });
  it("biggest customers and items: links where a record exists, share, and last year", () => {
    const m = html(<AnalyticsSections result={result([inr])} />);
    expect(m).toContain('href="/ledger/7"');
    expect(m).toContain("100.0% of sales");
    expect(m).toContain("New this year");
    expect(m).toContain("Pipe");
    expect(m).not.toContain("A1 (mock)");
    expect(html(<AnalyticsSections result={result([inr])} showCompany />)).toContain("A1 (mock)");
  });
});
