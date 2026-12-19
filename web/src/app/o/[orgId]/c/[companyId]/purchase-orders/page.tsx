import { DataTable, type Column } from "@/components/data-table";
import { listContext } from "@/lib/v2/list-context";
import { loadList, totalsNote } from "@/lib/v2/lists";
import { formatAmount } from "@/lib/v2/overview";

type Item = { id: string; stock_item_name: string; quantity: number; rate: number; amount: number; godown_name: string };
type Row = {
  id: string; company_id: string; voucher_number: string; date: string; party_ledger: string;
  order_due_date: string; narration: string; is_cancelled: boolean; purchase_order_items: Item[];
};

export default async function PurchaseOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["date", "voucher_number", "party_ledger", "order_due_date"], "purchase-orders");
  const total = (r: Row) => (r.purchase_order_items ?? []).reduce((t, i) => t + Math.abs(Number(i.amount)), 0);
  const columns: Column<Row>[] = [
    {
      key: "voucher_number", header: "PO number", sortable: true,
      cell: (r) => (
        <details>
          <summary className="cursor-pointer font-medium text-foreground">{r.voucher_number}</summary>
          <table className="mt-2 w-full text-xs">
            <thead><tr className="text-left text-muted-foreground"><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th><th>Godown</th></tr></thead>
            <tbody>
              {(r.purchase_order_items ?? []).map((i) => (
                <tr key={i.id}>
                  <td>{i.stock_item_name}</td>
                  <td>{Number(i.quantity)}</td>
                  <td>{formatAmount(Number(i.rate), c.currencyOf(r.company_id))}</td>
                  <td>{formatAmount(Math.abs(Number(i.amount)), c.currencyOf(r.company_id))}</td>
                  <td>{i.godown_name || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.narration && <p className="mt-2 text-xs italic text-muted-foreground">{r.narration}</p>}
        </details>
      ),
    },
    { key: "party_ledger", header: "Party", sortable: true, cell: (r) => r.party_ledger || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "date", header: "Date", sortable: true, cell: (r) => r.date },
    { key: "order_due_date", header: "Due date", sortable: true, cell: (r) => r.order_due_date || "-" },
    { key: "total", header: "Total", align: "right", cell: (r) => formatAmount(total(r), c.currencyOf(r.company_id)) },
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
        footer={(rows) => totalsNote("Total", rows.filter((r) => !r.is_cancelled).map((r) => ({ currency: c.currencyOf(r.company_id), amount: total(r) })))}
        loadPage={(p) =>
          loadList<Row>(c.db, {
            table: "purchase_orders",
            cols: "id, company_id, voucher_number, date, party_ledger, order_due_date, narration, is_cancelled, purchase_order_items(id, stock_item_name, quantity, rate, amount, godown_name)",
            orgId: c.orgId, companyId: c.companyId, searchCols: ["voucher_number", "party_ledger"], defaultSort: "date",
          }, { ...p, dir: p.sort ? p.dir : "desc" })
        }
      />
    </div>
  );
}
