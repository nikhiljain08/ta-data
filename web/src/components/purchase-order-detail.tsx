import type { ReactNode } from "react";
import { PoStatusChip } from "@/components/po-status-chip";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { DateText } from "@/components/ui/date-text";
import { DetailPage, PanelRow } from "@/components/ui/detail-page";
import { FactList } from "@/components/ui/fact-list";
import { FigureTile } from "@/components/ui/figure-tile";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ShareBar } from "@/components/ui/share-bar";
import { StateBlock } from "@/components/ui/state-block";
import { formatQty } from "@/lib/format/quantity";
import type { PoDetail, PoItem } from "@/lib/local/po-adapt";

const MAX_BARS = 5;

const COLUMNS: TableColumn<PoItem>[] = [
  { key: "item", header: "Item", cell: (i) => <span className="font-bold">{i.item}</span> },
  { key: "godown", header: "Godown", tone: "quiet", cell: (i) => i.godown || "—" },
  { key: "ordered", header: "Ordered", align: "right", cell: (i) => <span className="num">{formatQty(i.quantity)}</span> },
  { key: "billed", header: "Billed", align: "right", cell: (i) => <span className="num">{formatQty(i.billed)}</span> },
  { key: "pending", header: "Pending", align: "right", cell: (i) => <span className="num">{formatQty(i.pending)}</span> },
  { key: "rate", header: "Rate", align: "right", cell: (i) => <Money value={i.rate} /> },
  { key: "amount", header: "Amount", align: "right", tone: "strong", cell: (i) => <Money value={i.amount} /> },
];

export function PurchaseOrderDetail({ po }: { po: PoDetail }) {
  const info: [string, ReactNode][] = [
    ["Party", po.party || "—"],
    ["Order date", <DateText key="d" value={po.date} />],
    ["Due date", <DateText key="due" value={po.dueDate} />],
    ["Company", po.company],
    ["Narration", po.narration || "—"],
  ];
  const bars = po.items.slice(0, MAX_BARS);
  return (
    <DetailPage kicker="Purchase order" title={po.number || "(no number)"} subtitle={`${po.party || "No party"}, ${po.company}`} back={{ href: "/purchase-orders", label: "Back to purchase orders" }}>
      <PanelRow>
        <FigureTile tone="iris" order={0} className="flex-[1_1_17rem]" label="Order total" pill={<PoStatusChip status={po.status} />} value={<Money value={po.amount} />} note={po.currency !== "INR" ? po.currency : undefined} />
        {bars.length > 0 && (
          <Panel order={1} className="flex-[2_1_26rem]">
            <PanelHeader title="Billed so far" note={po.items.length > bars.length ? `First ${bars.length} of ${po.items.length.toLocaleString("en-IN")} items, all in the table below` : "Quantity billed out of quantity ordered"} />
            <div className="mt-4 flex flex-col gap-4">
              {bars.map((i) => {
                const ordered = Number(i.quantity);
                return <ShareBar key={i.id} label={i.item} value={<span className="num">{formatQty(i.billed)} of {formatQty(i.quantity)}</span>} share={ordered > 0 ? Number(i.billed) / ordered : 0} />;
              })}
            </div>
          </Panel>
        )}
        <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-4">
          <FigureTile order={2} className="flex-1" label="Due date" value={<DateText value={po.dueDate} />} />
          <FigureTile order={3} className="flex-1" label="Items" value={<span className="num">{po.items.length.toLocaleString("en-IN")}</span>} />
        </div>
      </PanelRow>

      <PanelRow>
        <Panel order={4} className="flex-[3_1_40rem]">
          <PanelHeader title="Items" />
          {po.items.length === 0 ? (
            <StateBlock className="mt-4 bg-surface" kind="empty" title="No items" hint="This order has no item lines in the synced books." />
          ) : (
            <DataTable label="Items" className="[&>table]:min-w-[720px]" columns={COLUMNS} rows={po.items} rowKey={(i) => i.id} />
          )}
        </Panel>
        <Panel order={5} className="flex-[1_1_20rem]">
          <PanelHeader title="Order details" />
          <FactList facts={info} />
        </Panel>
      </PanelRow>
    </DetailPage>
  );
}
