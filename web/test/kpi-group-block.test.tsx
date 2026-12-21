import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { KpiGroupBlock } from "@/components/kpi-group-block";
import type { CompanyKpis, CurrencyGroup, KpiValues } from "@/lib/kpi-types";

const totals = (o: Partial<KpiValues> = {}): KpiValues => ({
  sales: "12345678.00", purchases: "450000.00", margin: "11895678.00", receivable: "-9640215.00", payable: "5872300.00", cashBank: "2218904.00", stockValue: "0.00", ...o,
});
const group = (t: KpiValues | null): CurrencyGroup => ({ currency: "INR", companyIds: [1, 2], syncedCompanyIds: t ? [1, 2] : [], totals: t });
const cos: CompanyKpis[] = [];

describe("KpiGroupBlock", () => {
  it("shows the seven KPIs", () => {
    const out = html(<KpiGroupBlock group={group(totals())} companies={cos} />);
    for (const l of ["Sales", "Purchases", "Margin", "Receivable", "Payable", "Cash and bank", "Stock value"]) expect(out).toContain(l);
    expect(out).toContain("₹1.23 crore");
    expect(out).toContain("INR");
  });
  it("zero stock is not available yet", () => expect(html(<KpiGroupBlock group={group(totals())} companies={cos} />)).toContain("Not available yet"));
  it("filled stock shows money", () => expect(html(<KpiGroupBlock group={group(totals({ stockValue: "250000.00" }))} companies={cos} />)).toContain("₹2.5 lakh"));
  it("never synced shows state", () => expect(html(<KpiGroupBlock group={group(null)} companies={cos} />)).toContain("Not synced yet"));
  it("negative margin keeps a minus", () => expect(html(<KpiGroupBlock group={group(totals({ margin: "-5000.00" }))} companies={cos} />)).toContain("-₹5,000.00"));
});
