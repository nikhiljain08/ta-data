import ExcelJS from "exceljs";
import { expect, test } from "vitest";
import { readWorkbook, resultWorkbook, sampleWorkbook, templateWorkbook } from "../../src/import/excel";
import { book, sale } from "./helpers";

test("groups rows with the same Ref into one voucher", async () => {
  const r = await readWorkbook(await book([], [...sale(), ...sale("V2", "S-2")]));
  expect(r.errors).toEqual([]);
  expect(r.vouchers.map((v) => [v.ref, v.date, v.type, v.number, v.lines.length])).toEqual([["V1", "20261201", "Sales", "S-1", 4], ["V2", "20261201", "Sales", "S-2", 4]]);
  expect(r.vouchers[0]!.lines[0]).toEqual({ row: 2, ledger: "ABC Traders", paise: 118000, debit: true });
});
test("a later row with another date is an error on that row", async () => {
  const rows = sale();
  rows[1]![1] = "02-12-2026";
  const r = await readWorkbook(await book([], rows));
  expect(r.errors).toMatchObject([{ sheet: "Vouchers", row: 3, column: "Date", cell: "B3" }]);
});
test("date cell, serial and text give the same date", async () => {
  for (const d of [new Date(Date.UTC(2026, 11, 1)), 46357, "01-12-2026"]) {
    const rows = sale();
    rows[0]![1] = d;
    expect((await readWorkbook(await book([], rows))).vouchers[0]!.date).toBe("20261201");
  }
});
test("GSTIN without GST Type is an error", async () => {
  const r = await readWorkbook(await book([["X", "Sundry Debtors", "", "", "27ABCDE1234F1Z5"]], []));
  expect(r.errors).toMatchObject([{ column: "GST Type", cell: "F2" }]);
});
test("Debit and Credit both filled, or bad amount, is an error", async () => {
  const r = await readWorkbook(await book([], [["V1", "01-12-2026", "Sales", "1", "A", 10, 10], ["V1", "", "", "", "B", "x", ""]]));
  expect(r.errors.map((e) => e.row)).toEqual([2, 3]);
});
test("opening balance Dr is negative", async () => {
  const r = await readWorkbook(await book([["X", "Sundry Debtors", 5000, "Dr"], ["Y", "Sundry Creditors", "5,000", "Cr"]], []));
  expect(r.ledgers.map((l) => l.openingPaise)).toEqual([-500000, 500000]);
});
test("more than 500 ledgers is one error", async () => {
  const r = await readWorkbook(await book(Array.from({ length: 501 }, (_, i) => [`L${i}`, "Sundry Debtors"]), []));
  expect(r.errors).toHaveLength(1);
});
test("a file that is not Excel is one error, a missing sheet or column too", async () => {
  expect((await readWorkbook(Buffer.from("hello"))).errors).toHaveLength(1);
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Vouchers").addRow(["Ref", "Date"]);
  expect((await readWorkbook(Buffer.from(await wb.xlsx.writeBuffer()))).errors.length).toBeGreaterThan(0);
});
test("template reads back empty", async () => {
  expect(await readWorkbook(await templateWorkbook())).toEqual({ ledgers: [], vouchers: [], errors: [] });
});
test("sample has one voucher of each type and only Sample ledgers", async () => {
  const r = await readWorkbook(await sampleWorkbook());
  expect(r.errors).toEqual([]);
  expect(r.vouchers.map((v) => v.type).sort()).toEqual(["Payment", "Purchase", "Receipt", "Sales"]);
  expect(r.ledgers.every((l) => l.name.startsWith("Sample "))).toBe(true);
});
test("result file lists each record", async () => {
  const rec = { row: 2, name: "X", group: "Sundry Debtors", openingPaise: 0 };
  const buf = await resultWorkbook([{ item: { key: "k", kind: "ledger", record: rec, status: "new" }, outcome: "failed", reason: "=1+1" }]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as never);
  expect((wb.getWorksheet("Result")!.getRow(2).values as unknown[]).slice(1)).toEqual(["Ledgers", 2, "X", "failed", "=1+1"]);
});
