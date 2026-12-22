import { formatDecimal } from "./money";

/** Quantity text with Indian grouping and no trailing zeros (up to 4 decimals). */
export function formatQty(value: string | null | undefined): string {
  const s = formatDecimal(value, 4);
  if (s === "—") return s;
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}
