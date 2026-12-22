import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { expect, test } from "vitest";
import { readWorkbook } from "../src/excel";
import { buildPlan, voucherKey } from "../src/plan";
import { openRunLog } from "../src/runlog";
import { startServer } from "../src/server";
import { readState } from "../src/state";
import { tallyClient } from "../src/tally";
import type { TallyState, Voucher } from "../src/types";
import { toPaise } from "../src/values";
import { parseReply } from "../src/xml";
import { startFakeTally } from "./fake-tally";
import { book, sale } from "./helpers";

test("C1: a second tab cannot change what the first tab sends", async () => {
  const fake = await startFakeTally({ ledgers: ["Cash", "ABC Traders", "Sales", "CGST", "SGST"].map((name) => ({ name })) });
  const dir = mkdtempSync(join(tmpdir(), "imp-"));
  writeFileSync(join(dir, "p.html"), "__TOKEN__");
  const s = await startServer({ tally: tallyClient(fake.port, 500), log: openRunLog(join(dir, "r")), port: 0, page: join(dir, "p.html") });
  const token = await (await fetch(s.url)).text();
  const post = (path: string, body: Buffer | object) => fetch(s.url + path, { method: "POST", headers: { "x-token": token }, body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body) });
  const a = await (await post("api/check?company=Demo", await book([], sale("A", "A-1")))).json() as any;
  const b = await (await post("api/check?company=Demo", await book([], sale("B", "B-1")))).json() as any;
  expect(a.id).not.toBe(b.id);
  expect((await post("api/plan", { id: a.id, sendAnyway: [] })).status).toBe(409);
  expect((await post("api/send", { id: a.id, confirm: "Demo", sendAnyway: [] })).status).toBe(409);
  expect((await post("api/send", { confirm: "Demo", sendAnyway: [] })).status).toBe(409);
  expect(fake.requests.filter((x) => x.includes("Import Data"))).toHaveLength(0);
  await s.close(); await fake.close();
});

test("C2: only a clear refusal is 'failed'; anything unclear is not sure", () => {
  const sure = (x: string) => { const r = parseReply(x); return r.ok ? "ok" : r.sure ? "failed" : "unknown"; };
  expect(sure("<RESPONSE><LINEERROR>no ledger</LINEERROR><CREATED>0</CREATED></RESPONSE>")).toBe("failed");
  expect(sure("<RESPONSE><CREATED>0</CREATED><ERRORS>1</ERRORS></RESPONSE>")).toBe("failed");
  for (const x of ["", "<html>busy</html>", "<RESPONSE><CREATED>0</CRE", "<RESPONSE>Unknown Request</RESPONSE>",
    "<RESPONSE><ALTERED>1</ALTERED></RESPONSE>", "<RESPONSE><CREATED>1</CREATED><EXCEPTIONS>1</EXCEPTIONS></RESPONSE>",
    "<RESPONSE><CREATED>1</CREATED><LINEERROR>x</LINEERROR></RESPONSE>"]) expect(sure(x), x).toBe("unknown");
});

const state = (o: Partial<TallyState> = {}): TallyState => ({
  company: "D", groups: ["Sundry Debtors"], ledgerNames: ["ABC Traders", "ABC", "Sales", "Purchase"], mainNames: { "abc traders": "ABC Traders", abc: "ABC Traders", sales: "Sales", purchase: "Purchase" },
  voucherTypes: [], vouchers: [], ...o,
});
const v = (party: string, o: Partial<Voucher> = {}): Voucher => ({ row: 2, ref: "1", date: "20261201", type: "Purchase", number: "INV-1",
  lines: [{ row: 2, ledger: "Purchase", paise: 100, debit: true }, { row: 3, ledger: party, paise: 100, debit: false }], ...o });
const plan = (vouchers: Voucher[], s = state(), done = new Set<string>()) => buildPlan({ ledgers: [], vouchers, errors: [] }, s, done, new Set(), new Set());

