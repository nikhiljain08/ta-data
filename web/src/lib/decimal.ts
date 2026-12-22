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
