"use client";

import { useCompanyContext } from "@/contexts/company-context";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { StateBlock } from "@/components/ui/state-block";
import { cn } from "@/lib/utils";
import { formatDecimal } from "@/lib/format/money";
import { PAGE_SIZES, parseListState, type ListState } from "@/lib/url-state";
import { KINDS, type ListKindName, type ListOut } from "@/lib/local/list-route";
import { useList } from "@/hooks/use-list";
import { useUrlPatch } from "@/hooks/use-url-state";

export interface Column<Row> {
  key: string;
  header: string;
  /** Needs the agent to accept `key` as a sort key; ignored by the agent otherwise. */
  sortable?: boolean;
  /** Direction of the first click on the header. */
  firstDir?: "asc" | "desc";
  align?: "right";
  cell: (row: Row) => ReactNode;
}

const ROW_H = "h-11";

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
    <section aria-label={noun} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5 md:px-6">
        <div className="flex flex-1 flex-wrap items-center gap-1.5">{p.filters}</div>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label={`Search ${noun}`}
            placeholder={p.searchPlaceholder ?? `Search ${noun}…`}
            value={p.searchText}
            onChange={(e) => p.onSearchText?.(e.target.value)}
            maxLength={100}
            className="h-7 w-56 pl-8 text-xs"
          />
          {p.searchText !== "" && (
            <button type="button" aria-label="Clear search" onClick={() => p.onSearchText?.("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <span className="num text-xs text-muted-foreground" data-testid="matching">
          {p.status === "ready" ? `${fmt(p.total)} matching` : "\u00A0"}
        </span>
        <a
          href={p.exportHref}
          download
          aria-disabled={p.total === 0}
          title="Downloads every matching row, not only this page"
          className={cn("inline-flex h-7 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[0.8rem] font-medium hover:bg-muted", p.total === 0 && "pointer-events-none opacity-50")}
        >
          <Download aria-hidden className="h-3.5 w-3.5" />
          <span>Export CSV</span>
        </a>
      </div>

      <div className="min-h-0 flex-1 overflow-auto" aria-busy={p.busy === true || p.status === "loading"}>
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead className="sticky top-0 z-10 border-b border-border bg-card">
            <tr>
              {p.columns.map((c) => {
                const active = c.sortable === true && state.sort === c.key;
                const sort = active ? (state.dir === "asc" ? "ascending" : "descending") : c.sortable ? "none" : undefined;
                const Icon = active ? (state.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th key={c.key} scope="col" aria-sort={sort} className={cn("whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground", c.align === "right" ? "text-right" : "text-left")}>
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => p.onSort?.(c.key, active ? (state.dir === "asc" ? "desc" : "asc") : (c.firstDir ?? "asc"))}
                        className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", c.align === "right" && "flex-row-reverse", active && "text-foreground")}
                      >
                        {c.header}
                        <Icon aria-hidden className={cn("h-3 w-3", !active && "opacity-40")} />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={cn(p.busy && "opacity-60 transition-opacity")}>
            {p.status === "loading" &&
              Array.from({ length: 10 }).map((_, i) => (
                <tr key={i} className={cn("border-b border-border/50", ROW_H)} aria-hidden>
                  {p.columns.map((c) => (
                    <td key={c.key} className="px-3">
                      <div className={cn("h-3 rounded bg-muted skeleton-shimmer", c.align === "right" ? "ml-auto w-16" : "w-3/4")} />
                    </td>
                  ))}
                </tr>
              ))}
            {p.status === "ready" &&
              p.rows.map((r, i) => {
                const href = p.rowHref?.(r);
                return (
                  <tr key={p.rowKey ? p.rowKey(r) : i} className={cn("border-b border-border/50 hover:bg-muted/50", ROW_H)}>
                    {p.columns.map((c, ci) => (
                      <td key={c.key} className={cn("max-w-[22rem] truncate px-3 text-xs", c.align === "right" && "text-right")}>
                        {ci === 0 && href ? (
                          <Link href={href} className="font-medium text-primary hover:underline">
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
            <tfoot>
              <tr className="border-t border-border bg-muted/30">
                <td colSpan={Math.max(1, p.columns.length - 1)} className="px-3 py-2 text-xs font-medium text-muted-foreground">
                  Total of all {fmt(p.total)} matching {noun}
                  {p.totals.length > 1 ? " (one total per currency)" : ""}
                </td>
                <td className="px-3 py-2 text-right text-xs font-semibold" data-testid="totals">
                  {p.totals.map((t) => (
                    <div key={t.currency} data-currency={t.currency}>
                      <AmountCell value={t.amount} currency={t.currency} />
                      {p.totals.length > 1 && <span className="ml-1 text-muted-foreground">{t.currency}</span>}
                    </div>
                  ))}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
        {p.status === "error" && (
          <div className="p-6">
            <StateBlock kind="error" title="This list could not be read" action={p.onRetry && <Button size="sm" variant="outline" onClick={p.onRetry}>Try again</Button>} />
          </div>
        )}
        {p.status === "ready" && p.rows.length === 0 && (
          <div className="p-6">
            <StateBlock kind="empty" title={filtered ? `No ${noun} match` : `No ${noun} yet`} hint={filtered ? "Nothing matches this search. Try fewer words." : "Nothing matches. Try changing the filters or the period."} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground md:px-6">
        <span className="num" data-testid="range">{p.status === "ready" ? rangeText(state.page, state.pageSize, p.rows.length, p.total) : "\u00A0"}</span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1">
            Rows
            <select
              aria-label="Rows per page"
              value={state.pageSize}
              onChange={(e) => p.onPageSize?.(Number(e.target.value))}
              className="h-7 rounded-md border border-border bg-background px-1 text-xs"
            >
              {PAGE_SIZES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <Button type="button" size="sm" variant="outline" aria-label="Previous page" disabled={state.page <= 0} onClick={() => p.onPage?.(state.page - 1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <span className="num">Page {fmt(state.page + 1)} of {fmt(pages)}</span>
          <Button type="button" size="sm" variant="outline" aria-label="Next page" disabled={state.page + 1 >= pages} onClick={() => p.onPage?.(state.page + 1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </section>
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
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={current === o.key}
          onClick={() => patch({ [param]: o.key === "all" ? null : o.key, page: null })}
          className={cn(
            "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
            current === o.key ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
