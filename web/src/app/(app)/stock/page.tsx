"use client";

import { Suspense } from "react";
import { AmountCell, DataList, type Column } from "@/components/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { stockHasData } from "@/lib/local/stock-adapt";
import { formatQty } from "@/lib/format/quantity";

type StockRow = {
  id: number;
  name: string;
  parent: string;
  base_units: string;
  hsn_code: string;
  closing_balance: string;
  closing_rate: string;
  closing_value: string;
  currency: string;
  company_name: string;
};

const has = (r: StockRow) => stockHasData({ balance: r.closing_balance, rate: r.closing_rate, value: r.closing_value });
const na = <span className="text-muted-foreground">Not available yet</span>;

const COLUMNS: Column<StockRow>[] = [
  { key: "name", header: "Item", sortable: true, cell: (r) => r.name },
  { key: "parent", header: "Group", sortable: true, cell: (r) => r.parent || "—" },
  { key: "company", header: "Company", cell: (r) => r.company_name },
  {
    key: "closing_balance",
    header: "Closing quantity",
    sortable: true,
    firstDir: "desc",
    align: "right",
    cell: (r) => (has(r) ? <span className="num">{formatQty(r.closing_balance)}{r.base_units ? ` ${r.base_units}` : ""}</span> : na),
  },
  { key: "closing_rate", header: "Rate", sortable: true, firstDir: "desc", align: "right", cell: (r) => (has(r) ? <AmountCell value={r.closing_rate} currency={r.currency} /> : na) },
  { key: "closing_value", header: "Value", sortable: true, firstDir: "desc", align: "right", cell: (r) => (has(r) ? <AmountCell value={r.closing_value} currency={r.currency} /> : na) },
];

export default function StockPage() {
  return (
    <div className="page-enter flex h-full flex-col">
      <PageHeader title="Stock items" subtitle="Items in the synced books" className="px-4 pt-4 md:px-6" />
      <p className="mx-4 mb-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground md:mx-6">
        Quantities and values show "Not available yet" until they are synced: TallyPrime can crash when asked for them. No total is shown for that reason.
      </p>
      <Suspense fallback={null}>
        <DataList<StockRow> kind="stock-items" noun="stock items" columns={COLUMNS} showTotals={false} rowHref={(r) => `/stock-item/${r.id}`} rowKey={(r) => String(r.id)} />
      </Suspense>
    </div>
  );
}
