/**
 * Tally's built-in voucher types that post nothing to the books, though their vouchers can carry ledger lines: orders, notes for goods
 * moved before the invoice, and entries kept only for reference. Counting one would count the later invoice twice, or a sale that never was.
 */
const NON_POSTING = [
  "sales order", "purchase order", "job work in order", "job work out order", "delivery note", "receipt note", "rejections in", "rejections out",
  "material in", "material out", "memorandum", "reversing journal",
].map((t) => `'${t}'`).join(", ");

type Alias = "v" | "x";

/** The voucher's type has a parent in this list. Not correlated, so SQLite works the types out once per query, not once per voucher. */
const parentIn = (v: Alias, parents: string): string =>
  `(${v}.company_id, ${v}.voucher_type) IN (SELECT vt.company_id, vt.name FROM voucher_types vt WHERE lower(vt.parent) IN (${parents}))`;

/** Tally says what kind this type is: it has a parent other than itself. */
const parentKnown = (v: Alias): string =>
  `(${v}.company_id, ${v}.voucher_type) IN (SELECT vt.company_id, vt.name FROM voucher_types vt WHERE coalesce(vt.parent, '') <> '' AND lower(vt.parent) <> lower(vt.name))`;

/**
 * Does a voucher post nothing to the books? By the built-in type's name, or by the parent of a custom type.
 * Not a match on a word: a type called "Sales - Work Order" under Sales is a real sale.
 */
export function isNonPosting(v: Alias): string {
  return `(lower(${v}.voucher_type) IN (${NON_POSTING}) OR ${parentIn(v, NON_POSTING)})`;
}

/** A credit note (sales side) or a debit note (purchase side), by the built-in name or a custom type's parent. */
export function isNote(v: Alias, family: "Sales" | "Purchase"): string {
  const note = family === "Sales" ? "'credit note'" : "'debit note'";
  return `(lower(${v}.voucher_type) = ${note} OR ${parentIn(v, note)})`;
}

/**
 * Is a voucher a sale (or a purchase)? One rule for the overview, the monthly figures and the registers.
 *  - The type's parent in Tally decides, whatever the type is called ("Tax Invoice" under Sales is a sale, "Sales Challan" under Delivery Note is not).
 *  - A Credit Note takes back a sale and a Debit Note a purchase, so they count too and subtract what they post to the sales or purchase
 *    ledgers, as in the profit and loss. One that touches no such ledger adds nothing (the registers leave it out, see isNote).
 *  - Only when Tally gives no parent does the name decide, and then a type that posts nothing is still left out.
 * `v` is the vouchers alias. Fixed text only; nothing from a request comes in here.
 */
export function isFamily(v: Alias, family: "Sales" | "Purchase"): string {
  const f = family.toLowerCase();
  const named = `lower(substr(${v}.voucher_type, 1, ${f.length})) = '${f}'`;
  return `(${parentIn(v, `'${f}'`)} OR (${named} AND NOT ${parentKnown(v)} AND NOT ${isNonPosting(v)}) OR ${isNote(v, family)})`;
}
