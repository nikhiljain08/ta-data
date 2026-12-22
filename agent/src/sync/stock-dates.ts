const toDate = (s: string): Date => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
const fmt = (d: Date): string => d.toISOString().slice(0, 10).replaceAll("-", "");

export const dayBefore = (s: string): string => fmt(new Date(toDate(s).getTime() - 86_400_000));

/** Last day of a month; month 0 is January, and months outside 0..11 roll over like Date does. */
const monthEnd = (year: number, month: number): string => fmt(new Date(Date.UTC(year, month + 1, 0)));

/**
 * The dates whose stock value profit and loss needs (D85), most needed first: the day before the books start (the opening stock), every
 * 31 March since, and every month end of this financial year and the one before. Today is not one of them: the live Stock Summary covers it.
 * Bounded on purpose (about 25 requests for two years of books): each date is one report Tally has to work out.
 */
export function stockDates(booksFrom: string, today: string): string[] {
  if (booksFrom > today) return [];
  const y = Number(today.slice(0, 4));
  const fy = Number(today.slice(4, 6)) >= 4 ? y : y - 1;
  const opening = dayBefore(booksFrom);
  const out = [opening];
  const add = (d: string): void => {
    if (d > opening && d < today && !out.includes(d)) out.push(d);
  };
  for (let year = fy; year >= Number(booksFrom.slice(0, 4)); year--) add(monthEnd(year, 2));
  for (let m = 11; m >= -12; m--) add(monthEnd(fy, 3 + m));
  return out;
}
