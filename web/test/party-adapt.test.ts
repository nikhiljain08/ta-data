import { describe, expect, it } from "vitest";
import { adaptParty } from "@/lib/local/party-adapt";

const row = { ledger_id: 7, name: "Cust A", company_name: "Acme", currency: "INR", state: "MH", gstin: "27AAAAA0000A1Z5", closing_balance: "-1000.50", balance: "1000.50", billed: "2512.00", voucher_count: 3, last_date: "20270101" };

describe("adaptParty", () => {
  it("keeps exact strings and the Tally-signed balance", () => {
    expect(adaptParty(row)).toEqual({ id: 7, name: "Cust A", company: "Acme", currency: "INR", state: "MH", gstin: "27AAAAA0000A1Z5", balance: "-1000.50", billed: "2512.00", voucherCount: 3, lastDate: "20270101" });
  });
  it("party with no ledger row", () => {
    const p = adaptParty({ ...row, ledger_id: null, closing_balance: null, balance: null, gstin: null, state: null });
    expect(p).toMatchObject({ id: null, balance: null, gstin: "", state: "" });
  });
});
