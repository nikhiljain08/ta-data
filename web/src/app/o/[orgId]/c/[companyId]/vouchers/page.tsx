import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext, loadList } from "@/lib/local/data";
import { totalsNote } from "@/lib/local/lists";
import { formatTallyDate } from "@/lib/local/time";

type Row = {
  id: string; company_id: string; voucher_number: string; voucher_type: string; date: string;
  party_ledger: string; amount: string; is_cancelled: boolean; is_optional: boolean;
};

export default async function VouchersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["date", "voucher_number", "voucher_type", "party_ledger", "amount"], "vouchers");
  const columns: Column<Row>[] = [
    { key: "voucher_number", header: "Number", sortable: true, cell: (r) => <Link href={`${c.base}/${r.id}`} className="font-medium text-foreground hover:underline">{r.voucher_number}</Link> },
    { key: "date", header: "Date", sortable: true, cell: (r) => formatTallyDate(r.date) },
    { key: "voucher_type", header: "Type", sortable: true, cell: (r) => r.voucher_type },
    { key: "party_ledger", header: "Party", sortable: true, cell: (r) => r.party_ledger || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "amount", header: "Amount", sortable: true, align: "right", cell: (r) => c.money(r.company_id, r.amount) },
    { key: "status", header: "Status", cell: (r) => (r.is_cancelled ? "Cancelled" : r.is_optional ? "Optional" : "Active") },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Vouchers</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="vouchers"
        searchPlaceholder="Search number, type, party or narration"
        footer={(rows) => totalsNote("Total", rows.filter((r) => !r.is_cancelled && !r.is_optional).map((r) => ({ currency: c.currencyOf(r.company_id), amount: Number(r.amount) })))}
        loadPage={(p) => loadList<Row>("vouchers", c.scope, p)}
      />
    </div>
  );
}
