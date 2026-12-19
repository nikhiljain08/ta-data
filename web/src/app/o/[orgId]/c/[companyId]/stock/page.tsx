import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext, loadList } from "@/lib/local/data";
import { totalsNote } from "@/lib/local/lists";

type Row = { id: string; company_id: string; name: string; parent: string; base_units: string; closing_balance: string; closing_value: string };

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
    { key: "closing_value", header: "Closing value", sortable: true, align: "right", cell: (r) => c.money(r.company_id, r.closing_value) },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Stock</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="stock items"
        searchPlaceholder="Search item, group or HSN"
        footer={(rows) => totalsNote("Closing value", rows.map((r) => ({ currency: c.currencyOf(r.company_id), amount: Number(r.closing_value) })))}
        loadPage={(p) => loadList<Row>("stock-items", c.scope, p)}
      />
    </div>
  );
}
