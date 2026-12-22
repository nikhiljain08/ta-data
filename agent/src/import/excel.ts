import ExcelJS from "exceljs";
import type { GstType, Ledger, Result, RowError, Voucher, VType } from "./types";
import { toDate, toPaise } from "./values";

const LEDGER_COLS = ["Name", "Group", "Opening Balance", "Dr/Cr", "GSTIN", "GST Type", "Address", "State"];
const VOUCHER_COLS = ["Ref", "Date", "Type", "Number", "Ledger", "Debit", "Credit", "Narration"];
const TYPES: VType[] = ["Sales", "Purchase", "Payment", "Receipt"];
const GST: GstType[] = ["Regular", "Composition", "Unregistered"];
const MAX_LEDGERS = 500;
const MAX_LINES = 2000;

export interface Read { ledgers: Ledger[]; vouchers: Voucher[]; errors: RowError[] }

/** An error cell, or a formula Excel has not worked out: it must never pass for a blank cell. */
const BROKEN = Symbol("broken");

function plain(v: unknown): unknown {
  if (v === null || v === undefined) return "";
  if (v instanceof Date || typeof v !== "object") return typeof v === "string" ? v.trim() : v;
  const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
  if (o.richText) return o.richText.map((t) => t.text).join("").trim();
  const f = v as { error?: unknown; formula?: unknown; sharedFormula?: unknown };
  if (f.error !== undefined || ((f.formula ?? f.sharedFormula) !== undefined && o.result === undefined)) return BROKEN;
  return plain(o.result ?? o.text);
}

type Get = (column: string) => unknown;
type Fail = (column: string, message: string) => void;

/** Calls `each` for every non-blank data row. False if the sheet cannot be used. */
function readSheet(wb: ExcelJS.Workbook, sheet: RowError["sheet"], cols: string[], max: number, errors: RowError[], each: (row: number, get: Get, fail: Fail) => void): void {
  const ws = wb.getWorksheet(sheet);
  const bad = (row: number, column: string, cell: string, message: string) => errors.push({ sheet, row, column, cell, message });
  if (!ws) return void bad(1, "", "A1", `Sheet "${sheet}" is missing`);
  const at = new Map<string, number>();
  ws.getRow(1).eachCell((c, n) => at.set(String(plain(c.value)).toLowerCase(), n));
  const missing = cols.filter((c) => !at.has(c.toLowerCase()));
  if (missing.length) return void bad(1, missing[0]!, "A1", `Missing column: ${missing.join(", ")}`);
  const rows: number[] = [];
  ws.eachRow((r, n) => {
    if (n > 1 && cols.some((c) => plain(r.getCell(at.get(c.toLowerCase())!).value) !== "")) rows.push(n);
  });
  if (rows.length > max) return void bad(rows[max]!, "", `A${rows[max]}`, `Too many rows in ${sheet}: the limit is ${max}`);
  for (const n of rows) {
    const col = (c: string) => at.get(c.toLowerCase())!;
    const fail: Fail = (c, m) => bad(n, c, `${ws.getColumn(col(c)).letter}${n}`, m);
    let usable = true;
    const values = new Map<string, unknown>();
    for (const c of cols) {
      let v = plain(ws.getRow(n).getCell(col(c)).value);
      const problem = v === BROKEN ? "The cell has an Excel error or a formula with no value" : v instanceof Date && c !== "Date" ? "Excel made this a date. Format the cell as text and type it again" : "";
      if (problem) {
        fail(c, problem);
        usable = false;
        v = "";
      }
      values.set(c, v);
    }
    // A row with a broken cell is reported once and not read further.
    if (usable) each(n, (c) => values.get(c), fail);
  }
}

