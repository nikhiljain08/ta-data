"use client";

import { useCompanyContext } from "@/contexts/company-context";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { TABLE, TABLE_BOX, cellClass, headClass, type TableColumn } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { formatDecimal } from "@/lib/format/money";
import { PAGE_SIZES, parseListState, type ListState } from "@/lib/url-state";
import { KINDS, type ListKindName, type ListOut } from "@/lib/local/list-route";
import { useList } from "@/hooks/use-list";
import { useUrlPatch } from "@/hooks/use-url-state";

export interface Column<Row> extends TableColumn<Row> {
  /** Needs the agent to accept `key` as a sort key; ignored by the agent otherwise. */
  sortable?: boolean;
  /** Direction of the first click on the header. */
  firstDir?: "asc" | "desc";
}

const ROW_H = "h-14";
const WHITE_PILL = "border-transparent px-4 font-bold";

/** A money amount in the company's own currency; INR gets the rupee format, any other currency shows its code. Never converted. */
export function AmountCell({ value, currency, className }: { value: string | null | undefined; currency: string; className?: string }) {
  if (currency === "INR" || currency === "") return <Money value={value} className={className} />;
  return <span className={cn("num", className)}>{currency} {formatDecimal(value)}</span>;
}

const fmt = (n: number) => n.toLocaleString("en-US");

export function rangeText(page: number, pageSize: number, shown: number, total: number): string {
  if (total === 0 || shown === 0) return "0 rows";
  return `${fmt(page * pageSize + 1)}–${fmt(page * pageSize + shown)} of ${fmt(total)}`;
}

export interface DataListViewProps<Row> {
  columns: Column<Row>[];
  rows: Row[];
  total: number;
  totals: { currency: string; amount: string }[];
  state: ListState;
  status: "loading" | "ready" | "error";
  /** Still showing the previous page while the next one loads. */
  busy?: boolean;
  exportHref: string;
  searchText: string;
  onSearchText?: (v: string) => void;
  onSort?: (key: string, dir: "asc" | "desc") => void;
  onPage?: (page: number) => void;
  onPageSize?: (size: number) => void;
  onRetry?: () => void;
  filters?: ReactNode;
  rowHref?: (row: Row) => string;
  rowKey?: (row: Row) => string;
  searchPlaceholder?: string;
  noun?: string;
}

