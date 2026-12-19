import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext } from "@/lib/v2/list-context";
import { loadList, totalsNote, voucherTotals } from "@/lib/v2/lists";
import { formatAmount } from "@/lib/v2/overview";

type Row = {
  id: string; company_id: string; voucher_number: string; voucher_type: string; date: string;
  party_ledger: string; is_cancelled: boolean;
  voucher_ledger_entries: { amount: number; is_deemed_positive: boolean }[];
};

export default async function VouchersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await listContext(params, searchParams, ["date", "voucher_number", "voucher_type", "party_ledger"], "vouchers");
  const amount = (r: Row) => voucherTotals(r.voucher_ledger_entries ?? []).debit;
  const columns: Column<Row>[] = [
    { key: "voucher_number", header: "Number", sortable: true, cell: (r) => <Link href={`${c.base}/${r.id}`} className="font-medium text-foreground hover:underline">{r.voucher_number}</Link> },
    { key: "date", header: "Date", sortable: true, cell: (r) => r.date },
    { key: "voucher_type", header: "Type", sortable: true, cell: (r) => r.voucher_type },
    { key: "party_ledger", header: "Party", sortable: true, cell: (r) => r.party_ledger || "-" },
    ...(c.showCompany ? [{ key: "company", header: "Company", cell: (r: Row) => c.nameOf(r.company_id) }] : []),
    { key: "amount", header: "Amount", align: "right", cell: (r) => formatAmount(amount(r), c.currencyOf(r.company_id)) },
    { key: "status", header: "Status", cell: (r) => (r.is_cancelled ? "Cancelled" : "Active") },
  ];
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Vouchers</h1>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={c.base}
        noun="vouchers"
        searchPlaceholder="Search number or party"
        footer={(rows) => totalsNote("Total", rows.filter((r) => !r.is_cancelled).map((r) => ({ currency: c.currencyOf(r.company_id), amount: amount(r) })))}
        loadPage={(p) =>
          loadList<Row>(c.db, {
            table: "vouchers",
            cols: "id, company_id, voucher_number, voucher_type, date, party_ledger, is_cancelled, voucher_ledger_entries(amount, is_deemed_positive)",
            orgId: c.orgId, companyId: c.companyId, searchCols: ["voucher_number", "party_ledger"], defaultSort: "date",
          }, { ...p, dir: p.sort ? p.dir : "desc" })
        }
      />
    </div>
  );
}
