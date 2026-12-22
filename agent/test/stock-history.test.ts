import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openReader } from "../src/main/query";
import type { AnalyticsResult, ProfitLossResult } from "../src/main/query/types";
import { openStore } from "../src/main/store/local-store";
import { stockDates } from "../src/sync/stock-dates";
import type { StockClosing } from "../src/tally/balances";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

describe("stockDates", () => {
  it("opening first, then year ends, then month ends of this year and the last", () => {
    const d = stockDates("20230401", "20261222");
    expect(d.slice(0, 4)).toEqual(["20230331", "20260331", "20250331", "20240331"]);
    expect(d).toContain("20261130");
    expect(d).toContain("20250430");
    expect(d).not.toContain("20250228");
    expect(d).not.toContain("20261231");
    expect(new Set(d).size).toBe(d.length);
  });
  it("books that start in the middle of a year: nothing before the opening day", () => {
    expect(stockDates("20261010", "20261222")).toEqual(["20261009", "20261130", "20261031"]);
  });
  it("29 February, January to March, a month end that is today, and books that start later", () => {
    expect(stockDates("20270401", "20280310")).toContain("20280229");
    expect(stockDates("20260401", "20270131")).not.toContain("20270131");
    expect(stockDates("20270401", "20261222")).toEqual([]);
  });
});

const G = "g";
const item = (name: string, alter = 1) => ({ name, guid: `i-${name}`, alter_id: alter, parent: "" });
const vch = (no: string, date: string, stock = true, alter = 3) => ({
  voucher_number: no, voucher_type: "Sales", guid: `v-${no}`, alter_id: alter, date,
  ledger_entries: [], inventory_entries: stock ? [{ stock_item_name: "Pipe", is_deemed_positive: false, quantity: "1", rate: "1", amount: "1" }] : [],
});
const val = (v: string): Map<string, StockClosing> => new Map([["Pipe", { quantity: "1", value: v, rate: v }], ["Steel (group)", { quantity: "1", value: "999", rate: "1" }]]);
function store() {
  const s = openStore({ path: join(mkdtempSync(join(tmpdir(), "stockh-")), "t.db"), keyHex: KEY });
  s.upsertCompany({ guid: G, name: "Acme", booksFrom: "20260401" });
  const put = (entity: "stock_items" | "vouchers", records: unknown[]) => s.writeBatch({ company_guid: G, entity, records: records as never, max_alter_id: 9 });
  put("stock_items", [item("Pipe")]);
  for (const d of ["20260331", "20260430", "20260531", "20260630"]) s.saveStockValue(G, d, val("10.5"));
  return { s, put, have: () => s.stockValueDates(G).sort() };
}

describe("stored stock values", () => {
  it("counts rows named like an item only, exactly", () => {
    const { s } = store();
    expect(s.selectAll("SELECT DISTINCT value FROM stock_values")).toEqual([{ value: 105000 }]);
    expect(s.hasStockItems(G)).toBe(true);
    s.close();
  });
  it("a voucher that moves stock makes its own day and later ones stale, not earlier ones", () => {
    const { s, put, have } = store();
    put("vouchers", [vch("1", "20260531")]);
    expect(have()).toEqual(["20260331", "20260430"]);
    s.saveStockValue(G, "20260531", val("11"));
    expect(have()).toEqual(["20260331", "20260430", "20260531"]);
    s.close();
  });
  it("a voucher without stock lines changes nothing", () => {
    const { s, put, have } = store();
    put("vouchers", [vch("1", "20260405", false)]);
    expect(have()).toHaveLength(4);
    s.close();
  });
  it("a voucher moved to a later day, or losing its stock lines, also makes the old day stale", () => {
    const { s, put, have } = store();
    put("vouchers", [vch("1", "20260510")]);
    const all = () => ["20260531", "20260630"].forEach((d) => s.saveStockValue(G, d, val("1")));
    all();
    put("vouchers", [vch("1", "20260615", true, 4)]);
    expect(have()).toEqual(["20260331", "20260430"]);
    all();
    put("vouchers", [vch("1", "20260615", false, 5)]);
    expect(have()).toEqual(["20260331", "20260430", "20260531"]);
    s.close();
  });
  it("a changed or new item asks only for the opening value again; the rest follow only if that differs", () => {
    const { s, put, have } = store();
    put("stock_items", [item("Pipe", 7)]);
    expect(have()).toEqual(["20260430", "20260531", "20260630"]);
    s.saveStockValue(G, "20260331", val("10.5"));
    expect(have()).toHaveLength(4);
    put("stock_items", [item("Bolt", 8)]);
    s.saveStockValue(G, "20260331", val("12"));
    expect(have()).toEqual(["20260331"]);
    s.close();
  });
});

