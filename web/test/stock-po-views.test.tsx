import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { StockTable } from "@/components/stock-view";
import { StockItemDetail } from "@/components/stock-item-detail";
import { PoTable } from "@/components/purchase-orders-view";
import { PurchaseOrderDetail } from "@/components/purchase-order-detail";
import { adaptPoRow, adaptPoDetail } from "@/lib/local/po-adapt";
import { adaptStockDetail, adaptStockRow } from "@/lib/local/stock-adapt";

const sraw = { id: 4, company_name: "Acme (mock)", currency: "INR", name: "Cement", parent: "Materials", category: "", base_units: "Bag", hsn_code: "2523", closing_balance: "125000", closing_rate: "380.50", closing_value: "47562500.00" };

describe("StockTable", () => {
  it("shows quantity with unit, rate, value in Indian grouping, and a link to the item", () => {
    const out = html(<StockTable rows={[adaptStockRow(sraw)]} />);
    expect(out).toContain("1,25,000");
    expect(out).toContain("Bag");
    expect(out).toContain("₹380.50");
    expect(out).toContain("₹4,75,62,500.00");
    expect(out).toContain('href="/stock-item/4"');
    expect(out).toContain("Acme (mock)");
  });
  it("unfilled stock says Not available yet instead of zero (D64)", () => {
    const out = html(<StockTable rows={[adaptStockRow({ ...sraw, closing_balance: "0", closing_rate: "0", closing_value: "0" })]} />);
    expect(out).toContain("Not available yet");
    expect(out).not.toContain("₹0.00");
  });
  it("another currency is named, not added in", () => {
    expect(html(<StockTable rows={[adaptStockRow({ ...sraw, currency: "USD" })]} />)).toContain("USD");
  });
});

describe("StockItemDetail", () => {
  const d = adaptStockDetail({
    row: { ...sraw, opening_balance: "100", opening_rate: "350.00", opening_value: "35000.00", gst_applicable: "Applicable", gst_type_of_supply: "Goods", description: "", guid: "g1", alter_id: 12, synced_at: "2026-12-20T10:00:00Z" },
    lists: { recentVouchers: [{ id: 9, voucher_number: "P-1", voucher_type: "Purchase", date: "20261201", party_ledger: "Sup A", is_cancelled: false, is_optional: false, quantity: "-50", rate: "380.00", amount: "-19000.00", godown_name: "Site A", is_deemed_positive: true }] },
    voucherCount: 45,
  });
  it("shows levels, movements linked to vouchers and the cap note", () => {
    const out = html(<StockItemDetail item={d} />);
    expect(out).toContain("Cement");
    expect(out).toContain("₹4,75,62,500.00");
    expect(out).toContain('href="/voucher/9"');
    expect(out).toContain("01 Dec 2026");
    expect(out).toContain("In");
    expect(out).toContain("Showing the latest 1 of 45");
    expect(out).toContain('href="/stock"');
    expect(out).not.toContain("-50");
  });
  it("no data: levels say Not available yet", () => {
    const empty = adaptStockDetail({ row: { ...sraw, opening_balance: "0", opening_rate: "0", opening_value: "0", closing_balance: "0", closing_rate: "0", closing_value: "0" }, lists: {}, voucherCount: 0 });
    const out = html(<StockItemDetail item={empty} />);
    expect(out).toContain("Not available yet");
    expect(out).toContain("No vouchers yet");
  });
  it("has no write controls", () => {
    expect(html(<StockItemDetail item={d} />)).not.toMatch(/<form|Edit|Delete|Create/);
  });
});

const praw = { id: 3, company_name: "Acme (mock)", currency: "INR", voucher_number: "PO-1", date: "20261101", party_ledger: "Sup A", narration: "", order_due_date: "20261201", amount: "1900000.00", ordered_qty: "250", billed_qty: "40", pending_qty: "210", item_count: 2, is_cancelled: false, is_optional: false };

describe("PoTable", () => {
  it("number links to the order; shows party, dates, items, status, amount", () => {
    const out = html(<PoTable rows={[adaptPoRow(praw)]} />);
    expect(out).toContain('href="/purchase-order/3"');
    expect(out).toContain("PO-1");
    expect(out).toContain("Sup A");
    expect(out).toContain("01 Nov 2026");
    expect(out).toContain("01 Dec 2026");
    expect(out).toContain("Part billed");
    expect(out).toContain("₹19,00,000.00");
  });
  it("cancelled order is labelled, not hidden", () => {
    expect(html(<PoTable rows={[adaptPoRow({ ...praw, is_cancelled: true })]} />)).toContain("Cancelled");
  });
  it("no due date shows a dash", () => {
    expect(html(<PoTable rows={[adaptPoRow({ ...praw, order_due_date: "" })]} />)).toContain("—");
  });
});

describe("PurchaseOrderDetail", () => {
  const po = adaptPoDetail({ row: { ...praw, narration: "Site cement", guid: "g", alter_id: 2, synced_at: "2026-12-20T10:00:00Z" }, lists: { items: [
    { id: 1, stock_item_name: "Cement", quantity: "200", billed_qty: "40", pending_qty: "160", rate: "380.00", amount: "76000.00", godown_name: "Site A" },
  ] } });
  it("shows header, items with pending quantity and the total", () => {
    const out = html(<PurchaseOrderDetail po={po} />);
    expect(out).toContain("PO-1");
    expect(out).toContain("Sup A");
    expect(out).toContain("Site cement");
    expect(out).toContain("Cement");
    expect(out).toContain("160");
    expect(out).toContain("₹76,000.00");
    expect(out).toContain("₹19,00,000.00");
    expect(out).toContain('href="/purchase-orders"');
    expect(out).toContain("Part billed");
  });
  it("read-only: no form or write buttons", () => {
    expect(html(<PurchaseOrderDetail po={po} />)).not.toMatch(/<form|Edit|Delete|Create/);
  });
});
