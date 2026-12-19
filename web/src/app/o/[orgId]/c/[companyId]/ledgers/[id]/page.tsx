import Link from "next/link";
import { InfoList, RecentVouchers } from "@/components/detail-parts";
import { listContext, loadDetail } from "@/lib/local/data";
import { orNotFound } from "@/lib/local/lists";

export default async function LedgerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const c = await listContext(params, searchParams, [], "ledgers");
  const d = orNotFound(await loadDetail("ledger", c.scope, id));
  const l = d.row;
  const cid = String(l.company_id);
  const info: [string, string][] = [
    ["Group", String(l.parent || "-")],
    ["Company", c.nameOf(cid)],
    ["Opening balance", c.money(cid, String(l.opening_balance))],
    ["Closing balance", c.money(cid, String(l.balance))],
    ["GSTIN", String(l.gstin || "-")],
    ["PAN", String(l.pan || "-")],
    ["Mobile", String(l.mobile || "-")],
    ["Email", String(l.email || "-")],
    ["Address", [...((l.address as string[]) ?? []), l.state, l.pincode].filter(Boolean).join(", ") || "-"],
  ];
  return (
    <div className="p-6 space-y-4">
      <Link href={c.base} className="text-xs text-muted-foreground hover:underline">Back to ledgers</Link>
      <h1 className="text-lg font-semibold text-foreground">{String(l.name)}</h1>
      <InfoList info={info} />
      <RecentVouchers
        rows={d.lists.recentVouchers ?? []}
        base={`/o/${c.orgId}/c/${c.companyId}/vouchers`}
        count={d.voucherCount ?? 0}
        extra={[
          { header: "Dr/Cr", cell: (r) => (r.is_deemed_positive ? "Dr" : "Cr") },
          { header: "Amount", cell: (r) => c.money(cid, Math.abs(Number(r.amount))) },
        ]}
      />
    </div>
  );
}