test("I1: an alias is the same ledger", () => {
  const inTally = state({ vouchers: [{ date: "20261201", type: "Purchase", number: "", reference: "INV-1", party: "ABC Traders", paise: 100 }] });
  expect(plan([v("ABC")], inTally).items[0]!.status).toBe("skip");
  expect(plan([v("abc")]).items[0]!.key).toBe(plan([v("ABC Traders")]).items[0]!.key);
  expect((plan([v(" abc  ")]).items[0]!.record as Voucher).lines[1]!.ledger).toBe("ABC Traders");
});

test("I2, I3: error cells, unsaved formulas and dates in text columns are row errors", async () => {
  for (const bad of [{ error: "#REF!" }, { formula: "A1" }, new Date(Date.UTC(2026, 11, 1))]) {
    const rows = sale();
    rows[0]![3] = bad;
    expect((await readWorkbook(await book([], rows))).errors[0], JSON.stringify(bad)).toMatchObject({ column: "Number", cell: "D2" });
  }
  const r = await readWorkbook(await book([["X", "Sundry Debtors", { error: "#N/A" } as ExcelJS.CellErrorValue, "Dr"]], []));
  expect(r.errors[0]).toMatchObject({ cell: "C2" });
});

test("I4: misplaced commas are not amounts", () => {
  for (const bad of ["1180,50", "1,50", ",", "1,,000", "12,34.5"]) expect(toPaise(bad), bad).toBeNull();
  expect(["1,180.00", "4,82,350", "482,350", "1,00,00,000"].map(toPaise)).toEqual([118000, 48235000, 48235000, 1000000000]);
});

test("I5: the same number twice in one file is an error, except for automatic types", () => {
  const two = [v("ABC"), v("ABC Traders", { ref: "2", lines: v("ABC", {}).lines })];
  expect(plan(two).errors[0]).toMatchObject({ column: "Number" });
  const sales = [v("ABC", { type: "Sales" }), v("ABC", { type: "Sales", ref: "2" })];
  expect(plan(sales).errors.some((e) => e.column === "Number")).toBe(true);
  expect(plan(sales, state({ voucherTypes: [{ name: "Sales", automatic: true }] })).errors.some((e) => e.column === "Number")).toBe(false);
});

test("I6, I7: numbering methods, FETCH of amounts and aliases, and a failed amount read", async () => {
  const methods = ["Manual", "Automatic", "Automatic (Manual Override)", "Multi-user Auto", "None"];
  const fake = await startFakeTally({ ledgers: [{ name: "ABC Traders", aliases: ["ABC"] }], voucherTypes: methods.map((m) => ({ name: m, method: m })) });
  const s = await readState(tallyClient(fake.port, 500), "Demo", "20260401", "20270331");
  expect(s.voucherTypes.map((t) => t.automatic)).toEqual([false, true, false, true, true]);
  expect(s.mainNames!.abc).toBe("ABC Traders");
  expect(fake.requests.find((x) => x.includes("TIVouchers"))).toContain("<FETCH>AllLedgerEntries.Amount</FETCH>");
  expect(fake.requests.find((x) => x.includes("TILedgers"))).toContain("<FETCH>LanguageName</FETCH>");
  fake.options.vouchers = [{ date: "20261201", type: "Sales", number: "1", party: "x", paise: 0, noAmounts: true }];
  await expect(readState(tallyClient(fake.port, 500), "Demo", "20260401", "20270331")).rejects.toThrow("amounts");
  await fake.close();
});

test("M1: a ledger deleted in Tally can be created again", () => {
  const l = { row: 2, name: "New", group: "Sundry Debtors", openingPaise: 0 };
  const first = buildPlan({ ledgers: [l], vouchers: [], errors: [] }, state(), new Set(), new Set(), new Set());
  const again = buildPlan({ ledgers: [l], vouchers: [], errors: [] }, state(), new Set([first.items[0]!.key, voucherKey("D", v("ABC"), 1)]), new Set(), new Set());
  expect(again.items[0]!.status).toBe("new");
});
