import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { STOCK_COLUMNS, STOCK_NOTE, stockTotalsVisible, type StockListRow } from "@/components/stock-columns";

const row = (o: Partial<StockListRow> = {}): StockListRow => ({
  id: 1, name: "Pipe", parent: "Steel", base_units: "Nos", hsn_code: "", closing_balance: "0", closing_rate: "0", closing_value: "0", currency: "INR", company_name: "Acme", stock_synced: false, ...o,
});
const cells = (r: StockListRow) => STOCK_COLUMNS.filter((c) => ["closing_balance", "closing_rate", "closing_value"].includes(c.key)).map((c) => html(<>{c.cell(r)}</>));

describe("stock list cells", () => {
  it("all-zero row, Stock Summary not read: Not available yet", () => {
    for (const c of cells(row())) expect(c).toContain("Not available yet");
  });
  it("all-zero row, Stock Summary read: Nil", () => {
    for (const c of cells(row({ stock_synced: true }))) {
      expect(c).toContain("Nil");
      expect(c).not.toContain("Not available yet");
    }
  });
  it("a filled row shows its values either way", () => {
    const out = cells(row({ closing_balance: "4", closing_rate: "250.00", closing_value: "1000.00", stock_synced: true })).join(" ");
    expect(out).toContain("1,000.00");
    expect(out).not.toMatch(/Nil|Not available/);
  });
});

describe("stock page note and totals", () => {
  it("note is plain and says where the numbers come from", () => {
    expect(STOCK_NOTE).toBe("Shown after the first full sync, from Tally's Stock Summary report.");
    expect(STOCK_NOTE).not.toMatch(/crash/i);
  });
  it("totals show only when every listed row's company is synced", () => {
    expect(stockTotalsVisible([row({ stock_synced: true }), row({ stock_synced: true })])).toBe(true);
    expect(stockTotalsVisible([row({ stock_synced: true }), row({ stock_synced: false })])).toBe(false);
    expect(stockTotalsVisible([])).toBe(false);
  });
});
