import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { PartyTable } from "@/components/parties-view";
import type { PartyRow } from "@/lib/local/party-adapt";

const p = (o: Partial<PartyRow> = {}): PartyRow => ({ id: 7, name: "Cust A", company: "Acme", currency: "INR", state: "MH", gstin: "27AAAAA0000A1Z5", balance: "-1000.50", billed: "2512.00", voucherCount: 3, lastDate: "20270101", ...o });

describe("PartyTable", () => {
  it("shows balance with Dr/Cr, billed, count, last date, link", () => {
    const out = html(<PartyTable rows={[p()]} billedLabel="Sales" />);
    expect(out).toContain("1,000.50 Dr");
    expect(out).toContain("₹2,512.00");
    expect(out).toContain("01 Jan 2027");
    expect(out).toContain('href="/ledger/7"');
    expect(out).toContain("Sales");
  });
  it("party without ledger has no link and a dash balance", () => {
    const out = html(<PartyTable rows={[p({ id: null, balance: null })]} billedLabel="Sales" />);
    expect(out).not.toContain("/ledger/");
    expect(out).toContain("—");
  });
  it("shows the currency when it is not INR", () => {
    expect(html(<PartyTable rows={[p({ currency: "USD" })]} billedLabel="Sales" />)).toContain("USD");
  });
});
