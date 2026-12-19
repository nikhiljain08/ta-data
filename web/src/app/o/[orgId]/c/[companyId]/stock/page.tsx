import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext } from "@/lib/v2/list-context";
import { loadList, totalsNote } from "@/lib/v2/lists";
import { formatAmount } from "@/lib/v2/overview";

type Row = { id: string; company_id: string; name: string; parent: string; base_units: string; closing_balance: number; closing_value: number };

export default async function StockPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["name", "parent", "closing_balance", "closing_value"], "stock");
  const columns: Column<Row>[] = [
    { key: "name", header: "Item", sortable: true, cell: (r) => <Link href={`${c.base}/${r.id}`} className="font-medium text-foreground hover:underline">{r.name}</Link> },
    { key: "parent", header: "Group", sortable: true, cell: (r) => r.parent || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "closing_balance", header: "Closing qty", sortable: true, align: "right", cell: (r) => `${Number(r.closing_balance).toLocaleString("en-IN")} ${r.base_units}`.trim() },
    { key: "closing_value", header: "Closing value", sortable: true, align: "right", cell: (r) => formatAmount(Number(r.closing_value), c.currencyOf(r.company_id)) },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Stock</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="stock items"
        searchPlaceholder="Search item name"
        footer={(rows) => totalsNote("Closing value", rows.map((r) => ({ currency: c.currencyOf(r.company_id), amount: Number(r.closing_value) })))}
        loadPage={(p) =>
          loadList<Row>(c.db, { table: "stock_items", cols: "id, company_id, name, parent, base_units, closing_balance, closing_value", orgId: c.orgId, companyId: c.companyId, searchCols: ["name"], defaultSort: "name" }, p)
        }
      />
    </div>
  );
}
