import { afterEach, describe, expect, it } from "vitest";
import { QueryInputError, openReader } from "../src/main/query";
import type { QueryApi } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: (QueryApi & { close(): void }) | undefined;
afterEach(() => {
  q?.close();
  q = undefined;
  fx?.close();
});
const open = () => {
  fx = seed();
  q = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
  return q;
};
const idOf = (sql: string, ...p: string[]) => (fx.store.selectAll(sql, ...p)[0] as { id: number }).id;
const voucherId = (no: string) => idOf("SELECT id FROM vouchers WHERE voucher_number = ?", no);

describe("voucher detail", () => {
  it("header, ledger legs, stock lines, GST, and an exact balance check", () => {
    const qq = open();
    const d = qq.detail({ kind: "voucher", company: "all", id: voucherId("S-1") })!;
    expect(d.kind).toBe("voucher");
    expect(d.row).toMatchObject({ voucher_number: "S-1", voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", narration: "narr S-1", company_name: "Acme Ltd", currency: "INR", is_cancelled: false });
    expect(d.lists.ledgerEntries).toHaveLength(3);
    expect(d.lists.ledgerEntries![0]).toMatchObject({ ledger_name: "Cust A", amount: "-1180.00", is_deemed_positive: true });
    expect(d.lists.inventoryEntries).toEqual([expect.objectContaining({ stock_item_name: "Widget", quantity: "10.00", rate: "100.00", amount: "1000.00", godown_name: "Main" })]);
    expect(d.lists.gst).toEqual([expect.objectContaining({ hsn_code: "8471", taxable_value: "1000.00", cgst_amount: "90.00", sgst_amount: "90.00", igst_amount: "0.00", gst_type: "Intra" })]);
    // Debit and credit use absolute amounts by side, as the old dashboard did.
    expect(d.balance).toEqual({ debit: "1180.00", credit: "1180.00", difference: "0.00", balanced: true });
  });

  it("flags an unbalanced voucher with the exact difference", () => {
    const qq = open();
    fx.raw("UPDATE voucher_ledger_entries SET amount = 10000 WHERE ledger_name = 'Output GST' AND voucher_id = ?", voucherId("S-1"));
    const d = qq.detail({ kind: "voucher", company: "all", id: voucherId("S-1") })!;
    expect(d.balance).toMatchObject({ debit: "1180.00", credit: "1001.00", difference: "179.00", balanced: false });
  });

  it("returns null for an id that does not exist, or one that belongs to another company", () => {
    const qq = open();
    expect(qq.detail({ kind: "voucher", company: "all", id: 99999 })).toBeNull();
    expect(qq.detail({ kind: "voucher", company: fx.ids.beta, id: voucherId("S-1") })).toBeNull();
    expect(qq.detail({ kind: "voucher", company: fx.ids.acme, id: voucherId("S-1") })).not.toBeNull();
  });
});

describe("ledger detail", () => {
  it("the ledger and its most recent vouchers, newest first, with the count", () => {
    const qq = open();
    const id = idOf("SELECT id FROM ledgers WHERE name = 'Cust A'");
    const d = qq.detail({ kind: "ledger", company: fx.ids.acme, id })!;
    expect(d.row).toMatchObject({ name: "Cust A", parent: "Sundry Debtors", closing_balance: "-1000.50", balance: "1000.50", gstin: "27AAAAA0000A1Z5", address: [], company_name: "Acme Ltd" });
    expect(d.voucherCount).toBe(7);
    const recent = d.lists.recentVouchers!;
    expect(recent.map((v) => v.voucher_number)).toEqual(["S-FUT", "R-1", "S-4", "S-3", "SR-1", "S-1", "S-OLD"]);
    expect(recent[1]).toMatchObject({ voucher_type: "Receipt", date: "20260901", amount: "1000.00", is_deemed_positive: false });
  });

  it("recent vouchers are capped at 20 but the count is the true number", () => {
    const qq = open();
    const rows = Array.from({ length: 30 }, (_, i) => ({
      voucher_number: `X-${i}`, voucher_type: "Journal", date: `2026${String(1 + (i % 9)).padStart(2, "0")}15`, party_ledger: "Cust B",
      ledger_entries: [{ ledger_name: "Cust B", is_deemed_positive: true, amount: "-1" }],
    }));
    fx.store.writeBatch({ company_guid: "g-acme", entity: "vouchers", max_alter_id: 20, records: rows as never });
    const id = idOf("SELECT id FROM ledgers WHERE name = 'Cust B'");
    const d = qq.detail({ kind: "ledger", company: "all", id })!;
    expect(d.voucherCount).toBe(31);
    expect(d.lists.recentVouchers).toHaveLength(20);
  });

  it("address comes back as a list", () => {
    const qq = open();
    fx.raw(`UPDATE ledgers SET address = '["1 Main Rd","Pune"]' WHERE name = 'Cust A'`);
    const d = qq.detail({ kind: "ledger", company: "all", id: idOf("SELECT id FROM ledgers WHERE name = 'Cust A'") })!;
    expect(d.row.address).toEqual(["1 Main Rd", "Pune"]);
  });
});

describe("stock item detail", () => {
  it("the item and the vouchers that move it", () => {
    const qq = open();
    const d = qq.detail({ kind: "stock-item", company: "all", id: idOf("SELECT id FROM stock_items WHERE name = 'Widget'") })!;
    expect(d.row).toMatchObject({ name: "Widget", closing_value: "1234.5678", hsn_code: "8471" });
    expect(d.voucherCount).toBe(1);
    expect(d.lists.recentVouchers).toEqual([expect.objectContaining({ voucher_number: "S-1", quantity: "10.00", rate: "100.00", amount: "1000.00" })]);
  });
});

describe("purchase order detail", () => {
  it("header and items with pending quantity", () => {
    const qq = open();
    const d = qq.detail({ kind: "purchase-order", company: "all", id: idOf("SELECT id FROM purchase_orders WHERE voucher_number = 'PO-1'") })!;
    expect(d.row).toMatchObject({ voucher_number: "PO-1", party_ledger: "Supp A", order_due_date: "20260901", amount: "1100.00" });
    expect(d.lists.items).toHaveLength(2);
    expect(d.lists.items![0]).toMatchObject({ stock_item_name: "Widget", quantity: "100.00", billed_qty: "40.00", pending_qty: "60.00", rate: "10.00", amount: "1000.00" });
  });
});

describe("detail input is validated", () => {
  it("rejects unknown kinds and bad ids", () => {
    const qq = open();
    expect(() => qq.detail({ kind: "company" as "ledger", company: "all", id: 1 })).toThrow(QueryInputError);
    expect(() => qq.detail({ kind: "ledger", company: "all", id: 0 })).toThrow(QueryInputError);
    expect(() => qq.detail(null as never)).toThrow(QueryInputError);
  });
});

describe("drill-down queries use an index (no full scan of the entry tables)", () => {
  it.each([
    ["voucher_ledger_entries", "ledger_name"],
    ["voucher_inventory_entries", "stock_item_name"],
  ])("%s by company and %s", (table, col) => {
    open();
    const plan = fx.store.selectAll(`EXPLAIN QUERY PLAN SELECT voucher_id FROM ${table} WHERE company_id = 1 AND ${col} = 'x'`) as { detail: string }[];
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/USING (COVERING )?INDEX \w+_(ledger|item)_idx/);
  });
});
