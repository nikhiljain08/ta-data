const RE = /^(-?)(\d*)(?:\.(\d*))?$/;

function scaled(v: string | null | undefined, frac: number): bigint | null {
  const m = RE.exec((v ?? "").trim());
  if (!m) return null;
  const n = BigInt(`${m[2] || "0"}${(m[3] ?? "").padEnd(frac, "0")}`);
  return m[1] === "-" ? -n : n;
}

const fracLen = (v: string | null | undefined) => RE.exec((v ?? "").trim())?.[3]?.length ?? 0;

/** Tally decimal text, "" and null count as zero. */
export function isZeroDecimal(v: string | null | undefined): boolean {
  return (scaled(v, 0) ?? 0n) === 0n;
}

/** Exact comparison of decimal text (no floats). Unparsable text compares as zero. */
export function compareDecimal(a: string | null | undefined, b: string | null | undefined): number {
  const f = Math.max(fracLen(a), fracLen(b));
  const x = scaled(a, f) ?? 0n;
  const y = scaled(b, f) ?? 0n;
  return x < y ? -1 : x > y ? 1 : 0;
}

export function unsigned(v: string | null | undefined): string {
  return (v ?? "").replace(/^-/, "");
}

/** Exact sum of decimal text; use `negate` to take one off. Unparsable text counts as zero. */
export function sumDecimal(...values: string[]): string {
  const f = Math.max(...values.map(fracLen), 0);
  const total = values.reduce((n, v) => n + (scaled(v, f) ?? 0n), 0n);
  const digits = (total < 0n ? -total : total).toString().padStart(f + 1, "0");
  return `${total < 0n ? "-" : ""}${f === 0 ? digits : `${digits.slice(0, -f)}.${digits.slice(-f)}`}`;
}

export const negate = (v: string): string => (v.trim().startsWith("-") ? v.trim().slice(1) : `-${v.trim()}`);
