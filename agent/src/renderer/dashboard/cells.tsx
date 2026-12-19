import type { Row } from "../../main/query/types";
import { formatDate, formatMoney, formatQty } from "./format";

export const DASH = "\u2013";

export const str = (r: Row, k: string): string => {
  const v = r[k];
  return v === null || v === undefined ? "" : String(v);
};
export const flag = (r: Row, k: string): boolean => r[k] === true;
export const num = (r: Row, k: string): number => Number(r[k] ?? 0);

/** Absolute value of a decimal string: Tally stores legs with a sign, the side is shown by Debit/Credit. */
export const absText = (v: string): string => (v.startsWith("-") ? v.slice(1) : v);

export const text = (r: Row, k: string): string => str(r, k) || DASH;
export const money = (r: Row, k: string): string => (str(r, k) === "" ? DASH : formatMoney(str(r, k), str(r, "currency") || "INR"));
export const moneyIn = (v: string, currency: string): string => formatMoney(v, currency);
export const qty = (r: Row, k: string): string => (str(r, k) === "" ? DASH : formatQty(str(r, k)));
export const date = (r: Row, k: string): string => formatDate(str(r, k));

export function Marks({ row }: { row: Row }) {
  return (
    <>
      {flag(row, "is_cancelled") && <span className="chip warn">Cancelled</span>}
      {flag(row, "is_optional") && <span className="chip">Optional</span>}
    </>
  );
}
