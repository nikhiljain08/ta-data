import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext } from "@/lib/v2/list-context";
import { loadList } from "@/lib/v2/lists";
import { formatAmount } from "@/lib/v2/overview";

type Row = { id: string; company_id: string; name: string; parent: string; opening_balance: number; closing_balance: number };

export default async function LedgersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["name", "parent", "closing_balance"], "ledgers");
  const columns: Column<Row>[] = [
    { key: "name", header: "Name", sortable: true, cell: (r) => <Link href={`${c.base}/${r.id}`} className="font-medium text-foreground hover:underline">{r.name}</Link> },
    { key: "parent", header: "Group", sortable: true, cell: (r) => r.parent || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "opening_balance", header: "Opening", align: "right", cell: (r) => formatAmount(Number(r.opening_balance), c.currencyOf(r.company_id)) },
    { key: "closing_balance", header: "Closing", sortable: true, align: "right", cell: (r) => formatAmount(Number(r.closing_balance), c.currencyOf(r.company_id)) },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Ledgers</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="ledgers"
        searchPlaceholder="Search ledger name"
        loadPage={(p) =>
          loadList<Row>(c.db, { table: "ledgers", cols: "id, company_id, name, parent, opening_balance, closing_balance", orgId: c.orgId, companyId: c.companyId, searchCols: ["name"], defaultSort: "name" }, p)
        }
      />
    </div>
  );
}
