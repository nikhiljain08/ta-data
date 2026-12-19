import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { listContext } from "@/lib/v2/list-context";
import { loadList, loadStockItem, orNotFound } from "@/lib/v2/lists";
import { formatAmount } from "@/lib/v2/overview";

type Entry = {
  id: string; quantity: number; rate: number; amount: number; godown_name: string;
  vouchers: { id: string; voucher_number: string; voucher_type: string; date: string } | null;
};

export default async function StockDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const c = await listContext(params, searchParams, [], "stock");
  const s = orNotFound(await loadStockItem(c.db, c.orgId, c.companyId, id)) as Record<string, string | number>;
  const cur = c.currencyOf(String(s.company_id));
  const info: [string, string][] = [
    ["Group", String(s.parent || "-")],
    ["Company", c.nameOf(String(s.company_id))],
    ["Unit", String(s.base_units || "-")],
    ["HSN", String(s.hsn_code || "-")],
    ["Opening", `${Number(s.opening_balance)} at ${formatAmount(Number(s.opening_rate), cur)} = ${formatAmount(Number(s.opening_value), cur)}`],
    ["Closing", `${Number(s.closing_balance)} at ${formatAmount(Number(s.closing_rate), cur)} = ${formatAmount(Number(s.closing_value), cur)}`],
  ];
  const vbase = `/o/${c.orgId}/c/${c.companyId}/vouchers`;
  const columns: Column<Entry>[] = [
    { key: "date", header: "Date", cell: (r) => r.vouchers?.date ?? "-" },
    { key: "voucher", header: "Voucher", cell: (r) => r.vouchers ? <Link href={`${vbase}/${r.vouchers.id}`} className="hover:underline">{r.vouchers.voucher_number}</Link> : "-" },
    { key: "godown", header: "Godown", cell: (r) => r.godown_name || "-" },
    { key: "quantity", header: "Qty", align: "right", cell: (r) => Number(r.quantity).toLocaleString("en-IN") },
    { key: "rate", header: "Rate", align: "right", cell: (r) => formatAmount(Number(r.rate), cur) },
    { key: "amount", header: "Amount", align: "right", cell: (r) => formatAmount(Math.abs(Number(r.amount)), cur) },
  ];
  return (
    <div className="p-6 space-y-4">
      <Link href={c.base} className="text-xs text-muted-foreground hover:underline">Back to stock</Link>
      <h1 className="text-lg font-semibold text-foreground">{String(s.name)}</h1>
      <dl className="grid max-w-3xl grid-cols-1 gap-x-8 sm:grid-cols-2">
        {info.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-border/50 py-2 text-sm">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      <h2 className="text-sm font-semibold text-foreground">Movements</h2>
      <DataTable
        columns={columns}
        params={c.p}
        basePath={`${c.base}/${id}`}
        noun="movements"
        searchable={false}
        loadPage={(p) =>
          loadList<Entry>(c.db, {
            table: "voucher_inventory_entries",
            cols: "id, quantity, rate, amount, godown_name, vouchers(id, voucher_number, voucher_type, date)",
            orgId: c.orgId, companyId: String(s.company_id), searchCols: [], defaultSort: "synced_at",
            eq: [["stock_item_name", String(s.name)]],
          }, p)
        }
      />
    </div>
  );
}
