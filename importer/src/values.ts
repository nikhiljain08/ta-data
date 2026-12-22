/** Paise from a cell, or null. Never rounds real money: a third decimal is an error. */
export function toPaise(v: unknown): number | null {
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && /^-?(\d+|\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d{1,2})?$/.test(v.trim())) n = Number(v.trim().replace(/,/g, ""));
  else return null;
  const p = Math.round(n * 100);
  // Floats such as 0.1+0.2 are accepted; 1.005 is not.
  return Number.isSafeInteger(p) && Math.abs(n * 100 - p) < 1e-5 ? p : null;
}

const ymd = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2999 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`;
};

/** YYYYMMDD from an Excel date, serial number or day-month-year text. */
export function toDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : ymd(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === "number") return toDate(new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000));
  const m = typeof v === "string" ? /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(v.trim()) : null;
  return m ? ymd(Number(m[3]), Number(m[2]), Number(m[1])) : null;
}

export function money(paise: number): string {
  const a = Math.abs(paise);
  return `${paise < 0 ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

export const norm = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export const escapeXml = (s: string): string =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, (c) => ENTITIES[c]!);
