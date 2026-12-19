import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext } from "@/lib/v2/list-context";
import { loadLedger, loadList, orNotFound } from "@/lib/v2/lists";
import { formatAmount } from "@/lib/v2/overview";

type Entry = {
  id: string; company_id: string; amount: number; is_deemed_positive: boolean;
  vouchers: { id: string; voucher_number: string; voucher_type: string; date: string } | null;
};

export default async function LedgerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const c = await listContext(params, searchParams, [], "ledgers");
  const l = orNotFound(await loadLedger(c.db, c.orgId, c.companyId, id)) as Record<string, string | number | string[]>;
  const cur = c.currencyOf(String(l.company_id));
  const info: [string, string][] = [
    ["Group", String(l.parent || "-")],
    ["Company", c.nameOf(String(l.company_id))],
    ["Opening balance", formatAmount(Number(l.opening_balance), cur)],
    ["Closing balance", formatAmount(Number(l.closing_balance), cur)],
    ["GSTIN", String(l.gstin || "-")],
    ["PAN", String(l.pan || "-")],
    ["Mobile", String(l.mobile || "-")],
    ["Email", String(l.email || "-")],
    ["Address", [...((l.address as string[]) ?? []), l.state, l.pincode].filter(Boolean).join(", ") || "-"],
  ];
  const vbase = `/o/${c.orgId}/c/${c.companyId}/vouchers`;
  const columns: Column<Entry>[] = [
    { key: "date", header: "Date", cell: (r) => r.vouchers?.date ?? "-" },
    { key: "voucher", header: "Voucher", cell: (r) => r.vouchers ? <Link href={`${vbase}/${r.vouchers.id}`} className="hover:underline">{r.vouchers.voucher_number}</Link> : "-" },
    { key: "type", header: "Type", cell: (r) => r.vouchers?.voucher_type ?? "-" },
    { key: "side", header: "Dr/Cr", align: "right", cell: (r) => (r.is_deemed_positive ? "Dr" : "Cr") },
    { key: "amount", header: "Amount", align: "right", cell: (r) => formatAmount(Math.abs(Number(r.amount)), cur) },
  ];
  const base = `${c.base}/${id}`;
  return (
    <div className="p-6 space-y-4">
      <Link href={c.base} className="text-xs text-muted-foreground hover:underline">Back to ledgers</Link>
      <h1 className="text-lg font-semibold text-foreground">{String(l.name)}</h1>
      <dl className="grid max-w-3xl grid-cols-1 gap-x-8 sm:grid-cols-2">
        {info.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-border/50 py-2 text-sm">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      <h2 className="text-sm font-semibold text-foreground">Entries</h2>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={base}
        noun="entries"
        searchable={false}
        loadPage={(p) =>
          loadList<Entry>(c.db, {
            table: "voucher_ledger_entries",
            cols: "id, company_id, amount, is_deemed_positive, vouchers(id, voucher_number, voucher_type, date)",
            orgId: c.orgId, companyId: String(l.company_id), searchCols: [], defaultSort: "synced_at",
            eq: [["ledger_name", String(l.name)]],
          }, p)
        }
      />
    </div>
  );
}
