import { notFound } from "next/navigation";
import { formatInr, sumIfSameCurrency } from "./money";

export const PAGE_SIZE = 50;
export type ListParams = { page: number; q: string; sort: string | null; dir: "asc" | "desc" };

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// `page` in the URL is 1-based; everything inside the code is 0-based.
export function parseListParams(sp: SP, sortable: string[]): ListParams {
  const n = Number.parseInt(first(sp.page) ?? "1", 10);
  const page = Number.isFinite(n) && n > 0 ? Math.min(n, 100_000) - 1 : 0;
  const sort = first(sp.sort);
  return {
    page,
    q: (first(sp.q) ?? "").trim().slice(0, 100),
    sort: sort && sortable.includes(sort) ? sort : null,
    dir: first(sp.dir) === "desc" ? "desc" : "asc",
  };
}

export function listHref(base: string, p: ListParams): string {
  const qs = new URLSearchParams();
  if (p.page > 0) qs.set("page", String(p.page + 1));
  if (p.q) qs.set("q", p.q);
  if (p.sort) {
    qs.set("sort", p.sort);
    qs.set("dir", p.dir);
  }
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}

export function orNotFound<T>(row: T | null | undefined): T {
  if (row === null || row === undefined) notFound();
  return row;
}

// Rows from several companies are added up only when they share one currency.
export function totalsNote(label: string, rows: { currency: string; amount: number }[]): string | null {
  if (rows.length === 0) return null;
  const { total, currencies } = sumIfSameCurrency(rows);
  if (total === null) return `Not totalled: companies use more than one currency (${currencies.join(", ")}).`;
  return `${label} on this page: ${currencies[0] === "INR" ? formatInr(total) : `${currencies[0]} ${Math.round(total).toLocaleString("en-US")}`}`;
}
