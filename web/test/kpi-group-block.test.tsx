import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { KpiGroupBlock } from "@/components/kpi-group-block";
import type { CompanyKpis, CurrencyGroup, KpiValues } from "@/lib/kpi-types";

const totals = (o: Partial<KpiValues> = {}): KpiValues => ({
  sales: "12345678.00", purchases: "450000.00", margin: "11895678.00", receivable: "-9640215.00", payable: "5872300.00", cashBank: "2218904.00", stockValue: "0.00", ...o,
});
const group = (t: KpiValues | null, stockSynced = false): CurrencyGroup => ({ currency: "INR", companyIds: [1, 2], syncedCompanyIds: t ? [1, 2] : [], stockSynced, totals: t });
const cos: CompanyKpis[] = [];

describe("KpiGroupBlock", () => {
  it("shows the seven KPIs", () => {
    const out = html(<KpiGroupBlock group={group(totals())} companies={cos} />);
    for (const l of ["Sales", "Purchases", "Margin", "Receivable", "Payable", "Cash and bank", "Stock value"]) expect(out).toContain(l);
    expect(out).toContain("₹1.23 crore");
    expect(out).toContain("INR");
  });
  it("zero stock after the Stock Summary was read is a real zero", () => {
    const out = html(<KpiGroupBlock group={group(totals(), true)} companies={cos} />);
    expect(out).not.toContain("Not available yet");
    expect(out).toContain("₹0.00");
  });
  it("stock hint is plain and does not claim Tally crashes", () => {
    const out = html(<KpiGroupBlock group={group(totals())} companies={cos} />);
    expect(out).not.toMatch(/crash|not requested/i);
  });
  it("zero stock before it is read is not available yet", () => expect(html(<KpiGroupBlock group={group(totals())} companies={cos} />)).toContain("Not available yet"));
  it("filled stock shows money", () => expect(html(<KpiGroupBlock group={group(totals({ stockValue: "250000.00" }))} companies={cos} />)).toContain("₹2.5 lakh"));
  it("never synced shows state", () => expect(html(<KpiGroupBlock group={group(null)} companies={cos} />)).toContain("Not synced yet"));
  it("another currency never wears the rupee sign", () => {
    const out = html(<KpiGroupBlock group={{ ...group(totals(), true), currency: "USD" }} companies={cos} />);
    expect(out).not.toContain("₹");
    expect(out).toContain("USD 1,23,45,678.00");
  });
  it("negative margin keeps a minus", () => expect(html(<KpiGroupBlock group={group(totals({ margin: "-5000.00" }))} companies={cos} />)).toContain("-₹5,000.00"));
});
