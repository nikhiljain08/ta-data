import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { AmountCell, DataListView, rangeText, type Column, type DataListViewProps } from "@/components/data-list";
import type { ListState } from "@/lib/url-state";

type R = { id: string; name: string; amount: string };
const cols: Column<R>[] = [
  { key: "name", header: "Name", sortable: true, cell: (r) => r.name },
  { key: "amount", header: "Amount", sortable: true, align: "right", cell: (r) => <AmountCell value={r.amount} currency="INR" /> },
];
const state: ListState = { q: "", sort: "name", dir: "asc", page: 0, pageSize: 50 };
const rows: R[] = [{ id: "1", name: "Alpha", amount: "1000" }, { id: "2", name: "Beta", amount: "250.50" }, { id: "3", name: "Gamma", amount: "0" }];
const base: DataListViewProps<R> = { columns: cols, rows, total: 3, totals: [], state, status: "ready", exportHref: "/w/api/data/list/x?format=csv", searchText: "", noun: "ledgers" };
const view = (o: Partial<DataListViewProps<R>> = {}) => html(<DataListView<R> {...base} {...o} />);

describe("DataListView", () => {
  it("renders every row of the page", () => {
    const out = view();
    for (const n of ["Alpha", "Beta", "Gamma"]) expect(out).toContain(n);
    expect(out.match(/<tbody[\s\S]*<\/tbody>/)![0].match(/<tr/g)).toHaveLength(3);
  });
  it("shows matching count, range and the CSV link with the same params", () => {
    const out = view({ total: 12430, rows });
    expect(out).toContain("12,430 matching");
    expect(out).toContain("1–3 of 12,430");
    expect(out).toContain('href="/w/api/data/list/x?format=csv"');
    expect(out).toContain("Page 1 of 249");
  });
  it("two currencies give two totals, never one number", () => {
    const out = view({ totals: [{ currency: "INR", amount: "1250.50" }, { currency: "USD", amount: "99.00" }] });
    const t = out.match(/data-testid="totals"[\s\S]*?<\/td>/)![0];
    expect(t.match(/data-currency=/g)).toHaveLength(2);
    expect(t).toContain("₹1,250.50");
    expect(t).toContain("USD 99.00");
    expect(t).not.toContain("1,349");
    expect(out).toContain("one total per currency");
  });
  it("one currency gives one total; none gives no totals row", () => {
    expect(view({ totals: [{ currency: "INR", amount: "5" }] }).match(/data-currency=/g)).toHaveLength(1);
    expect(view({ totals: [] })).not.toContain("<tfoot");
  });
  it("empty state; with a search it says nothing matches", () => {
    expect(view({ rows: [], total: 0 })).toContain("No ledgers yet");
    const out = view({ rows: [], total: 0, state: { ...state, q: "zzz" } });
    expect(out).toContain("No ledgers match");
    expect(out).not.toContain("<tfoot");
    expect(out).toContain("0 rows");
  });
  it("loading shows skeleton rows and no totals; error shows an alert", () => {
    const l = view({ status: "loading", rows: [] });
    expect(l).toContain("skeleton-shimmer");
    expect(l).toContain('aria-busy="true"');
    const e = view({ status: "error", rows: [] });
    expect(e).toContain('role="alert"');
    expect(e).toContain("Try again");
  });
  it("aria-sort marks the active column only", () => {
    const out = view({ state: { ...state, sort: "amount", dir: "desc" } });
    expect(out).toContain('aria-sort="descending"');
    expect(out).toContain('aria-sort="none"');
    expect(out).not.toContain('aria-sort="ascending"');
    expect(view()).toContain('aria-sort="ascending"');
  });
  it("a column without sortable has no button and no aria-sort", () => {
    const out = view({ columns: [{ key: "n", header: "Plain", cell: (r) => r.name }] });
    expect(out).not.toContain("aria-sort");
    expect(out).toContain("Plain");
  });
  it("first and last page disable the right pager button", () => {
    const btn = (out: string, label: string) => out.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))![0];
    const off = (tag: string) => /\sdisabled=""/.test(tag);
    const first = view({ total: 120 });
    expect(off(btn(first, "Previous page"))).toBe(true);
    expect(off(btn(first, "Next page"))).toBe(false);
    const last = view({ total: 120, state: { ...state, page: 2 } });
    expect(off(btn(last, "Next page"))).toBe(true);
    expect(off(btn(last, "Previous page"))).toBe(false);
  });
  it("first column links to the row", () => {
    expect(view({ rowHref: (r) => `/ledger/${r.id}` })).toContain('href="/ledger/1"');
  });
  it("search box shows the typed text", () => expect(view({ searchText: "abc" })).toContain('value="abc"'));
});

describe("rangeText / AmountCell", () => {
  it("page 3 of 50", () => expect(rangeText(2, 50, 50, 12430)).toBe("101–150 of 12,430"));
  it("empty", () => expect(rangeText(0, 50, 0, 0)).toBe("0 rows"));
  it("non-INR keeps its code, no rupee sign", () => {
    const out = html(<AmountCell value="1234.5" currency="USD" />);
    expect(out).toContain("USD 1,234.50");
    expect(out).not.toContain("₹");
  });
});
