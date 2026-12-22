"use client";

import { Suspense } from "react";
import { AmountCell, DataList, UrlChips, type Column } from "@/components/data-list";
import { PoStatusChip } from "@/components/po-status-chip";
import { DateText } from "@/components/ui/date-text";
import { PageHeader } from "@/components/ui/page-header";
import { adaptPoRow } from "@/lib/local/po-adapt";

type PoListRow = {
  id: number; voucher_number: string; date: string; party_ledger: string; order_due_date: string; amount: string; currency: string;
  company_name: string; item_count: number; billed_qty: string; pending_qty: string; is_cancelled: boolean; is_optional: boolean;
};

const STATUSES = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "billed", label: "Fully billed" },
  { key: "cancelled", label: "Cancelled" },
];

const COLUMNS: Column<PoListRow>[] = [
  { key: "voucher_number", header: "Order", sortable: true, cell: (r) => r.voucher_number || "(no number)" },
  { key: "party_ledger", header: "Party", sortable: true, cell: (r) => r.party_ledger || "—" },
  { key: "date", header: "Date", sortable: true, firstDir: "desc", cell: (r) => <DateText value={r.date} className="num" /> },
  { key: "order_due_date", header: "Due", sortable: true, cell: (r) => <DateText value={r.order_due_date} className="num" /> },
  { key: "items", header: "Items", align: "right", cell: (r) => <span className="num">{Number(r.item_count).toLocaleString("en-IN")}</span> },
  { key: "status", header: "Status", cell: (r) => <PoStatusChip status={adaptPoRow(r as unknown as Parameters<typeof adaptPoRow>[0]).status} /> },
  { key: "amount", header: "Amount", sortable: true, firstDir: "desc", align: "right", cell: (r) => <AmountCell value={r.amount} currency={r.currency} /> },
];

export default function PurchaseOrdersPage() {
  return (
    <div className="page-enter flex h-full flex-col">
      <PageHeader title="Purchase orders" subtitle="Orders placed with suppliers" className="px-4 pt-4 md:px-6" />
      <Suspense fallback={null}>
        <DataList<PoListRow>
          kind="purchase-orders"
          noun="purchase orders"
          columns={COLUMNS}
          filters={<UrlChips param="status" label="Order status" options={STATUSES} />}
          rowHref={(r) => `/purchase-order/${r.id}`}
          rowKey={(r) => String(r.id)}
        />
      </Suspense>
    </div>
  );
}
