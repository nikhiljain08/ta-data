import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext, loadList } from "@/lib/local/data";

type Row = { id: string; company_id: string; name: string; parent: string; opening_balance: string; balance: string };

export default async function LedgersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["name", "parent", "balance"], "ledgers");
  const columns: Column<Row>[] = [
    { key: "name", header: "Name", sortable: true, cell: (r) => <Link href={`${c.base}/${r.id}`} className="font-medium text-foreground hover:underline">{r.name}</Link> },
    { key: "parent", header: "Group", sortable: true, cell: (r) => r.parent || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "opening_balance", header: "Opening", align: "right", cell: (r) => c.money(r.company_id, r.opening_balance) },
    { key: "balance", header: "Closing", sortable: true, align: "right", cell: (r) => c.money(r.company_id, r.balance) },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Ledgers</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="ledgers"
        searchPlaceholder="Search name, group, GSTIN or PAN"
        loadPage={(p) => loadList<Row>("ledgers", c.scope, p)}
      />
    </div>
  );
}
