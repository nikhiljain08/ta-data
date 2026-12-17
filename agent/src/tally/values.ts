/** Value parsing shared by the entity parsers. Rules follow v1 (ta-data/app/parser/base.py). */
export class FieldError extends Error {}

const DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

function decimal(neg: boolean, numeric: string): number | string {
  const [intRaw = "", frac = ""] = numeric.split(".");
  const intPart = intRaw.replace(/^0+(?=\d)/, "") || "0";
  const sig = (intPart + frac).replace(/^0+/, "").length;
  if (sig <= 15) {
    const n = Number(`${intPart}.${frac || "0"}`);
    return n === 0 ? 0 : neg ? -n : n;
  }
  const body = frac ? `${intPart}.${frac}` : intPart;
  return neg ? `-${body}` : body;
}

/**
 * Plain, negative, "Dr" suffix (negative), "Cr" suffix (positive), "(-)" prefix
 * (negative), thousands commas. Any negative marker makes the value negative; two
 * markers never cancel. A trailing unit ("10 Nos") is ignored. Values with more
 * than 15 significant digits come back as numeric strings, never as rounded floats.
 */
export function parseAmount(raw: string): number | string {
  const tokens = raw.trim().split(/\s+/);
  let t = tokens[0] ?? "";
  let neg = false;
  if (t.startsWith("(-)")) {
    neg = true;
    t = t.slice(3);
  }
  if (t.startsWith("-")) {
    neg = true;
    t = t.slice(1);
  } else if (t.startsWith("+")) t = t.slice(1);
  if (/(?<!\d),|,(?!\d)/.test(t)) throw new FieldError(`bad amount "${raw}"`);
  t = t.replace(/,/g, "");
  if (!DECIMAL.test(t)) throw new FieldError(`bad amount "${raw}"`);
  if ((tokens[1] ?? "").toUpperCase() === "DR") neg = true;
  return decimal(neg, t);
}

/** "5000.0/Nos" -> 5000. */
export function parseRate(raw: string): number | string {
  return parseAmount((raw.split("/")[0] ?? "").trim());
}

export function parseInteger(raw: string): number {
  const t = raw.trim();
  if (!/^\d{1,15}$/.test(t)) throw new FieldError(`bad integer "${raw}"`);
  return Number(t);
}

const MONTHS: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function ymd(y: number, m: number, d: number, raw: string): string {
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (y < 1 || m < 1 || m > 12 || d < 1 || dim === undefined || d > dim) throw new FieldError(`bad date "${raw}"`);
  return `${String(y).padStart(4, "0")}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`;
}

/** 30-Jun-26, 1-Apr-2017, 20260630, 01-04-2024 or 2024-04-01 to YYYYMMDD. Two-digit years: 00-69 are 20xx, 70-99 are 19xx. */
export function parseDate(raw: string): string {
  const t = raw.trim();
  let m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(t);
  if (m) {
    const mon = MONTHS[(m[2] as string).toLowerCase()];
    if (mon === undefined) throw new FieldError(`bad date "${raw}"`);
    let y = Number(m[3]);
    if ((m[3] as string).length === 2) y += y <= 69 ? 2000 : 1900;
    return ymd(y, mon, Number(m[1]), raw);
  }
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(t) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]), raw);
  m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(t);
  if (m) return ymd(Number(m[3]), Number(m[2]), Number(m[1]), raw);
  throw new FieldError(`bad date "${raw}"`);
}

export function parseBool(raw: string): boolean | null {
  const t = raw.trim().toLowerCase();
  return t === "yes" ? true : t === "no" ? false : null;
}
