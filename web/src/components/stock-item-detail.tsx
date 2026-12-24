import type { ReactNode } from "react";
import { RecentChart } from "@/components/recent-chart";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { DateText } from "@/components/ui/date-text";
import { DetailPage, PanelRow } from "@/components/ui/detail-page";
import { FactList } from "@/components/ui/fact-list";
import { FigureTile } from "@/components/ui/figure-tile";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { StateBlock } from "@/components/ui/state-block";
import { VoucherLink } from "@/components/ui/voucher-link";
import { VoucherTypePill } from "@/components/ui/voucher-type-pill";
import { formatQty } from "@/lib/format/quantity";
import { stockHasData, type StockDetail, type StockMovement } from "@/lib/local/stock-adapt";

const NA = <span className="text-muted-foreground">Not available yet</span>;
const NOT_READ = <span className="text-muted-foreground">Not read from Tally</span>;

export function StockItemDetail({ item: s }: { item: StockDetail }) {
  const withUnit = (v: string) => `${formatQty(v)}${s.unit ? ` ${s.unit}` : ""}`;
  const qty = (v: string) => (s.hasData ? <span className="num">{withUnit(v)}</span> : NA);
  const money = (v: string) => <Money value={v} hasData={s.hasData} />;
  // The Stock Summary gives closing figures only, so an all-zero opening is unknown, not zero.
  const hasOpening = stockHasData({ balance: s.openingBalance, rate: s.openingRate, value: s.openingValue });
  const levels: [string, ReactNode][] = [
    ["Opening quantity", hasOpening ? qty(s.openingBalance) : NOT_READ],
    ["Opening rate", hasOpening ? money(s.openingRate) : NOT_READ],
    ["Opening value", hasOpening ? money(s.openingValue) : NOT_READ],
    ["Closing quantity", qty(s.closingBalance)],
    ["Closing rate", money(s.closingRate)],
    ["Closing value", money(s.closingValue)],
  ];
  const info: [string, ReactNode][] = [
    ["Group", s.group || "—"],
    ["Category", s.category || "—"],
    ["Unit", s.unit || "—"],
    ["HSN code", s.hsn || "—"],
    ["GST applicable", s.gstApplicable || "—"],
    ["Type of supply", s.gstSupply || "—"],
  ];
  const columns: TableColumn<StockMovement>[] = [
    { key: "date", header: "Date", tone: "quiet", cell: (m) => <DateText value={m.date} className="whitespace-nowrap" /> },
    { key: "voucher", header: "Voucher", cell: (m) => <VoucherLink id={m.id} number={m.number} type={m.type} cancelled={m.cancelled} optional={m.optional} under={m.party} /> },
    { key: "godown", header: "Godown", tone: "quiet", cell: (m) => m.godown || "—" },
    { key: "direction", header: "Direction", cell: (m) => <Pill tone={m.direction === "in" ? "success" : "quiet"}>{m.direction === "in" ? "In" : "Out"}</Pill> },
    { key: "quantity", header: "Quantity", align: "right", cell: (m) => <span className="num whitespace-nowrap">{withUnit(m.quantity)}</span> },
    { key: "rate", header: "Rate", align: "right", cell: (m) => <Money value={m.rate} /> },
    { key: "amount", header: "Amount", align: "right", tone: "strong", cell: (m) => <Money value={m.amount} /> },
  ];
  return (
    <DetailPage kicker="Stock item" title={s.name} subtitle={`${s.group || "No group"}, ${s.company}`} back={{ href: "/stock", label: "Back to stock items" }}>
      <PanelRow>
        <div className="flex min-w-0 flex-[1_1_17rem] flex-col gap-4">
          <FigureTile
            tone="iris"
            order={0}
            className="flex-[1.4]"
            label="Closing value"
            pill={s.group && <Pill tone="white">{s.group}</Pill>}
            value={s.hasData ? <Money value={s.closingValue} /> : "Not available yet"}
            note={s.currency !== "INR" ? s.currency : undefined}
          />
          <FigureTile order={1} className="flex-1" label="Closing quantity" value={qty(s.closingBalance)} />
        </div>
        <RecentChart
          order={2}
          className="flex-[2.6_1_30rem]"
          title="Quantity moved"
          unit={s.unit ? `Quantity in ${s.unit}` : "Quantity"}
          points={s.recent.map((m, i) => ({
            key: `${m.id}-${i}`,
            date: m.date,
            value: Number(m.quantity),
            figure: withUnit(m.quantity),
            tip: formatQty(m.quantity),
            name: m.number || `#${m.id}`,
            pill: <><VoucherTypePill type={m.type} /><Pill tone={m.direction === "in" ? "success" : "quiet"}>{m.direction === "in" ? "In" : "Out"}</Pill></>,
            href: `/voucher/${m.id}`,
          }))}
        />
      </PanelRow>

      <PanelRow>
        <Panel order={3} className="flex-[1_1_22rem]">
          <PanelHeader title="Stock levels" />
          <FactList facts={levels} />
          {!s.hasData && <p className="mt-3 text-sm text-muted-foreground">Shown after the first full sync, from Tally&apos;s Stock Summary report.</p>}
        </Panel>
        <Panel order={4} className="flex-[1_1_22rem]">
          <PanelHeader title="About this item" />
          <FactList facts={info} />
          {s.description && <p className="mt-3 text-sm text-muted-foreground">{s.description}</p>}
        </Panel>
      </PanelRow>

      <Panel order={5}>
        <PanelHeader
          title="Recent movements"
          note={s.voucherCount > s.recent.length && s.recent.length > 0 ? `Showing the latest ${s.recent.length} of ${s.voucherCount.toLocaleString("en-IN")} vouchers.` : undefined}
          action={<Pill>{s.voucherCount.toLocaleString("en-IN")} {s.voucherCount === 1 ? "voucher" : "vouchers"}</Pill>}
        />
        {s.recent.length === 0 ? (
          <StateBlock className="mt-4 bg-surface" kind="empty" title="No vouchers yet" hint="No voucher moves this item in the synced books." />
        ) : (
          <DataTable label="Recent movements" className="[&>table]:min-w-[820px]" columns={columns} rows={s.recent} rowKey={(m, i) => `${m.id}-${i}`} />
        )}
      </Panel>
    </DetailPage>
  );
}
