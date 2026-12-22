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

/**
 * Is a voucher an order (no ledger effect)? Tally's own order types by name, or any type whose parent is one of them.
 * Not a match on the word "order": a type called "Sales - Work Order" under Sales is a real sale.
 */
export function isOrder(v: "v" | "x"): string {
  const orders = "('sales order', 'purchase order', 'job work in order', 'job work out order')";
  return `(lower(${v}.voucher_type) IN ${orders} OR EXISTS (SELECT 1 FROM voucher_types vt WHERE vt.company_id = ${v}.company_id AND vt.name = ${v}.voucher_type AND lower(vt.parent) IN ${orders}))`;
}
