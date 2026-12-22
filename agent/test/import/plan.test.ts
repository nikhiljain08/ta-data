import { expect, test } from "vitest";
import { readWorkbook, sampleWorkbook } from "../../src/import/excel";
import { buildPlan, partyOf, voucherKey } from "../../src/import/plan";
import type { Ledger, TallyState, Voucher, VType } from "../../src/import/types";

const state = (o: Partial<TallyState> = {}): TallyState => ({
  company: "Demo",
  groups: ["Sundry Debtors", "Sundry Creditors", "Sales Accounts", "Purchase Accounts", "Indirect Expenses", "Duties & Taxes"],
  ledgerNames: ["Cash", "ABC Traders", "Sales", "XYZ Supply", "Purchase"],
  voucherTypes: ["Sales", "Purchase", "Payment", "Receipt"].map((name) => ({ name, automatic: false })),
  vouchers: [], ...o,
});
const voucher = (type: VType, dr: [string, number][], cr: [string, number][], o: Partial<Voucher> = {}): Voucher => ({
  row: 2, ref: "V1", date: "20261201", type, number: "1",
  lines: [...dr.map(([ledger, p]) => ({ row: 2, ledger, paise: p, debit: true })), ...cr.map(([ledger, p]) => ({ row: 3, ledger, paise: p, debit: false }))], ...o,
});
const sale = (o: Partial<Voucher> = {}) => voucher("Sales", [["ABC Traders", 100]], [["Sales", 100]], o);
const ledger = (name: string, group = "Sundry Debtors"): Ledger => ({ row: 2, name, group, openingPaise: 0 });
const plan = (i: { ledgers?: Ledger[]; vouchers?: Voucher[] }, s = state(), done = new Set<string>(), any = new Set<string>(), unknown = new Set<string>()) =>
  buildPlan({ ledgers: i.ledgers ?? [], vouchers: i.vouchers ?? [], errors: [] }, s, done, any, unknown);
const statuses = (p: ReturnType<typeof plan>) => p.items.map((i) => i.status);

test("unbalanced voucher", () => {
  const p = plan({ vouchers: [voucher("Sales", [["ABC Traders", 118000]], [["Sales", 109000]])] });
  expect(p.errors[0]!.message).toContain("1180.00");
  expect(p.errors[0]!.message).toContain("1090.00");
});
test("one line only, unknown group, unknown ledger", () => {
  expect(plan({ vouchers: [voucher("Sales", [["ABC Traders", 1]], [])] }).errors.length).toBeGreaterThan(0);
  expect(plan({ ledgers: [ledger("N", "Nope")] }).errors[0]).toMatchObject({ column: "Group" });
  expect(plan({ vouchers: [voucher("Sales", [["ABC Traders", 1]], [["Sales A/c", 1]])] }).errors[0]).toMatchObject({ column: "Ledger", row: 3 });
});
test("a ledger from the sheet can be used by a voucher", () => {
  expect(plan({ ledgers: [ledger("New One")], vouchers: [voucher("Sales", [["new one", 1]], [["Sales", 1]])] }).errors).toEqual([]);
});
test("two debit lines on Sales is an error", () => {
  expect(plan({ vouchers: [voucher("Sales", [["ABC Traders", 1], ["Cash", 1]], [["Sales", 2]])] }).errors[0]!.message).toContain("one debit");
});
test("ledger already in Tally is skipped, also when asked to send anyway", () => {
  const first = plan({ ledgers: [ledger(" abc  traders ")] });
  expect(statuses(first)).toEqual(["skip"]);
  expect(statuses(plan({ ledgers: [ledger(" abc  traders ")] }, state(), new Set(), new Set([first.items[0]!.key])))).toEqual(["skip"]);
});
test("same ledger twice in the sheet is an error", () => {
  expect(plan({ ledgers: [ledger("A"), ledger("a ")] }).errors).toHaveLength(1);
});
test("run log skips, send anyway overrides, unknown cannot be overridden", () => {
  const key = voucherKey("Demo", sale(), 1);
  expect(statuses(plan({ vouchers: [sale()] }, state(), new Set([key])))).toEqual(["skip"]);
  expect(statuses(plan({ vouchers: [sale()] }, state(), new Set([key]), new Set([key])))).toEqual(["new"]);
  expect(statuses(plan({ vouchers: [sale()] }, state(), new Set(), new Set([key]), new Set([key])))).toEqual(["skip"]);
});
test("two identical vouchers have different keys", () => {
  const p = plan({ vouchers: [sale(), sale({ ref: "V2" })] });
  expect(p.items[0]!.key).not.toBe(p.items[1]!.key);
});
const inTally = (date: string, o = {}) => state({ vouchers: [{ date, type: "Sales", number: "1", reference: "", party: "ABC Traders", paise: 999, ...o }] });
test("same number in the same April-March year is skipped", () => {
  expect(statuses(plan({ vouchers: [sale()] }, inTally("20260401")))).toEqual(["skip"]);
  expect(statuses(plan({ vouchers: [sale()] }, inTally("20270331")))).toEqual(["skip"]);
  expect(statuses(plan({ vouchers: [sale()] }, inTally("20260331")))).toEqual(["new"]);
});
test("automatic numbering ignores the number", () => {
  const s = inTally("20261115");
  s.voucherTypes = [{ name: "Sales", automatic: true }];
  expect(statuses(plan({ vouchers: [sale()] }, s))).toEqual(["new"]);
});
test("purchase matches reference and party", () => {
  const v = voucher("Purchase", [["Purchase", 100]], [["XYZ Supply", 100]]);
  const s = (party: string) => state({ vouchers: [{ date: "20261115", type: "Purchase", number: "9", reference: "1", party, paise: 1 }] });
  expect(statuses(plan({ vouchers: [v] }, s("XYZ Supply")))).toEqual(["skip"]);
  expect(statuses(plan({ vouchers: [v] }, s("Other")))).toEqual(["new"]);
});
test("same type, date, party and total is a warning", () => {
  expect(statuses(plan({ vouchers: [sale()] }, inTally("20261201", { number: "7", paise: 100 })))).toEqual(["warn"]);
});
test("party line per type", () => {
  expect(partyOf(voucher("Receipt", [["Cash", 1]], [["ABC", 1]]))).toBe("ABC");
  expect(partyOf(voucher("Payment", [["XYZ", 1]], [["Cash", 1]]))).toBe("XYZ");
});
test("the sample has no errors on a new company", async () => {
  const p = buildPlan(await readWorkbook(await sampleWorkbook()), state({ ledgerNames: ["Cash"] }), new Set(), new Set(), new Set());
  expect(p.errors).toEqual([]);
  expect(statuses(p)).toEqual(Array(9).fill("new"));
});