describe("profit and loss with stock", () => {
  let fx: Fixture;
  let q: ReturnType<typeof openReader> | undefined;
  afterEach(() => {
    q?.close();
    q = undefined;
    fx.close();
  });
  const acme = (v: string): Map<string, StockClosing> => new Map([["Widget", { quantity: "1", value: v, rate: "1" }]]);
  const pl = (company: number | "all", dateFrom?: string, dateTo?: string) => {
    q ??= openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
    return (q.report({ kind: "profit-loss", company, ...(dateFrom ? { dateFrom } : {}), ...(dateTo ? { dateTo } : {}) }) as ProfitLossResult).statements[0]!;
  };
  const ready = () => {
    fx = seed();
    fx.raw("UPDATE companies SET stock_synced_at = '2026-12-19T09:00:00.000Z' WHERE guid = 'g-acme'");
    fx.store.saveStockValue("g-acme", "20240331", acme("100"));
    fx.store.saveStockValue("g-acme", "20260331", acme("300.25"));
    fx.store.saveStockValue("g-acme", "20260531", acme("500"));
  };

  it("adds closing stock and takes off opening stock; an end day today or later uses the live value", () => {
    ready();
    const s = pl(fx.ids.acme, "20260401", "20270331");
    expect(s.stock).toEqual({ opening: "300.25", closing: "1334.5678" });
    expect(s.stockMissing).toBeNull();
  });
  it("two month ends: gross and net are exact", () => {
    ready();
    // May has one sale of 1000; stock went from 300.25 to 500.
    const s = pl(fx.ids.acme, "20260401", "20260531");
    expect(s).toMatchObject({ stock: { opening: "300.25", closing: "500.00" }, grossProfit: "1199.75", netProfit: "1199.75" });
  });
  it("no dates: from the stock the books opened with", () => {
    ready();
    expect(pl(fx.ids.acme).stock?.opening).toBe("100.00");
    expect(pl(fx.ids.acme, "20230101").stock?.opening).toBe("100.00");
  });
  it("a missing day leaves stock out of the profit and gives the reason", () => {
    ready();
    expect(pl(fx.ids.acme, "20260401", "20260515")).toMatchObject({ stock: null, stockMissing: { reason: "date", companies: ["Acme Ltd"] }, grossProfit: "1000.00" });
    expect(pl(fx.ids.acme, "20260401", "20260630")).toMatchObject({ stock: null, stockMissing: { reason: "reading" } });
  });
  it("a stale value is not shown", () => {
    ready();
    fx.raw("UPDATE stock_values SET stale = 1 WHERE date = '20260531'");
    expect(pl(fx.ids.acme, "20260401", "20260531").stockMissing?.reason).toBe("reading");
  });
  it("stock kept in Stock-in-Hand ledgers is not guessed from the items", () => {
    ready();
    fx.store.writeBatch({ company_guid: "g-acme", entity: "ledgers", max_alter_id: 1, records: [{ name: "Stock", parent: "Stock-in-Hand", guid: "x", alter_id: 1, closing_balance: "-5" }] as never });
    expect(pl(fx.ids.acme, "20260401", "20260531").stockMissing?.reason).toBe("by-hand");
  });
  it("all companies: one without a value holds stock back and is named; one never synced does not", () => {
    ready();
    expect(pl("all", "20260401", "20260531").stockMissing).toEqual({ reason: "reading", companies: ["Beta Traders"] });
    fx.raw("UPDATE companies SET stock_synced_at = '2026-12-19T09:00:00.000Z' WHERE guid = 'g-beta'");
    expect(pl("all", "20260401", "20260531").stock).toEqual({ opening: "300.25", closing: "500.00" });
  });
  it("analytics margins count it too", () => {
    ready();
    q = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
    const g = (q.report({ kind: "analytics", company: fx.ids.acme }) as AnalyticsResult).groups[0]!;
    expect(g.stockIncluded).toBe(true);
    // (1400 - 400 + 1334.57 - 300.25) / 1400
    expect(g.ratios.grossMarginPct).toBe("145.3");
  });
});
