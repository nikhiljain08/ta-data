import { afterEach, describe, expect, it } from "vitest";
import { openReader } from "../src/main/query";
import type { QueryApi } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: (QueryApi & { close(): void }) | undefined;
afterEach(() => {
  q?.close();
  q = undefined;
  fx?.close();
});
const open = (now = NOW) => {
  fx = seed();
  q = openReader({ path: fx.path, keyHex: KEY, now: () => now });
  return q;
};

describe("companies", () => {
  it("lists every company by name with currency and freshness", () => {
    const r = open().companies();
    expect(r.map((c) => c.name)).toEqual(["Acme Ltd", "Beta Traders", "Delta New", "Gamma Inc"]);
    expect(r.map((c) => c.currency)).toEqual(["INR", "INR", "INR", "USD"]);
    const acme = r[0]!;
    expect(acme).toMatchObject({ id: fx.ids.acme, guid: "g-acme", booksFrom: "20240401", hasData: true });
    expect(acme.lastSyncAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(r[2]).toMatchObject({ name: "Delta New", hasData: false, lastSyncAt: null });
  });

  it("stockSyncedAt is the time the Stock Summary was read, null before", () => {
    const r = open().companies();
    expect(r[0]!.stockSyncedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(r[1]!.stockSyncedAt).toBeNull();
  });

  it("a company whose only sync was its own header has no data", () => {
    open();
    fx.store.writeBatch({ company_guid: "g-delta", entity: "companies", records: [{ guid: "g-delta", name: "Delta New", books_from: "20240401" }] as never, max_alter_id: 1 });
    expect(q!.companies().find((c) => c.name === "Delta New")).toMatchObject({ hasData: false, lastSyncAt: null });
  });
});

describe("kpis for one company (ported from org_kpis)", () => {
  it("Acme: sales, purchases, receivable, payable, cash/bank, stock value", () => {
    const r = open().kpis({ company: fx.ids.acme });
    expect(r.fy).toEqual({ label: "FY 2026-27", start: "20260401", end: "20261219" });
    expect(r.companies).toHaveLength(1);
    expect(r.companies[0]).toMatchObject({
      companyId: fx.ids.acme, name: "Acme Ltd", currency: "INR", hasData: true,
      // 1000 + 500 from Sales, minus 100 Sales Return. Cancelled, optional, old-FY and future vouchers are out.
      sales: "1400.00",
      purchases: "400.00",
      margin: "1000.00",
      // Cust A 1000.50 + Cust B (nested group) 200 + Cust C 300; the advance (opposite side) counts 0.
      receivable: "1500.50",
      payable: "700.25",
      cashBank: "4800.00",
      stockValue: "1334.5678",
    });
  });

  it("a company that never synced reports hasData=false (the zeros are not data)", () => {
    const r = open().kpis({ company: fx.ids.delta });
    expect(r.companies[0]).toMatchObject({ hasData: false, sales: "0.00", receivable: "0.00" });
    expect(r.groups[0]).toMatchObject({ currency: "INR", companyIds: [fx.ids.delta], syncedCompanyIds: [], totals: null });
  });

  it("the financial year follows today's date: in February the year started the previous April", () => {
    const r = open(new Date("2027-02-10T10:00:00Z")).kpis({ company: fx.ids.acme });
    expect(r.fy).toEqual({ label: "FY 2026-27", start: "20260401", end: "20270210" });
    // The 2027-01-01 voucher is now inside the year.
    expect(r.companies[0]!.sales).toBe("1955.00");
  });

  it("before 1 April the year is the earlier one", () => {
    const r = open(new Date("2025-03-01T10:00:00Z")).kpis({ company: fx.ids.acme });
    expect(r.fy).toEqual({ label: "FY 2024-25", start: "20240401", end: "20250301" });
    expect(r.companies[0]!.sales).toBe("777.00");
  });

  it("an unknown company id gives no companies, not an error", () => {
    const r = open().kpis({ company: 9999 });
    expect(r.companies).toEqual([]);
    expect(r.groups).toEqual([]);
  });

  it("amounts are exact: a total past 2^53 stays digit-exact", () => {
    open();
    // Stored 9007199254740993 (= 2^53 + 1) is not a representable double; the SUM must still be digit-exact.
    fx.raw("UPDATE ledgers SET closing_balance = -9007199254740993 WHERE name = 'HDFC'");
    fx.raw("UPDATE ledgers SET closing_balance = 0 WHERE name = 'SBI'");
    expect(q!.kpis({ company: fx.ids.acme }).companies[0]!.cashBank).toBe("900719925474.0993");
    fx.raw("UPDATE ledgers SET closing_balance = -10000 WHERE name = 'SBI'");
    expect(q!.kpis({ company: fx.ids.acme }).companies[0]!.cashBank).toBe("900719925475.0993");
  });
});

describe("All companies roll-up: only the same currency is summed", () => {
  it("groups by currency and never mixes INR with USD", () => {
    const r = open().kpis({ company: "all" });
    expect(r.companies.map((c) => c.name)).toEqual(["Acme Ltd", "Beta Traders", "Delta New", "Gamma Inc"]);
    expect(r.groups.map((g) => g.currency)).toEqual(["INR", "USD"]);
    const [inr, usd] = r.groups as [typeof r.groups[number], typeof r.groups[number]];
    expect(inr.companyIds).toEqual([fx.ids.acme, fx.ids.beta, fx.ids.delta]);
    // Delta never synced: listed in the group, not in the totals.
    expect(inr.syncedCompanyIds).toEqual([fx.ids.acme, fx.ids.beta]);
    expect(inr.totals).toMatchObject({ sales: "1600.00", purchases: "400.00", margin: "1200.00", receivable: "1800.50", payable: "700.25", cashBank: "4800.00", stockValue: "1334.5678" });
    expect(usd.companyIds).toEqual([fx.ids.gamma]);
    expect(usd.totals).toMatchObject({ sales: "70.00", receivable: "50.00", payable: "0.00" });
  });

  it("a group's stockSynced is true only when every company in it has had its Stock Summary read", () => {
    const r = open().kpis({ company: "all" });
    expect(r.companies.map((c) => [c.name, c.stockSyncedAt !== null])).toEqual([["Acme Ltd", true], ["Beta Traders", false], ["Delta New", false], ["Gamma Inc", false]]);
    expect(r.groups.map((g) => [g.currency, g.stockSynced])).toEqual([["INR", false], ["USD", false]]);
    const only = q!.kpis({ company: fx.ids.acme });
    expect(only.groups.map((g) => g.stockSynced)).toEqual([true]);
  });

  it("two companies of the same currency are summed, a third currency stays apart", () => {
    open();
    fx.store.setCompanyCurrency("g-beta", "USD");
    const r = q!.kpis({ company: "all" });
    expect(r.groups.map((g) => [g.currency, g.totals?.sales])).toEqual([["INR", "1400.00"], ["USD", "270.00"]]);
  });

  it("every company in its own currency gives one group each, no grand total exists", () => {
    open();
    fx.store.setCompanyCurrency("g-beta", "EUR");
    const r = q!.kpis({ company: "all" });
    expect(r.groups.map((g) => g.currency)).toEqual(["EUR", "INR", "USD"]);
    expect(JSON.stringify(r)).not.toMatch(/grand|overall/i);
  });

  it("a single-company scope still returns its own group", () => {
    const r = open().kpis({ company: fx.ids.gamma });
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0]).toMatchObject({ currency: "USD", totals: { sales: "70.00" } });
  });
});

describe("groupSums and monthly", () => {
  it("groups ledger balances by their parent group, on their own side", () => {
    const g = open().groupSums({ company: "all" });
    const acmeDebtors = g.find((x) => x.companyId === fx.ids.acme && x.group === "Sundry Debtors")!;
    expect(acmeDebtors.count).toBeGreaterThan(0);
    expect(Number(acmeDebtors.positive)).toBeGreaterThan(0);
    expect(g.every((x) => Number(x.positive) >= 0 && Number(x.opposite) >= 0)).toBe(true);
  });
  it("the months of the financial year add up to the overview's sales and purchases", () => {
    const q = open();
    const k = q.kpis({ company: fx.ids.acme }).companies[0]!;
    const m = q.monthly({ company: fx.ids.acme });
    expect(m.every((r) => /^\d{6}$/.test(r.month))).toBe(true);
    expect(m.reduce((t, r) => t + Number(r.sales), 0)).toBeCloseTo(Number(k.sales), 2);
    expect(m.reduce((t, r) => t + Number(r.purchases), 0)).toBeCloseTo(Number(k.purchases), 2);
  });
  it("refuses a bad company", () => {
    expect(() => open().monthly({ company: 0 as never })).toThrow();
  });
});
