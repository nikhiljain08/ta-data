import { describe, expect, it } from "vitest";
import { adaptLedger, adaptVoucher } from "@/lib/local/detail-adapt";

const voucher = (balanced: boolean) => ({
  row: { voucher_number: "S/1", voucher_type: "Sales", date: "20260401", party_ledger: "Mock Party", narration: "n", company_id: 1, guid: "g", alter_id: 5, synced_at: "2026-04-02T00:00:00Z" },
  lists: {
    ledgerEntries: [
      { id: 1, ledger_name: "Mock Party", is_deemed_positive: true, amount: "1180.00" },
      { id: 2, ledger_name: "Sales", is_deemed_positive: false, amount: "1000.00" },
    ],
    inventoryEntries: [{ id: 3, stock_item_name: "Item", is_deemed_positive: false, quantity: "2", rate: "500.00", amount: "1000.00", godown_name: "Main" }],
    gst: [{ id: 4, hsn_code: "1001", gst_type: "Taxable", taxable_value: "1000.00", igst_amount: "180.00", cgst_amount: "0", sgst_amount: "0" }],
  },
  balance: balanced
    ? { debit: "1180.00", credit: "1180.00", difference: "0.00", balanced: true }
    : { debit: "1180.00", credit: "1000.00", difference: "180.00", balanced: false },
});

describe("adaptVoucher", () => {
  it("keeps old fields and adds text fields", () => {
    const v = adaptVoucher(voucher(true), 7, "Mock Co");
    expect(v.total_amount).toBe(1180);
    expect(v.date_raw).toBe("20260401");
    expect(v.date).toBe("2026-04-01");
    expect(v.ledger_entries[0].amount).toBe(1180);
    expect(v.ledger_entries[0].amount_text).toBe("1180.00");
    expect(v.inventory_entries[0].quantity_text).toBe("2");
    expect(v.gst_details[0].igst_text).toBe("180.00");
    expect(v.balance.balanced).toBe(true);
  });
  it("passes an unbalanced difference through", () => {
    const v = adaptVoucher(voucher(false), 7, "Mock Co");
    expect(v.balance).toEqual({ debit: "1180.00", credit: "1000.00", difference: "180.00", balanced: false });
  });
});

describe("adaptLedger", () => {
  const d = {
    row: { name: "Mock Party", parent: "Sundry Debtors", company_id: 1, opening_balance: "-100.00", closing_balance: "-120000.00", guid: "g", address: ["a"] },
    lists: { recentVouchers: [{ id: 9, voucher_number: "S/1", voucher_type: "Sales", date: "20260401", party_ledger: "Mock Party", amount: "1180.00", is_deemed_positive: true, is_cancelled: false }] },
    voucherCount: 12,
  };
  it("adds text balances, count and recent vouchers", () => {
    const l = adaptLedger(d, "Mock Co");
    expect(l.closing_balance_text).toBe("-120000.00");
    expect(l.opening_balance_text).toBe("-100.00");
    expect(l.voucher_count).toBe(12);
    expect(l.recent_vouchers[0]).toMatchObject({ id: 9, number: "S/1", side: "Dr", amount_text: "1180.00", date_raw: "20260401" });
  });
  it("no recent vouchers gives empty list", () => {
    expect(adaptLedger({ ...d, lists: {} }, "Mock Co").recent_vouchers).toEqual([]);
  });
});
