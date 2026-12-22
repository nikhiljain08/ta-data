import { MONEY_SCALE } from "../store/money";

const SCALE = BigInt(MONEY_SCALE);
const INT_TEXT = /^-?\d+$/;

/**
 * Money leaves the query layer as decimal text ("1234.50", "-0.0001"), never as a JS number:
 * sums are done in BigInt on the stored integers (value x 10000), so they are exact at any size.
 * At least 2 decimals, up to 4; trailing zeros past the 2nd are dropped.
 */
export function formatScaled(n: bigint): string {
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / SCALE;
  let frac = (abs % SCALE).toString().padStart(4, "0");
  if (frac.endsWith("00")) frac = frac.slice(0, 2);
  else if (frac.endsWith("0")) frac = frac.slice(0, 3);
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

/** SQL selects money as CAST(... AS TEXT), so a SUM past 2^53 still arrives exactly. NULL (an empty SUM) is zero. */
export function parseScaledText(v: unknown): bigint {
  if (v === null || v === undefined) return 0n;
  if (typeof v === "number" && Number.isSafeInteger(v)) return BigInt(v);
  if (typeof v !== "string" || !INT_TEXT.test(v)) throw new Error("bad stored amount");
  return BigInt(v);
}

export const sumScaled = (xs: readonly bigint[]): bigint => xs.reduce((t, x) => t + x, 0n);

/** SQL text -> display money in one step. */
export const money = (v: unknown): string => formatScaled(parseScaledText(v));

/** Back from formatScaled's text ("1234.50", "-0.0001") to stored integer units; for figures our own query layer made. */
export function decimalToScaled(text: string): bigint {
  const m = text.match(/^(-?)(\d+)\.(\d+)$/);
  if (m === null) throw new Error("bad amount");
  const n = BigInt(m[2] as string) * SCALE + BigInt((m[3] as string).padEnd(4, "0"));
  return m[1] === "-" ? -n : n;
}
