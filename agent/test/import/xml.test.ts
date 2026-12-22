import { expect, test } from "vitest";
import type { Voucher } from "../../src/import/types";
import { ledgerXml, parseReply, voucherXml } from "../../src/import/xml";

const v: Voucher = { row: 2, ref: "1", date: "20261201", type: "Sales", number: "S-1", narration: "a <b>", lines: [
  { row: 2, ledger: "A & Co", paise: 118000, debit: true }, { row: 3, ledger: "Sales", paise: 118000, debit: false }] };

test("voucher XML", () => {
  const x = voucherXml("Demo & Co", v);
  expect(x).toContain("<TALLYREQUEST>Import Data</TALLYREQUEST>");
  expect(x).toContain("<REPORTNAME>Vouchers</REPORTNAME>");
  expect(x).toContain("<SVCURRENTCOMPANY>Demo &amp; Co</SVCURRENTCOMPANY>");
  expect(x).toContain('ACTION="Create"');
  expect(x).toContain("<LEDGERNAME>A &amp; Co</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-1180.00</AMOUNT>");
  expect(x).toContain("<LEDGERNAME>Sales</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>1180.00</AMOUNT>");
  expect(x).toContain("<PARTYLEDGERNAME>A &amp; Co</PARTYLEDGERNAME>");
  expect(x).toContain("<VOUCHERNUMBER>S-1</VOUCHERNUMBER>");
  expect(x).not.toMatch(/ACTION="(Alter|Delete)"|<b>/);
});
test("purchase number is the supplier's reference", () => {
  const x = voucherXml("D", { ...v, type: "Purchase" });
  expect(x).toContain("<REFERENCE>S-1</REFERENCE>");
  expect(x).not.toContain("<VOUCHERNUMBER>");
});
test("ledger XML", () => {
  const x = ledgerXml("D", { row: 2, name: 'A "1"', group: "Sundry Debtors", openingPaise: -500000, gstin: "27X", gstType: "Regular", address: "Pune", state: "Maharashtra" });
  expect(x).toContain("<REPORTNAME>All Masters</REPORTNAME>");
  expect(x).toContain('<LEDGER NAME="A &quot;1&quot;" ACTION="Create">');
  for (const part of ["<PARENT>Sundry Debtors</PARENT>", "<OPENINGBALANCE>-5000.00</OPENINGBALANCE>", "<PARTYGSTIN>27X</PARTYGSTIN>",
    "<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>", "<ADDRESS.LIST TYPE=\"String\"><ADDRESS>Pune</ADDRESS></ADDRESS.LIST>", "<LEDSTATENAME>Maharashtra</LEDSTATENAME>"]) expect(x).toContain(part);
});
const reply = (body: string) => parseReply(`<RESPONSE>${body}</RESPONSE>`);
test("replies", () => {
  expect(reply("<CREATED>1</CREATED><ALTERED>0</ALTERED><ERRORS>0</ERRORS>")).toEqual({ ok: true });
  expect(reply("<LINEERROR>No ledger &apos;X&apos;</LINEERROR><CREATED>0</CREATED><ERRORS>1</ERRORS>")).toEqual({ ok: false, sure: true, reason: "No ledger 'X'" });
  expect(reply("<CREATED>1</CREATED><ERRORS>0</ERRORS><EXCEPTIONS>1</EXCEPTIONS>").ok).toBe(false);
  expect(reply("<CREATED>0</CREATED><ALTERED>1</ALTERED><ERRORS>0</ERRORS>")).toEqual({ ok: false, sure: false, reason: "Tally changed an existing record. Check it." });
  expect(parseReply("").ok).toBe(false);
  expect(parseReply("hello").ok).toBe(false);
});
