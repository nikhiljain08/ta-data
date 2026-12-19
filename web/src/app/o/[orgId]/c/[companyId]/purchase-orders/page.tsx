import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext, loadList } from "@/lib/local/data";
import { totalsNote } from "@/lib/local/lists";
import { formatTallyDate } from "@/lib/local/time";

type Row = {
  id: string; company_id: string; voucher_number: string; date: string; party_ledger: string;
  order_due_date: string; amount: string; pending_qty: string; is_cancelled: boolean; is_optional: boolean;
};

export default async function PurchaseOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["date", "voucher_number", "party_ledger", "order_due_date", "amount", "pending_qty"], "purchase-orders");
  const columns: Column<Row>[] = [
    { key: "voucher_number", header: "PO number", sortable: true, cell: (r) => <Link href={`${c.base}/${r.id}`} className="font-medium text-foreground hover:underline">{r.voucher_number}</Link> },
    { key: "party_ledger", header: "Party", sortable: true, cell: (r) => r.party_ledger || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "date", header: "Date", sortable: true, cell: (r) => formatTallyDate(r.date) },
    { key: "order_due_date", header: "Due date", sortable: true, cell: (r) => formatTallyDate(r.order_due_date) },
    { key: "amount", header: "Total", sortable: true, align: "right", cell: (r) => c.money(r.company_id, r.amount) },
    { key: "pending_qty", header: "Pending qty", sortable: true, align: "right", cell: (r) => Number(r.pending_qty).toLocaleString("en-IN") },
    { key: "status", header: "Status", cell: (r) => (r.is_cancelled ? "Cancelled" : "Open") },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Purchase orders</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="purchase orders"
        searchPlaceholder="Search PO number or party"
        footer={(rows) => totalsNote("Total", rows.filter((r) => !r.is_cancelled).map((r) => ({ currency: c.currencyOf(r.company_id), amount: Number(r.amount) })))}
        loadPage={(p) => loadList<Row>("purchase-orders", c.scope, p)}
      />
    </div>
  );
}
