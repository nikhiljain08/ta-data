"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStockItems } from "@/hooks/use-stock-po";
import { useUrlState } from "@/hooks/use-url-state";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";
import { formatQty } from "@/lib/format/quantity";
import { pickOne } from "@/lib/url-state";
import { STOCK_SORTS, filterStock, sortStock, stockHasData, type StockRow, type StockSort } from "@/lib/local/stock-adapt";

const th = "px-4 py-2 text-[10px] font-medium uppercase text-muted-foreground";

export function StockTable({ rows }: { rows: StockRow[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border bg-muted/30">
            <th className={`${th} text-left`}>Item</th>
            <th className={`${th} text-left`}>Group</th>
            <th className={`${th} text-right`}>Closing quantity</th>
            <th className={`${th} text-right`}>Rate</th>
            <th className={`${th} text-right`}>Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const has = stockHasData(r);
            const cur = r.currency !== "INR" && <span className="ml-1 text-muted-foreground">{r.currency}</span>;
            return (
              <tr key={r.id} className="border-b border-border/50 last:border-0">
                <td className="px-4 py-2">
                  <Link href={`/stock-item/${r.id}`} className="text-primary hover:underline">{r.name}</Link>
                  <span className="block text-[11px] text-muted-foreground">{r.company}{r.hsn ? ` · HSN ${r.hsn}` : ""}</span>
                </td>
                <td className="px-4 py-2 text-muted-foreground">{r.group || "—"}</td>
                <td className="px-4 py-2 text-right">
                  {has ? <span className="num">{formatQty(r.balance)}{r.unit ? ` ${r.unit}` : ""}</span> : <span className="text-muted-foreground">Not available yet</span>}
                </td>
                <td className="px-4 py-2 text-right"><Money value={r.rate} hasData={has} />{has && cur}</td>
                <td className="px-4 py-2 text-right"><Money value={r.value} hasData={has} />{has && cur}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const SORT_LABEL: Record<StockSort, string> = { name: "Name", group: "Group", value: "Value", balance: "Quantity" };

function Inner() {
  const { data = [], isLoading, isError } = useStockItems();
  const [urlQ, setUrlQ] = useUrlState("q");
  const [urlSort, setUrlSort] = useUrlState("sort");
  const sort = pickOne(urlSort, STOCK_SORTS, "name");
  const [q, setQ] = useState(urlQ);
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => setUrlQ(q || null), 250);
    return () => clearTimeout(t);
  }, [q, urlQ, setUrlQ]);

  const rows = useMemo(() => sortStock(filterStock(data, urlQ), sort), [data, urlQ, sort]);
  const unfilled = data.length > 0 && data.every((r) => !stockHasData(r));

  const exportCsv = () =>
    downloadCsv(
      csvFileName("stock-items"),
      toCsv(
        ["Item", "Company", "Group", "Category", "HSN", "Unit", "Currency", "Closing quantity", "Rate", "Value"],
        rows.map((r) => {
          const has = stockHasData(r);
          return [r.name, r.company, r.group, r.category, r.hsn, r.unit, r.currency, has ? r.balance : "", has ? r.rate : "", has ? r.value : ""];
        }),
      ),
    );

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader
        title="Stock items"
        subtitle="Items in the synced books"
        actions={
          <Button variant="outline" size="sm" className="gap-1.5" disabled={rows.length === 0} onClick={exportCsv} title="Downloads the rows shown">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        }
      />
      {unfilled && (
        <p className="mb-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Stock quantities and values are not available yet: TallyPrime can crash when asked for them, so they are not requested. Item names, groups and movements are shown.
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search stock items" placeholder="Search items, groups, HSN…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-64 pl-8 text-sm" />
        </div>
        {STOCK_SORTS.map((k) => (
          <button key={k} onClick={() => setUrlSort(k === "name" ? null : k)} aria-pressed={sort === k} className={`rounded-full border px-2.5 py-1 text-xs ${sort === k ? "border-primary text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
            {SORT_LABEL[k]}
          </button>
        ))}
        <span className="num ml-auto text-xs text-muted-foreground">{rows.length.toLocaleString("en-IN")} {rows.length === 1 ? "item" : "items"}</span>
      </div>
      {isLoading ? (
        <StateBlock kind="loading" />
      ) : isError ? (
        <StateBlock kind="error" />
      ) : rows.length === 0 ? (
        <StateBlock kind="empty" title="No stock items found" hint={urlQ ? "Nothing matches this search." : "No stock item is synced for this company yet."} />
      ) : (
        <StockTable rows={rows} />
      )}
    </div>
  );
}

export function StockView() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}