/** The table, pager, totals and states. No data fetching: the page state comes in, changes go out. */
export function DataListView<Row>(p: DataListViewProps<Row>) {
  const { state } = p;
  const noun = p.noun ?? "rows";
  const pages = Math.max(1, Math.ceil(p.total / state.pageSize));
  const filtered = state.q !== "";
  return (
    <Panel label={noun} className="flex min-h-0 flex-1 flex-col p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 print:hidden">
        {p.filters && <div className="flex flex-wrap items-center gap-2">{p.filters}</div>}
        <span className="num text-sm text-muted-foreground" data-testid="matching">
          {p.status === "ready" ? `${fmt(p.total)} matching` : "\u00A0"}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:contents">
          <div className="relative max-sm:order-last max-sm:basis-full">
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label={`Search ${noun}`}
              placeholder={p.searchPlaceholder ?? `Search ${noun}…`}
              value={p.searchText}
              onChange={(e) => p.onSearchText?.(e.target.value)}
              maxLength={100}
              className="h-11 border-transparent pl-11 pr-10 sm:w-60 [&::-webkit-search-cancel-button]:hidden"
            />
            {p.searchText !== "" && (
              <button type="button" aria-label="Clear search" onClick={() => p.onSearchText?.("")} className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
          <a
            href={p.exportHref}
            download
            aria-disabled={p.total === 0}
            title="Downloads every matching row, not only this page"
            className={cn(buttonVariants({ size: "lg" }), "max-sm:ml-auto", p.total === 0 && "pointer-events-none opacity-50")}
          >
            <Download aria-hidden />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      <div className={cn("mt-4 min-h-0 flex-1", TABLE_BOX)} aria-busy={p.busy === true || p.status === "loading"}>
        <table className={cn(TABLE, "min-w-[760px]")}>
          <thead className="sticky top-0 z-10 bg-surface print:static">
            <tr>
              {p.columns.map((c) => {
                const active = c.sortable === true && state.sort === c.key;
                const sort = active ? (state.dir === "asc" ? "ascending" : "descending") : c.sortable ? "none" : undefined;
                const Icon = active ? (state.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th key={c.key} scope="col" aria-sort={sort} className={cn(headClass(c), "border-b border-border")}>
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => p.onSort?.(c.key, active ? (state.dir === "asc" ? "desc" : "asc") : (c.firstDir ?? "asc"))}
                        className={cn("-mx-2.5 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 transition-colors hover:bg-card hover:text-foreground", c.align === "right" && "flex-row-reverse", active && "font-bold text-foreground")}
                      >
                        {c.header}
                        <Icon aria-hidden className={cn("size-3.5", active ? "text-iris-foreground" : "opacity-40")} />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={cn("[&>tr:first-child>td]:border-t-0", p.busy && "opacity-60 transition-opacity")}>
            {p.status === "loading" &&
              Array.from({ length: 10 }).map((_, i) => (
                <tr key={i} className={ROW_H} aria-hidden>
                  {p.columns.map((c) => (
                    <td key={c.key} className={cellClass(c)}>
                      <div className={cn("h-3 rounded-full bg-muted skeleton-shimmer", c.align === "right" ? "ml-auto w-16" : "w-3/4")} />
                    </td>
                  ))}
                </tr>
              ))}
            {p.status === "ready" &&
              p.rows.map((r, i) => {
                const href = p.rowHref?.(r);
                return (
                  <tr key={p.rowKey ? p.rowKey(r) : i} className={cn("transition-colors hover:bg-card", ROW_H)}>
                    {p.columns.map((c, ci) => (
                      <td key={c.key} className={cn(cellClass(c), "max-w-[24rem] truncate", ci === 0 && "font-bold")}>
                        {ci === 0 && href ? (
                          <Link href={href} className="rounded text-primary hover:underline">
                            {c.cell(r)}
                          </Link>
                        ) : (
                          c.cell(r)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
          </tbody>
          {p.status === "ready" && p.rows.length > 0 && p.totals.length > 0 && (
            <tfoot className="sticky bottom-0 bg-surface print:static">
              <tr className="h-13">
                <td colSpan={Math.max(1, p.columns.length - 1)} className="border-t border-border px-4 py-2 text-muted-foreground">
                  Total of all {fmt(p.total)} matching {noun}
                  {p.totals.length > 1 ? " (one total per currency)" : ""}
                </td>
                <td className="whitespace-nowrap border-t border-border px-4 py-2 text-right font-extrabold" data-testid="totals">
                  {p.totals.map((t) => (
                    <div key={t.currency} data-currency={t.currency}>
                      <AmountCell value={t.amount} currency={t.currency} />
                      {p.totals.length > 1 && <span className="ml-1 font-medium text-muted-foreground">{t.currency}</span>}
                    </div>
                  ))}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
        {p.status === "error" && (
          <StateBlock className="bg-transparent" kind="error" title="This list could not be read" action={p.onRetry && <Button className="mt-3" onClick={p.onRetry}>Try again</Button>} />
        )}
        {p.status === "ready" && p.rows.length === 0 && (
          <StateBlock className="bg-transparent" kind="empty" title={filtered ? `No ${noun} match` : `No ${noun} yet`} hint={filtered ? "Nothing matches this search. Try fewer words." : "Nothing matches. Try changing the filters or the period."} />
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground print:hidden">
        <span className="num" data-testid="range">{p.status === "ready" ? rangeText(state.page, state.pageSize, p.rows.length, p.total) : "\u00A0"}</span>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 sm:mr-2">
            <span className="max-sm:sr-only">Rows</span>
            <select
              aria-label="Rows per page"
              value={state.pageSize}
              onChange={(e) => p.onPageSize?.(Number(e.target.value))}
              className="h-10 cursor-pointer rounded-full bg-surface px-3 text-sm font-bold text-foreground"
            >
              {PAGE_SIZES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <Button type="button" variant="outline" className={WHITE_PILL} aria-label="Previous page" disabled={state.page <= 0} onClick={() => p.onPage?.(state.page - 1)}>
            <ChevronLeft aria-hidden className="sm:hidden" /><span className="max-sm:hidden">Previous</span>
          </Button>
          <span className="num px-1">Page {fmt(state.page + 1)} of {fmt(pages)}</span>
          <Button type="button" variant="outline" className={WHITE_PILL} aria-label="Next page" disabled={state.page + 1 >= pages} onClick={() => p.onPage?.(state.page + 1)}>
            <ChevronRight aria-hidden className="sm:hidden" /><span className="max-sm:hidden">Next</span>
          </Button>
        </div>
      </div>
    </Panel>
  );
}

export interface DataListProps<Row> {
  kind: ListKindName;
  columns: Column<Row>[];
  filters?: ReactNode;
  rowHref?: (row: Row) => string;
  rowKey?: (row: Row) => string;
  noun?: string;
  searchPlaceholder?: string;
  /** False when the agent's total would mislead (stock value before it is filled). A function decides from the rows on this page. */
  showTotals?: boolean | ((rows: Row[]) => boolean);
}

function totalsOf<Row>(show: DataListProps<Row>["showTotals"], rows: Row[], totals: { currency: string; amount: string }[]) {
  const on = typeof show === "function" ? show(rows) : show !== false;
  return on ? totals : [];
}

/** One list on the website: the URL holds q, sort, dir, page, pageSize and the page's own filter keys; the agent does the work. */
export function DataList<Row extends Record<string, unknown> = ListOut["rows"][number]>(p: DataListProps<Row>) {
  const sp = useSearchParams();
  const patch = useUrlPatch();
  const k = KINDS[p.kind];
  const state = parseListState(new URLSearchParams(sp.toString()), { sortable: k.sortable, defaultSort: k.defaultSort, defaultDir: k.defaultDir });
  const list = useList(p.kind, sp.toString());
  // One company picked: the same name on every row says nothing.
  const { companyName } = useCompanyContext();
  const columns = companyName === null ? p.columns : p.columns.filter((c) => c.key !== "company");

  const [text, setText] = useState(state.q);
  const [pushedQ, setPushedQ] = useState(state.q);
  const [seenQ, setSeenQ] = useState(state.q);
  // The URL is the truth: a back button or a link changes q from outside. Our own pushes are not echoed back into the box.
  if (seenQ !== state.q) {
    setSeenQ(state.q);
    if (state.q !== pushedQ) {
      setPushedQ(state.q);
      setText(state.q);
    }
  }
  useEffect(() => {
    const next = text.trim();
    if (next === pushedQ) return;
    const t = setTimeout(() => {
      setPushedQ(next);
      patch({ q: next || null, page: null });
    }, 250);
    return () => clearTimeout(t);
  }, [text, pushedQ, patch]);

  const data = list.data;
  // A page past the end came back as the last page: make the URL say so.
  useEffect(() => {
    if (data && !list.isPlaceholderData && data.page !== state.page) patch({ page: data.page > 0 ? String(data.page + 1) : null });
  }, [data, list.isPlaceholderData, state.page, patch]);

  const status = list.isError && !data ? "error" : data ? "ready" : "loading";
  return (
    <DataListView<Row>
      columns={columns}
      rows={(data?.rows ?? []) as unknown as Row[]}
      total={data?.total ?? 0}
      totals={totalsOf(p.showTotals, (data?.rows ?? []) as unknown as Row[], data?.totals ?? [])}
      state={state}
      status={status}
      busy={list.isPlaceholderData || list.isFetching}
      exportHref={list.exportHref}
      searchText={text}
      onSearchText={setText}
      onSort={(key, dir) => patch({ sort: key, dir, page: null })}
      onPage={(pg) => patch({ page: pg > 0 ? String(pg + 1) : null })}
      onPageSize={(s) => patch({ pageSize: s === 50 ? null : String(s), page: null })}
      onRetry={() => void list.refetch()}
      filters={p.filters}
      rowHref={p.rowHref}
      rowKey={p.rowKey}
      noun={p.noun}
      searchPlaceholder={p.searchPlaceholder}
    />
  );
}

/** Filter chips bound to one URL key; "all" removes the key and resets to page 1. An unknown value in the URL counts as "all". */
export function UrlChips({ param, options, label }: { param: string; options: readonly { key: string; label: string }[]; label: string }) {
  const sp = useSearchParams();
  const patch = useUrlPatch();
  const current = options.find((o) => o.key !== "all" && o.key.toLowerCase() === (sp.get(param) ?? "").toLowerCase())?.key ?? "all";
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={current === o.key}
          onClick={() => patch({ [param]: o.key === "all" ? null : o.key, page: null })}
          className={cn(
            "h-10 cursor-pointer rounded-full px-4 text-[13px] font-bold transition-colors",
            current === o.key ? "bg-iris text-white" : "bg-surface text-foreground hover:bg-accent",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
