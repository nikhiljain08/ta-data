"use client";

import { Suspense } from "react";
import { DataList } from "@/components/data-list";
import { STOCK_COLUMNS, STOCK_NOTE, stockTotalsVisible, type StockListRow } from "@/components/stock-columns";
import { PageHeader } from "@/components/ui/page-header";

export default function StockPage() {
  return (
    <div className="page-enter flex h-full flex-col">
      <PageHeader title="Stock items" subtitle="Items in the synced books" className="px-4 pt-4 md:px-6" />
      <p className="mx-4 mb-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground md:mx-6">{STOCK_NOTE}</p>
      <Suspense fallback={null}>
        <DataList<StockListRow> kind="stock-items" noun="stock items" columns={STOCK_COLUMNS} showTotals={stockTotalsVisible} rowHref={(r) => `/stock-item/${r.id}`} rowKey={(r) => String(r.id)} />
      </Suspense>
    </div>
  );
}
