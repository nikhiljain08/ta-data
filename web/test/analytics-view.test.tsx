import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { AnalyticsSections, monthLabel, chartData } from "@/components/analytics/analytics-sections";
import type { AnalyticsResult } from "@/lib/reports/types";

const none = { grossMarginPct: null, netMarginPct: null, receivableOfSalesPct: null, payableOfPurchasesPct: null };
const result = (groups: AnalyticsResult["groups"]): AnalyticsResult => ({ kind: "analytics", fy: { label: "FY 2026-27", start: "20260401", end: "20261219" }, groups });
const inr: AnalyticsResult["groups"][number] = {
  currency: "INR",
  months: [{ month: "202605", sales: "1234567.50", purchases: "400.00", margin: "1234167.50" }],
  ratios: { grossMarginPct: "32.5", netMarginPct: "-3.5", receivableOfSalesPct: "107.2", payableOfPurchasesPct: null },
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
    const m = html(<AnalyticsSections result={result([inr, { currency: "USD", months: [], ratios: none }])} />);
    expect(m).toContain('aria-label="Analytics (INR)"');
    expect(m).toContain('aria-label="Analytics (USD)"');
  });
  it("links to both statements", () => {
    const m = html(<AnalyticsSections result={result([inr])} />);
    expect(m).toContain('href="/reports/profit-loss"');
    expect(m).toContain('href="/reports/balance-sheet"');
  });
  it("a currency with no months says so instead of drawing an empty chart", () => {
    expect(html(<AnalyticsSections result={result([{ currency: "USD", months: [], ratios: none }])} />)).toContain("No sales or purchases this financial year");
  });
  it("chart points keep the exact strings for display and only plot numbers", () => {
    const d = chartData(inr);
    expect(d[0]).toMatchObject({ label: "May 2026", salesText: "1234567.50", sales: 1234567.5 });
    expect(monthLabel("202603")).toBe("Mar 2026");
  });
});
