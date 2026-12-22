import { dayBefore, stockDates } from "../../sync/stock-dates";
import type { Sql } from "./db";
import type { StockMissing } from "./types";

export interface CompanyStock {
  opening: bigint;
  closing: bigint;
}

interface Row {
  id: number;
  books_from: string;
  stock_synced_at: string | null;
  items: number;
  ledgers: number;
  now_value: string;
  by_hand: number;
}

const localDay = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Opening and closing stock of a period per company (D85), from values Tally itself worked out: the live Stock Summary for its own day and
 * later, the stored month ends before that. A day without a value gives the reason instead, never an estimate.
 * "by-hand": ledgers under Stock-in-Hand carry a balance, so Tally may take the stock from them and not from the items.
 */
export function periodStock(sql: Sql, companyId: number | null, from: string | null, to: string | null): Map<number, CompanyStock | StockMissing> {
  const rows = sql.all<Row>(
    `WITH RECURSIVE hand(company_id, name) AS (
       SELECT id, 'Stock-in-Hand' FROM companies WHERE (@cid IS NULL OR id = @cid)
       UNION
       SELECT g.company_id, g.name FROM ledger_groups g JOIN hand h ON g.company_id = h.company_id AND g.parent = h.name
     )
     SELECT c.id AS id, replace(c.books_from, '-', '') AS books_from, c.stock_synced_at AS stock_synced_at,
            (SELECT count(*) FROM stock_items s WHERE s.company_id = c.id) AS items,
            (SELECT count(*) FROM ledgers l WHERE l.company_id = c.id) AS ledgers,
            (SELECT CAST(coalesce(sum(s.closing_value), 0) AS TEXT) FROM stock_items s WHERE s.company_id = c.id) AS now_value,
            EXISTS (SELECT 1 FROM ledgers l JOIN hand h ON h.company_id = l.company_id AND h.name = l.parent
                     WHERE l.company_id = c.id AND (l.closing_balance <> 0 OR l.opening_balance <> 0)) AS by_hand
       FROM companies c WHERE (@cid IS NULL OR c.id = @cid)`,
    { cid: companyId },
  );
  const stored = new Map<string, bigint>();
  for (const v of sql.all<{ company_id: number; date: string; value: string }>(
    "SELECT company_id, date, CAST(value AS TEXT) AS value FROM stock_values WHERE stale = 0 AND (@cid IS NULL OR company_id = @cid)", { cid: companyId })) {
    stored.set(`${v.company_id}/${v.date}`, BigInt(v.value));
  }
  const out = new Map<number, CompanyStock | StockMissing>();
  for (const c of rows) {
    // Found in Tally but never synced: it adds nothing to any figure, so it must not hide the stock of the others.
    if (c.items === 0 && c.ledgers === 0) {
      out.set(c.id, { opening: 0n, closing: 0n });
      continue;
    }
    if (c.by_hand === 1) {
      out.set(c.id, "by-hand");
      continue;
    }
    if (c.stock_synced_at === null || !/^\d{8}$/.test(c.books_from)) {
      out.set(c.id, "reading");
      continue;
    }
    if (c.items === 0) {
      out.set(c.id, { opening: 0n, closing: 0n });
      continue;
    }
    const live = localDay(c.stock_synced_at);
    const at = (day: string | null): bigint | StockMissing => {
      if (day === null || day >= live) return BigInt(c.now_value);
      const d = day < c.books_from ? dayBefore(c.books_from) : day;
      return stored.get(`${c.id}/${d}`) ?? (stockDates(c.books_from, live).includes(d) ? "reading" : "date");
    };
    const opening = at(from === null ? dayBefore(c.books_from) : dayBefore(from));
    const closing = at(to);
    if (typeof opening === "string") out.set(c.id, typeof closing === "string" && closing === "date" ? closing : opening);
    else out.set(c.id, typeof closing === "string" ? closing : { opening, closing });
  }
  return out;
}
