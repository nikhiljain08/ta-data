import { ENTITY_ORDER, type EntityName } from "../tally/entities";

export type Window = {
  company: string;
  entity: EntityName;
  from?: string;
  to?: string;
  /** Ledgers only: the books start date and today. With both, Tally's own balances are fetched (Group Summary reports). */
  booksFrom?: string;
  asOf?: string;
};

export const windowKey = (w: Window): string => [w.company, w.entity, w.from ?? "", w.to ?? ""].join("|");


/**
 * Masters first, then vouchers and purchase orders, one window each. Tally ignores the dates of a request and serves the
 * period loaded in the company, so months would only repeat the same data; slicing is by AlterID instead (runner.ts).
 */
export function planInitial(company: string, booksFrom: string, today: string): Window[] {
  return ENTITY_ORDER.map((entity) => (entity === "ledgers" || entity === "stock_items" ? { company, entity, booksFrom, asOf: today } : { company, entity }));
}
