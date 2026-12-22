import { describe, expect, it } from "vitest";
import { adaptPoDetail, adaptPoRow, poStatus } from "@/lib/local/po-adapt";

const raw = { id: 3, company_id: 1, company_name: "Acme (mock)", currency: "INR", voucher_number: "PO-1", date: "20261101", party_ledger: "Sup A", narration: "n", order_due_date: "20261201", amount: "190000.00", ordered_qty: "250", billed_qty: "0", pending_qty: "250", item_count: 2, is_cancelled: false, is_optional: false };

describe("adaptPoRow", () => {
  it("keeps strings and counts", () => {
    expect(adaptPoRow(raw)).toEqual({ id: 3, company: "Acme (mock)", currency: "INR", number: "PO-1", date: "20261101", party: "Sup A", narration: "n", dueDate: "20261201", amount: "190000.00", billed: "0", pending: "250", itemCount: 2, cancelled: false, optional: false, status: "not-billed" });
  });
});

describe("poStatus", () => {
  const s = (o: Partial<{ cancelled: boolean; optional: boolean; billed: string; pending: string }>) => poStatus({ cancelled: false, optional: false, billed: "0", pending: "10", ...o });
  it("cancelled wins", () => expect(s({ cancelled: true, pending: "0" })).toBe("cancelled"));
  it("optional next", () => expect(s({ optional: true })).toBe("optional"));
  it("fully billed when nothing is pending", () => expect(s({ billed: "10", pending: "0.000" })).toBe("billed"));
  it("part billed", () => expect(s({ billed: "4", pending: "6" })).toBe("part-billed"));
  it("not billed", () => expect(s({})).toBe("not-billed"));
});

describe("adaptPoDetail", () => {
  const d = { row: { ...raw, guid: "g", alter_id: 4, synced_at: "2026-12-20T10:00:00Z" }, lists: { items: [
    { id: 1, stock_item_name: "Cement", quantity: "200", billed_qty: "40", pending_qty: "160", rate: "380.00", amount: "76000.00", godown_name: "Site A" },
    { id: 2, stock_item_name: "TMT Steel", quantity: "5", billed_qty: "5", pending_qty: "0", rate: "62000.00", amount: "310000.00", godown_name: "" },
  ] } };
  it("header and items keep exact strings", () => {
    const p = adaptPoDetail(d);
    expect(p).toMatchObject({ id: 3, number: "PO-1", party: "Sup A", dueDate: "20261201", amount: "190000.00", status: "part-billed", guid: "g", alterId: 4 });
    expect(p.items[0]).toEqual({ id: 1, item: "Cement", quantity: "200", billed: "40", pending: "160", rate: "380.00", amount: "76000.00", godown: "Site A" });
    expect(p.items).toHaveLength(2);
  });
});
