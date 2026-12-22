import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DateText } from "@/components/ui/date-text";
import { KpiCard } from "@/components/ui/kpi-card";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { PoStatusChip } from "@/components/po-status-chip";
import { formatQty } from "@/lib/format/quantity";
import type { PoDetail } from "@/lib/local/po-adapt";

const th = "px-4 py-2 text-[10px] font-medium uppercase text-muted-foreground";

export function PurchaseOrderDetail({ po }: { po: PoDetail }) {
  const info: [string, React.ReactNode][] = [
    ["Party", po.party || "—"],
    ["Order date", <DateText key="d" value={po.date} />],
    ["Due date", <DateText key="due" value={po.dueDate} />],
    ["Company", po.company],
    ["Narration", po.narration || "—"],
  ];
  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <Link href="/purchase-orders" className="mb-4 flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to purchase orders
      </Link>
      <PageHeader title={`Purchase order ${po.number}`} subtitle={`${po.party || "No party"} · ${po.company}`} actions={<PoStatusChip status={po.status} />} />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard label="Order total" value={<Money value={po.amount} />} hint={po.currency !== "INR" ? po.currency : undefined} />
        <KpiCard label="Due date" value={<DateText value={po.dueDate} />} />
        <KpiCard label="Items" value={<span className="num">{po.items.length.toLocaleString("en-IN")}</span>} />
      </div>

      <section className="mb-5 overflow-hidden rounded-xl border border-border bg-card">
        <p className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Items</p>
        {po.items.length === 0 ? (
          <div className="p-4"><StateBlock kind="empty" title="No items" hint="This order has no item lines in the synced books." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th scope="col" className={`${th} text-left`}>Item</th>
                  <th scope="col" className={`${th} text-left`}>Godown</th>
                  <th scope="col" className={`${th} text-right`}>Ordered</th>
                  <th scope="col" className={`${th} text-right`}>Billed</th>
                  <th scope="col" className={`${th} text-right`}>Pending</th>
                  <th scope="col" className={`${th} text-right`}>Rate</th>
                  <th scope="col" className={`${th} text-right`}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {po.items.map((i) => (
                  <tr key={i.id} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-2">{i.item}</td>
                    <td className="px-4 py-2 text-muted-foreground">{i.godown || "—"}</td>
                    <td className="num px-4 py-2 text-right">{formatQty(i.quantity)}</td>
                    <td className="num px-4 py-2 text-right">{formatQty(i.billed)}</td>
                    <td className="num px-4 py-2 text-right">{formatQty(i.pending)}</td>
                    <td className="px-4 py-2 text-right"><Money value={i.rate} /></td>
                    <td className="px-4 py-2 text-right"><Money value={i.amount} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Order details</p>
        {info.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b border-border/50 py-2 text-xs last:border-0">
            <span className="text-muted-foreground">{label}</span>
            <span className="text-right text-foreground">{value}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
