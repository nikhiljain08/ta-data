import Link from "next/link";
import { InfoList, RecentVouchers } from "@/components/detail-parts";
import { listContext, loadDetail } from "@/lib/local/data";
import { orNotFound } from "@/lib/local/lists";

export default async function StockDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const c = await listContext(params, searchParams, [], "stock");
  const d = orNotFound(await loadDetail("stock-item", c.scope, id));
  const s = d.row;
  const cid = String(s.company_id);
  const m = (n: unknown) => c.money(cid, String(n));
  const info: [string, string][] = [
    ["Group", String(s.parent || "-")],
    ["Company", c.nameOf(cid)],
    ["Unit", String(s.base_units || "-")],
    ["HSN", String(s.hsn_code || "-")],
    ["Opening", `${Number(s.opening_balance)} at ${m(s.opening_rate)} = ${m(s.opening_value)}`],
    ["Closing", `${Number(s.closing_balance)} at ${m(s.closing_rate)} = ${m(s.closing_value)}`],
  ];
  return (
    <div className="p-6 space-y-4">
      <Link href={c.base} className="text-xs text-muted-foreground hover:underline">Back to stock</Link>
      <h1 className="text-lg font-semibold text-foreground">{String(s.name)}</h1>
      <InfoList info={info} />
      <RecentVouchers
        rows={d.lists.recentVouchers ?? []}
        base={`/o/${c.orgId}/c/${c.companyId}/vouchers`}
        count={d.voucherCount ?? 0}
        extra={[
          { header: "Godown", cell: (r) => String(r.godown_name || "-") },
          { header: "Qty", cell: (r) => Number(r.quantity).toLocaleString("en-IN") },
          { header: "Rate", cell: (r) => m(r.rate) },
          { header: "Amount", cell: (r) => m(Math.abs(Number(r.amount))) },
        ]}
      />
    </div>
  );
}
