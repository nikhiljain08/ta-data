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

const DATED: readonly EntityName[] = ["vouchers", "purchase_orders"];

export const windowKey = (w: Window): string => [w.company, w.entity, w.from ?? "", w.to ?? ""].join("|");

const pad = (n: number): string => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number): string => `${y}${pad(m)}${pad(d)}`;
// Day 0 of the next month is the last day of this one.
const lastDay = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Masters first (no dates), then one window per calendar month, oldest first. */
export function planInitial(company: string, booksFrom: string, today: string): Window[] {
  const plan: Window[] = ENTITY_ORDER.filter((e) => !DATED.includes(e)).map((entity) => (entity === "ledgers" ? { company, entity, booksFrom, asOf: today } : { company, entity }));
  let y = Number(booksFrom.slice(0, 4));
  let m = Number(booksFrom.slice(4, 6));
  const endY = Number(today.slice(0, 4));
  const endM = Number(today.slice(4, 6));
  while (y < endY || (y === endY && m <= endM)) {
    // Clamp the first and last month to the real range.
    const from = ymd(y, m, 1) < booksFrom ? booksFrom : ymd(y, m, 1);
    const end = ymd(y, m, lastDay(y, m));
    const to = end > today ? today : end;
    if (from <= to) for (const entity of ENTITY_ORDER) if (DATED.includes(entity)) plan.push({ company, entity, from, to });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return plan;
}
