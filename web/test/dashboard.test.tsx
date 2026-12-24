import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { CashPanel } from "@/components/dashboard/cash-panel";
import { MarginTile } from "@/components/dashboard/margin-tiles";
import { SmallTiles } from "@/components/dashboard/small-tiles";
import { TrendPanel } from "@/components/dashboard/trend-panel";
import { booksChecks, change, share, trendMonths, yearBefore } from "@/lib/dashboard";
import { negate, sumDecimal } from "@/lib/decimal";
import type { KpiValues } from "@/lib/kpi-types";

const totals: KpiValues = { sales: "1000000.00", purchases: "250000.00", margin: "750000.00", receivable: "300000.00", payable: "100000.10", cashBank: "50000.00", stockValue: "0.00" };
const m = (month: string, sales: string) => ({ month, sales, purchases: "0.00", margin: sales });

describe("dashboard sums", () => {
  it("adds decimal text exactly, below zero too", () => {
    expect(sumDecimal("50000.00", "300000.00", negate("100000.10"))).toBe("249999.90");
    expect(sumDecimal("0.10", negate("0.35"))).toBe("-0.25");
    expect(sumDecimal("99999999999999999.99", "0.01")).toBe("100000000000000000.00");
    expect(negate("-5.00")).toBe("5.00");
  });
  it("gives no share or change when there is nothing to compare with", () => {
    expect(share("5", "0")).toBeNull();
    expect(share("725", "1000")).toBe("72.5");
    expect(change("5", undefined)).toBeNull();
    expect(change("5", "0.00")).toBeNull();
    expect(change("50", "100")).toBe(-50);
  });
  it("lines up two financial years", () => {
    expect(yearBefore("202604")).toBe("202504");
    expect(trendMonths([m("202504", "1")], [m("202605", "2"), m("202604", "3")]).map((x) => x.month)).toEqual(["202504", "202604", "202605"]);
  });
});

describe("books check", () => {
  const base = { lastSyncAt: "2026-12-24T06:00:00Z", failing: false, pinSet: true, totals, currency: "INR", stockSynced: true, now: new Date("2026-12-24T07:00:00Z") };
  it("all fine", () => expect(booksChecks(base).every((c) => c.ok)).toBe(true));
  it("leaves out what is not known yet", () => expect(booksChecks({ ...base, lastSyncAt: undefined, failing: undefined, pinSet: null }).map((c) => c.id)).toEqual(["cash", "stock"]));
  it("flags each problem", () => expect(booksChecks({ ...base, lastSyncAt: null, failing: true, pinSet: false, stockSynced: false, totals: { ...totals, cashBank: "-1.00" } }).some((c) => c.ok)).toBe(false));
});

describe("dashboard panels", () => {
  it("cash panel shows cash, both sides owed and the exact net", () => {
    const out = html(<CashPanel totals={totals} currency="INR" />);
    for (const t of ["₹50,000.00", "₹3 lakh", "₹2.5 lakh", "Receivable", "Payable"]) expect(out).toContain(t);
  });
  it("another currency never wears the rupee sign", () => {
    expect(html(<><CashPanel totals={totals} currency="USD" /><MarginTile totals={totals} currency="USD" /></>)).not.toContain("₹");
  });
  it("opens on the last whole month, marks it, and compares it with a year before", () => {
    const out = html(<TrendPanel failed={false} currency="INR" months={[m("202511", "100000.00"), m("202610", "1.00"), m("202611", "200000.00"), m("202612", "3.00")]} />);
    expect(out).toContain("Sales in Nov 2026");
    expect(out).toContain("100.0%");
    expect(out).toMatch(/aria-label="Nov 2026, Sales ₹2 lakh" aria-pressed="true"/);
  });
  it("a trend that failed is not shown as empty", () => {
    expect(html(<TrendPanel failed months={undefined} currency="INR" />)).toContain("could not be read");
    expect(html(<TrendPanel failed={false} months={[]} currency="INR" />)).toContain("No vouchers yet");
  });
  it("stock value not read yet is not a zero", () => {
    expect(html(<SmallTiles totals={totals} currency="INR" stockSynced={false} suppliers={[]} />)).toContain("Not available yet");
    expect(html(<SmallTiles totals={totals} currency="INR" stockSynced suppliers={[]} />)).toContain("₹0.00");
  });
});