export async function readWorkbook(buf: Buffer): Promise<Read> {
  const out: Read = { ledgers: [], vouchers: [], errors: [] };
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as never);
  } catch {
    out.errors.push({ sheet: "Ledgers", row: 1, column: "", cell: "A1", message: "This is not an .xlsx file" });
    return out;
  }
  readSheet(wb, "Ledgers", LEDGER_COLS, MAX_LEDGERS, out.errors, (row, get, fail) => {
    const s = (c: string) => String(get(c));
    if (!s("Name")) fail("Name", "Name is empty");
    if (!s("Group")) fail("Group", "Group is empty");
    let openingPaise = 0;
    if (s("Opening Balance") !== "") {
      const p = toPaise(get("Opening Balance"));
      const side = s("Dr/Cr").toLowerCase();
      if (p === null || p < 0) fail("Opening Balance", "Not an amount");
      else if (p !== 0 && side !== "dr" && side !== "cr") fail("Dr/Cr", "Enter Dr or Cr");
      else openingPaise = side === "dr" ? -p || 0 : p;
    }
    const l: Ledger = { row, name: s("Name"), group: s("Group"), openingPaise };
    const gstType = GST.find((g) => g.toLowerCase() === s("GST Type").toLowerCase());
    if (s("GST Type") && !gstType) fail("GST Type", "Enter Regular, Composition or Unregistered");
    else if (s("GSTIN") && !gstType) fail("GST Type", "GST Type is empty, but GSTIN is filled");
    if (s("GSTIN")) l.gstin = s("GSTIN").toUpperCase();
    if (gstType) l.gstType = gstType;
    if (s("Address")) l.address = s("Address");
    if (s("State")) l.state = s("State");
    out.ledgers.push(l);
  });
  const byRef = new Map<string, Voucher>();
  readSheet(wb, "Vouchers", VOUCHER_COLS, MAX_LINES, out.errors, (row, get, fail) => {
    const s = (c: string) => String(get(c));
    const ref = s("Ref");
    if (!ref) return fail("Ref", "Ref is empty");
    const date = get("Date") === "" ? "" : toDate(get("Date"));
    const type = TYPES.find((t) => t.toLowerCase() === s("Type").toLowerCase());
    let v = byRef.get(ref);
    if (!v) {
      if (!date) fail("Date", "Enter a real date as day-month-year");
      if (!type) fail("Type", "Enter Sales, Purchase, Payment or Receipt");
      v = { row, ref, date: date || "", type: type ?? "Sales", lines: [] };
      if (s("Number")) v.number = s("Number");
      if (s("Narration")) v.narration = s("Narration");
      byRef.set(ref, v);
      out.vouchers.push(v);
    } else {
      if (date !== "" && date !== v.date) fail("Date", "Differs from the first row of this Ref");
      if (s("Type") && type !== v.type) fail("Type", "Differs from the first row of this Ref");
      if (s("Number") && s("Number") !== (v.number ?? "")) fail("Number", "Differs from the first row of this Ref");
      if (s("Narration") && s("Narration") !== (v.narration ?? "")) fail("Narration", "Differs from the first row of this Ref");
    }
    if (!s("Ledger")) fail("Ledger", "Ledger is empty");
    const debit = s("Debit") !== "";
    if (debit === (s("Credit") !== "")) return fail("Debit", "Fill exactly one of Debit or Credit");
    const column = debit ? "Debit" : "Credit";
    const paise = toPaise(get(column));
    if (paise === null || paise <= 0) return fail(column, "Enter an amount above 0 with at most 2 decimals");
    v.lines.push({ row, ledger: s("Ledger"), paise, debit });
  });
  return out;
}

async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function sheets(ledgers: unknown[][], vouchers: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, cols, rows] of [["Ledgers", LEDGER_COLS, ledgers], ["Vouchers", VOUCHER_COLS, vouchers]] as const) {
    const ws = wb.addWorksheet(name);
    ws.columns = cols.map((c) => ({ header: c, width: 18 }));
    ws.getRow(1).font = { bold: true };
    ws.addRows(rows);
  }
  return toBuffer(wb);
}

export const templateWorkbook = (): Promise<Buffer> => sheets([], []);

export function sampleWorkbook(): Promise<Buffer> {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  // Day 1 of the month: Tally's Educational mode accepts it.
  const date = `01-${two(now.getMonth() + 1)}-${now.getFullYear()}`;
  const pair = (ref: string, type: VType, number: string, dr: string, cr: string, amount: number) => [
    [ref, date, type, number, dr, amount, "", "Sample entry"],
    [ref, "", "", "", cr, "", amount, ""],
  ];
  return sheets(
    [
      ["Sample Customer", "Sundry Debtors", "", "", "", "Unregistered", "Pune", "Maharashtra"],
      ["Sample Supplier", "Sundry Creditors", "", "", "", "Unregistered"],
      ["Sample Sales", "Sales Accounts"],
      ["Sample Purchase", "Purchase Accounts"],
      ["Sample Rent", "Indirect Expenses"],
    ],
    [
      ...pair("1", "Sales", "SAMPLE-1", "Sample Customer", "Sample Sales", 1000),
      ...pair("2", "Purchase", "SAMPLE-2", "Sample Purchase", "Sample Supplier", 500),
      ...pair("3", "Receipt", "SAMPLE-3", "Cash", "Sample Customer", 1000),
      ...pair("4", "Payment", "SAMPLE-4", "Sample Rent", "Cash", 200),
    ],
  );
}

export function resultWorkbook(results: Result[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Result");
  ws.columns = ["Sheet", "Row", "Entry", "Result", "Reason"].map((header) => ({ header, width: header === "Reason" ? 60 : 18 }));
  ws.getRow(1).font = { bold: true };
  for (const { item, outcome, reason } of results) {
    const r = item.record;
    const name = "name" in r ? r.name : `${r.ref} ${r.type} ${r.number ?? ""}`.trim();
    // Plain strings are stored as text, never as formulas.
    ws.addRow([item.kind === "ledger" ? "Ledgers" : "Vouchers", r.row, name, outcome, reason ?? ""]);
  }
  return toBuffer(wb);
}

export function problemWorkbook(errors: RowError[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Problems");
  ws.columns = ["Cell", "Problem"].map((header) => ({ header, width: header === "Problem" ? 70 : 18 }));
  ws.getRow(1).font = { bold: true };
  for (const e of errors) ws.addRow([`${e.sheet} ${e.cell}`, e.message]);
  return toBuffer(wb);
}
