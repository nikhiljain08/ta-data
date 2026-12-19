/**
 * Money is stored as an integer holding value x 10000 (Postgres numeric(20,4) in the cloud schema),
 * so SUM and comparisons are exact. Parsing works on the decimal text, never through float math.
 */
export const MONEY_SCALE = 10_000;
// Kept below 2^53 so a stored value always reads back exactly as a JS number.
const MAX_SCALED = BigInt(Number.MAX_SAFE_INTEGER);
const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

export function toScaled(v: unknown): number {
  let text: string;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("bad amount");
    text = String(v);
    if (/e/i.test(text)) text = v.toFixed(4);
  } else if (typeof v === "string") {
    text = v;
  } else {
    throw new Error("bad amount");
  }
  const m = DECIMAL.exec(text);
  if (m === null) throw new Error("bad amount");
  const neg = m[1] === "-";
  const frac = (m[3] ?? "").padEnd(5, "0");
  let scaled = BigInt(m[2] as string) * BigInt(MONEY_SCALE) + BigInt(frac.slice(0, 4));
  // Fifth decimal rounds half away from zero.
  if (frac.charCodeAt(4) >= 53) scaled += 1n;
  if (scaled > MAX_SCALED) throw new Error("amount is too large");
  return neg ? -Number(scaled) || 0 : Number(scaled);
}
