import Link from "next/link";
import { InfoList } from "@/components/detail-parts";
import { listContext, loadDetail } from "@/lib/local/data";
import { orNotFound } from "@/lib/local/lists";
import { formatTallyDate } from "@/lib/local/time";

export default async function PurchaseOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const c = await listContext(params, searchParams, [], "purchase-orders");
  const d = orNotFound(await loadDetail("purchase-order", c.scope, id));
  const p = d.row;
  const cid = String(p.company_id);
  const m = (n: unknown) => c.money(cid, String(n));
  const th = "px-3 py-2 font-medium";
  const items = d.lists.items ?? [];
  return (
    <div className="p-6 space-y-4">
      <Link href={c.base} className="text-xs text-muted-foreground hover:underline">Back to purchase orders</Link>
      <h1 className="text-lg font-semibold text-foreground">{String(p.voucher_number)} {p.is_cancelled && <span className="text-sm text-danger">Cancelled</span>}</h1>
      <InfoList info={[
        ["Party", String(p.party_ledger || "-")],
        ["Company", c.nameOf(cid)],
        ["Date", formatTallyDate(String(p.date))],
        ["Due date", formatTallyDate(String(p.order_due_date))],
        ["Total", m(p.amount)],
      ]} />
      {p.narration ? <p className="text-xs italic text-muted-foreground">{String(p.narration)}</p> : null}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className={th}>Item</th><th className={`${th} text-right`}>Ordered</th><th className={`${th} text-right`}>Billed</th><th className={`${th} text-right`}>Pending</th><th className={`${th} text-right`}>Rate</th><th className={`${th} text-right`}>Amount</th><th className={th}>Godown</th></tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={String(i.id)} className="border-t border-border">
                <td className="px-3 py-2">{String(i.stock_item_name)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{Number(i.quantity)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{Number(i.billed_qty)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{Number(i.pending_qty)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{m(i.rate)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{m(Math.abs(Number(i.amount)))}</td>
                <td className="px-3 py-2">{String(i.godown_name || "-")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
