"use client";

import { DataList } from "@/components/data-list";
import { STOCK_COLUMNS, STOCK_NOTE, stockTotalsVisible, type StockListRow } from "@/components/stock-columns";
import { ListPage } from "@/components/ui/list-page";

export default function StockPage() {
  return (
    <ListPage title="Stock items" subtitle="Items in the synced books" note={STOCK_NOTE}>
      <DataList<StockListRow> kind="stock-items" noun="stock items" columns={STOCK_COLUMNS} showTotals={stockTotalsVisible} rowHref={(r) => `/stock-item/${r.id}`} rowKey={(r) => String(r.id)} />
    </ListPage>
  );
}
