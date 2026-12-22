/** An exact decimal string ("-1234.50"): written as is, because a leading minus on text would be neutralised as a formula. */
export interface Decimal {
  decimal: string;
}
type Cell = string | number | Decimal | null | undefined;

const DECIMAL = /^-?\d+(\.\d+)?$/;

function cell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return DECIMAL.test(v.decimal) ? v.decimal : cell(v.decimal);
  let s = String(v);
  // Excel runs text that starts with these as a formula. A plain decimal like -5000.00 is a number, not a formula: keep it summable.
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !DECIMAL.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows as CSV lines, each ending CRLF. `bom` adds the byte-order mark Excel needs; use it on the first chunk only. */
export function toCsvRows(rows: Cell[][], bom = false): string {
  return (bom ? "\uFEFF" : "") + rows.map((r) => r.map(cell).join(",") + "\r\n").join("");
}

export function toCsv(headers: string[], rows: Cell[][]): string {
  return toCsvRows([headers, ...rows], true);
}

export function csvFileName(base: string, now: Date = new Date()): string {
  return `${base}-${now.toISOString().slice(0, 10)}.csv`;
}

export function downloadCsv(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
