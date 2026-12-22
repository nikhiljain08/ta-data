/**
 * Is a voucher a sale (or a purchase)? One rule for the overview, the monthly figures and the registers.
 *  - Its type's parent in Tally is Sales / Purchase, whatever the type is called ("Tax Invoice").
 *  - Or its type's name starts with Sales / Purchase ("Sales Return" too, so returns subtract), and it is not an order:
 *    neither the built-in order type nor a type whose parent is that order type. Orders post nothing to ledgers.
 * `v` is the vouchers alias. Fixed text only; nothing from a request comes in here.
 */
export function isFamily(v: "v" | "x", family: "Sales" | "Purchase"): string {
  const f = family.toLowerCase();
  const parentIs = (p: string) =>
    `EXISTS (SELECT 1 FROM voucher_types vt WHERE vt.company_id = ${v}.company_id AND vt.name = ${v}.voucher_type AND lower(vt.parent) = '${p}')`;
  return `(${parentIs(f)} OR (lower(substr(${v}.voucher_type, 1, ${f.length})) = '${f}' AND lower(${v}.voucher_type) <> '${f} order' AND NOT ${parentIs(`${f} order`)}))`;
}
