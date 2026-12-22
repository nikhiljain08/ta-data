export type MoneyInput = string | null | undefined;

const DASH = "—";
const RE = /^(-?)(\d+)(?:\.(\d+))?$/;

type Parsed = { neg: boolean; int: string; frac: string };

function parse(value: MoneyInput): Parsed | null {
  if (value == null) return null;
  const m = RE.exec(value.trim());
  if (!m) return null;
  return { neg: m[1] === "-", int: m[2].replace(/^0+(?=\d)/, ""), frac: m[3] ?? "" };
}

function group(int: string): string {
  if (int.length <= 3) return int;
  const head = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${int.slice(-3)}`;
}

function round(p: Parsed, decimals: number): { int: string; frac: string } {
  const frac = p.frac.padEnd(decimals, "0");
  const keep = frac.slice(0, decimals);
  const up = frac.length > decimals && frac.charCodeAt(decimals) >= 53;
  const digits = BigInt(p.int + keep) + (up ? 1n : 0n);
  const s = digits.toString().padStart(decimals + 1, "0");
  return decimals === 0
    ? { int: s, frac: "" }
    : { int: s.slice(0, -decimals), frac: s.slice(-decimals) };
}

function isZero(r: { int: string; frac: string }): boolean {
  return /^0*$/.test(r.int + r.frac);
}

export function formatDecimal(value: MoneyInput, decimals = 2): string {
  const p = parse(value);
  if (!p) return DASH;
  const r = round(p, decimals);
  const body = group(r.int) + (decimals ? `.${r.frac}` : "");
  return p.neg && !isZero(r) ? `-${body}` : body;
}

export function formatMoney(value: MoneyInput): string {
  const s = formatDecimal(value);
  if (s === DASH) return s;
  return s.startsWith("-") ? `-₹${s.slice(1)}` : `₹${s}`;
}

export function formatDrCr(value: MoneyInput): string {
  const p = parse(value);
  if (!p) return DASH;
  const abs = formatDecimal(`${p.int}${p.frac ? "." + p.frac : ""}`);
  if (abs === formatDecimal("0")) return abs;
  return `${abs} ${p.neg ? "Dr" : "Cr"}`;
}

/** Short money for chart axes; other currencies use K / M, not lakh and crore. For plotting labels only, never for a stated figure. */
export function formatAxis(value: number, currency = "INR"): string {
  if (currency !== "INR") return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  return formatCompact(String(Math.round(value))).replace("₹", "").replace(" crore", " Cr").replace(" lakh", " L").replace(/\.00$/, "");
}

export function formatCompact(value: MoneyInput, currency = "INR"): string {
  if (currency !== "INR" && currency !== "") return parse(value) ? `${currency} ${formatDecimal(value)}` : DASH;
  const p = parse(value);
  if (!p) return DASH;
  const int = BigInt(p.int);
  const sign = p.neg && !isZero({ int: p.int, frac: p.frac }) ? "-" : "";
  const unit = (div: bigint, places: number, label: string) => {
    const scaled = (int * 10n ** BigInt(places) + div / 2n) / div;
    const s = scaled.toString().padStart(places + 1, "0");
    const whole = group(s.slice(0, -places));
    const frac = s.slice(-places).replace(/0+$/, "");
    return `${sign}₹${whole}${frac ? "." + frac : ""} ${label}`;
  };
  if (int >= 10_000_000n) return unit(10_000_000n, 2, "crore");
  if (int >= 100_000n) return unit(100_000n, 1, "lakh");
  return formatMoney(value);
}
