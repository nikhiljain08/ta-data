// Money and quantities arrive as exact decimal strings. Every helper here works on the text and BigInt: no parseFloat, no Number sums.

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${digits.slice(-3)}`;
}

const groupWestern = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function split(v: string): { neg: boolean; whole: string; frac: string } | null {
  const m = DECIMAL.exec(v.trim());
  if (m === null) return null;
  return { neg: m[1] === "-", whole: m[2] ?? "0", frac: m[3] ?? "" };
}

/** Hundredths of the unit, rounded half away from zero, as a non-negative BigInt (sign handled by the caller). */
function toHundredths(whole: string, frac: string): bigint {
  const padded = `${frac}00`;
  let n = BigInt(whole) * 100n + BigInt(padded.slice(0, 2));
  if (padded.length > 2 && (padded.charCodeAt(2) ?? 48) >= 53) n += 1n;
  return n;
}

function two(h: bigint): { whole: string; frac: string } {
  return { whole: (h / 100n).toString(), frac: (h % 100n).toString().padStart(2, "0") };
}

export function formatMoney(value: string, currency: string, opts: { compact?: boolean } = {}): string {
  const p = split(value);
  if (p === null) return value;
  const h = toHundredths(p.whole, p.frac);
  const neg = p.neg && h !== 0n;
  const sign = neg ? "-" : "";
  const inr = currency === "INR";
  if (inr && opts.compact === true) {
    if (h >= 1_000_000_000n) {
      const t = two((h + 5_000_000n) / 10_000_000n);
      return `${sign}\u20b9${t.whole}.${t.frac} Cr`;
    }
    if (h >= 10_000_000n) {
      const t = two((h + 50_000n) / 100_000n);
      return `${sign}\u20b9${t.whole}.${t.frac} L`;
    }
  }
  const t = two(h);
  if (inr) return `${sign}\u20b9${groupIndian(t.whole)}.${t.frac}`;
  return `${sign}${currency} ${groupWestern(t.whole)}.${t.frac}`;
}

/** Quantities: up to 4 decimals, trailing zeros dropped, Indian digit grouping. */
export function formatQty(value: string): string {
  const p = split(value);
  if (p === null) return value;
  const frac = p.frac.replace(/0+$/, "");
  const body = `${groupIndian(p.whole)}${frac === "" ? "" : `.${frac}`}`;
  return p.neg && body !== "0" ? `-${body}` : body;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Tally dates are YYYYMMDD text. */
export function formatDate(v: string | null | undefined): string {
  if (v === null || v === undefined || v === "") return "\u2013";
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (m === null) return v;
  const month = MONTHS[Number(m[2]) - 1];
  return month === undefined ? v : `${Number(m[3])} ${month} ${m[1]}`;
}

export function formatAgo(iso: string | null, now: Date): string {
  if (iso === null) return "not synced yet";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const sec = Math.max(0, Math.floor((now.getTime() - t) / 1000));
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}
