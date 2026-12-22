import { describe, expect, it } from "vitest";
import { adaptStockDetail, adaptStockRow, filterStock, sortStock, stockHasData, stockCellState, type StockRow } from "@/lib/local/stock-adapt";

const raw = { id: 4, company_id: 1, company_name: "Acme (mock)", currency: "INR", name: "Cement", parent: "Materials", category: "Bulk", base_units: "Bag", hsn_code: "2523", closing_balance: "1250", closing_rate: "380.50", closing_value: "475625.00" };

describe("adaptStockRow", () => {
  it("keeps exact decimal strings", () => {
    expect(adaptStockRow(raw)).toEqual({ id: 4, company: "Acme (mock)", currency: "INR", name: "Cement", group: "Materials", category: "Bulk", unit: "Bag", hsn: "2523", balance: "1250", rate: "380.50", value: "475625.00", synced: false });
  });
  it("nulls become empty text / zero", () => {
    const r = adaptStockRow({ id: 1, name: "X", parent: null, closing_balance: null, closing_rate: null, closing_value: null });
    expect(r).toMatchObject({ group: "", unit: "", balance: "0", rate: "0", value: "0" });
  });
});

describe("stockCellState (D64 + real zero)", () => {
  const zero = { balance: "0", rate: "0.00", value: "0.00" };
  it("values show as values, synced or not", () => {
    expect(stockCellState({ balance: "5", rate: "0", value: "0" }, false)).toBe("values");
    expect(stockCellState({ balance: "5", rate: "0", value: "0" }, true)).toBe("values");
  });
  it("an all-zero item is Nil once the Stock Summary was read, Not available yet before", () => {
    expect(stockCellState(zero, true)).toBe("nil");
    expect(stockCellState(zero, false)).toBe("na");
  });
  it("the row adapter carries the agent's stock_synced flag", () => {
    expect(adaptStockRow({ ...raw, stock_synced: true }).synced).toBe(true);
    expect(adaptStockRow({ ...raw, stock_synced: false }).synced).toBe(false);
    expect(adaptStockRow(raw).synced).toBe(false);
  });
  it("the detail counts as having data once synced (a zero is then a real zero)", () => {
    const z = { ...raw, opening_balance: "0", opening_rate: "0", opening_value: "0", closing_balance: "0", closing_rate: "0", closing_value: "0" };
    expect(adaptStockDetail({ row: z, lists: {} }).hasData).toBe(false);
    expect(adaptStockDetail({ row: { ...z, stock_synced: true }, lists: {} }).hasData).toBe(true);
  });
});

describe("stockHasData (D64)", () => {
  it("is false when quantity, rate and value are all zero", () => {
    expect(stockHasData({ balance: "0", rate: "0.00", value: "0.00" })).toBe(false);
  });
  it("is true when any is filled", () => {
    expect(stockHasData({ balance: "5", rate: "0", value: "0" })).toBe(true);
    expect(stockHasData({ balance: "0", rate: "0", value: "10.00" })).toBe(true);
  });
});

const rows: StockRow[] = [
  { ...adaptStockRow(raw) },
  { ...adaptStockRow({ ...raw, id: 5, name: "Red Bricks", parent: "Hardware", hsn_code: "6901", closing_balance: "20", closing_value: "9007199254740993.02" }) },
  { ...adaptStockRow({ ...raw, id: 6, name: "Sand", parent: "Materials", hsn_code: "2505", closing_balance: "0", closing_rate: "0", closing_value: "0" }) },
];

describe("filterStock", () => {
  it("matches name, group, category and HSN, case-insensitively", () => {
    expect(filterStock(rows, "BRICK").map((r) => r.id)).toEqual([5]);
    expect(filterStock(rows, "materials").map((r) => r.id)).toEqual([4, 6]);
    expect(filterStock(rows, "2505").map((r) => r.id)).toEqual([6]);
    expect(filterStock(rows, "bulk")).toHaveLength(3);
  });
  it("empty search keeps all; % is plain text", () => {
    expect(filterStock(rows, "  ")).toHaveLength(3);
    expect(filterStock(rows, "%")).toHaveLength(0);
  });
});

describe("sortStock", () => {
  it("name ascending", () => expect(sortStock(rows, "name").map((r) => r.name)).toEqual(["Cement", "Red Bricks", "Sand"]));
  it("value descending is exact; items without data go last", () => {
    expect(sortStock(rows, "value").map((r) => r.id)).toEqual([5, 4, 6]);
  });
  it("does not change the input", () => {
    const copy = [...rows];
    sortStock(rows, "value");
    expect(rows).toEqual(copy);
  });
});

describe("adaptStockDetail", () => {
  const d = {
    row: { id: 4, company_id: 1, company_name: "Acme (mock)", currency: "INR", name: "Cement", parent: "Materials", category: "", base_units: "Bag", gst_applicable: "Applicable", gst_type_of_supply: "Goods", hsn_code: "2523", description: "", opening_balance: "0", opening_rate: "0", opening_value: "0", closing_balance: "1250", closing_rate: "380.50", closing_value: "475625.00", guid: "g1", alter_id: 12, synced_at: "2026-12-20T10:00:00Z" },
    lists: { recentVouchers: [
      { id: 9, voucher_number: "P-1", voucher_type: "Purchase", date: "20261201", party_ledger: "Sup A", is_cancelled: false, is_optional: false, quantity: "-50", rate: "380.00", amount: "-19000.00", godown_name: "Site A", is_deemed_positive: true },
      { id: 8, voucher_number: "S-1", voucher_type: "Sales", date: "20261130", party_ledger: "", is_cancelled: true, is_optional: false, quantity: "10", rate: "400.00", amount: "4000.00", godown_name: "", is_deemed_positive: false },
    ] },
    voucherCount: 31,
  };
  it("carries levels as strings, and movements with direction", () => {
    const s = adaptStockDetail(d);
    expect(s).toMatchObject({ id: 4, name: "Cement", unit: "Bag", closingBalance: "1250", closingValue: "475625.00", hasData: true, voucherCount: 31, guid: "g1", alterId: 12 });
    expect(s.recent[0]).toEqual({ id: 9, number: "P-1", type: "Purchase", date: "20261201", party: "Sup A", quantity: "50", rate: "380.00", amount: "19000.00", godown: "Site A", direction: "in", cancelled: false, optional: false });
    expect(s.recent[1]).toMatchObject({ direction: "out", cancelled: true, party: "" });
  });
  it("hasData false when nothing is filled", () => {
    const s = adaptStockDetail({ ...d, row: { ...d.row, closing_balance: "0", closing_rate: "0", closing_value: "0" } });
    expect(s.hasData).toBe(false);
  });
});
