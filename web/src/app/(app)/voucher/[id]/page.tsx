"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { adaptVoucher } from "@/lib/local/detail-adapt";
import { BalanceCheck } from "@/components/balance-check";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { DateText } from "@/components/ui/date-text";
import { BackButton, DetailMessage, DetailPage, PanelRow } from "@/components/ui/detail-page";
import { FactList } from "@/components/ui/fact-list";
import { FigureTile } from "@/components/ui/figure-tile";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { PrintButton } from "@/components/ui/print-button";
import { ShareBar } from "@/components/ui/share-bar";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { Button } from "@/components/ui/button";
import { VoucherFlags } from "@/components/ui/voucher-flags";
import { VoucherTypePill } from "@/components/ui/voucher-type-pill";
import { cn } from "@/lib/utils";

type VoucherView = ReturnType<typeof adaptVoucher>;

async function fetchVoucher(id: string): Promise<VoucherView | null> {
  const res = await fetch(`/w/api/data/voucher/${id}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error("read failed");
  return res.json();
}

type Entry = VoucherView["ledger_entries"][number];
type Inventory = VoucherView["inventory_entries"][number];
type Gst = VoucherView["gst_details"][number];

const plain = (amount: string) => amount.replace(/^-/, "");

const ENTRY_COLUMNS: TableColumn<Entry>[] = [
  { key: "ledger", header: "Ledger", cell: (e) => <span className="font-bold">{e.ledger_name}</span> },
  { key: "debit", header: "Debit", align: "right", cell: (e) => (e.is_deemed_positive ? <Money value={plain(e.amount_text)} /> : "") },
  { key: "credit", header: "Credit", align: "right", cell: (e) => (e.is_deemed_positive ? "" : <Money value={plain(e.amount_text)} />) },
];

const INVENTORY_COLUMNS: TableColumn<Inventory>[] = [
  { key: "item", header: "Item", cell: (e) => <span className="font-bold">{e.stock_item_name}</span> },
  { key: "godown", header: "Godown", tone: "quiet", cell: (e) => e.godown_name || "—" },
  { key: "qty", header: "Qty", align: "right", cell: (e) => <span className="num">{e.quantity_text}</span> },
  { key: "rate", header: "Rate", align: "right", cell: (e) => <Money value={e.rate_text} /> },
  { key: "amount", header: "Amount", align: "right", tone: "strong", cell: (e) => <Money value={plain(e.amount_text)} /> },
];

const GST_COLUMNS: TableColumn<Gst>[] = [
  { key: "hsn", header: "HSN", cell: (g) => <><span className="font-bold">{g.hsn_code || "—"}</span> <span className="text-muted-foreground">{g.gst_type}</span></> },
  { key: "taxable", header: "Taxable", align: "right", cell: (g) => <Money value={g.taxable_text} /> },
  { key: "igst", header: "IGST", align: "right", cell: (g) => <Money value={g.igst_text} /> },
  { key: "cgst", header: "CGST", align: "right", cell: (g) => <Money value={g.cgst_text} /> },
  { key: "sgst", header: "SGST", align: "right", cell: (g) => <Money value={g.sgst_text} /> },
];

export default function VoucherDetailPage() {
  const params = useParams<{ id: string }>();
  const { data: v, isLoading, isError, refetch } = useQuery({ queryKey: ["voucher-detail", params.id], queryFn: () => fetchVoucher(params.id) });

  if (isLoading) return <DetailSkeleton />;
  if (isError && !v) return <DetailMessage kind="error" title="This voucher could not be read" action={<Button onClick={() => void refetch()}>Try again</Button>} />;
  if (!v) return <DetailMessage kind="empty" title="Voucher not found" hint="It may belong to a company that is not synced." action={<BackButton href="/vouchers" label="Back to vouchers" />} />;

  const entries = [...v.ledger_entries.filter((e) => e.is_deemed_positive), ...v.ledger_entries.filter((e) => !e.is_deemed_positive)];
  const debit = Number(v.balance.debit);
  const credit = Number(v.balance.credit);
  const larger = Math.max(debit, credit) || 1;
  const hasTables = v.inventory_entries.length > 0 || v.gst_details.length > 0;
  const facts: [string, ReactNode][] = [
    ["Date", <DateText key="date" value={v.date_raw} />],
    ["Type", <VoucherTypePill key="type" type={v.voucher_type} />],
    ["Party", v.party_ledger || "—"],
    ["Company", v.company_name],
  ];

  return (
    <DetailPage
      kicker={v.voucher_type}
      title={v.voucher_number || `#${v.id}`}
      subtitle={v.party_ledger ? `${v.party_ledger}, ${v.company_name}` : v.company_name}
      back={{ href: "/vouchers", label: "Back to vouchers" }}
      actions={<PrintButton />}
    >
      <PanelRow>
        <FigureTile
          tone="iris"
          order={0}
          className="flex-[1_1_18rem]"
          label="Total debit"
          pill={<span className="flex flex-wrap gap-2"><Pill tone="white">{v.voucher_type}</Pill><VoucherFlags cancelled={v.is_cancelled} optional={v.is_optional} /></span>}
          value={<Money value={v.balance.debit} className={cn(v.is_cancelled && "line-through")} />}
          note={<DateText value={v.date_raw} />}
        />
        <Panel order={1} className="flex-[1.4_1_24rem]">
          <PanelHeader title="Debit and credit" />
          <div className="mt-4 flex flex-col gap-4">
            <ShareBar label="Debit" value={<Money value={v.balance.debit} />} share={debit / larger} />
            <ShareBar label="Credit" tone="amber" value={<Money value={v.balance.credit} />} share={credit / larger} />
          </div>
          <BalanceCheck balance={v.balance} className="mt-5" />
        </Panel>
        <Panel order={2} className="flex-[1.2_1_20rem]">
          <PanelHeader title="About this voucher" />
          <FactList facts={facts} />
        </Panel>
      </PanelRow>

      <PanelRow className="items-start">
        <Panel order={3} className="flex-[1_1_28rem]">
          <PanelHeader title="Ledger entries" />
          <DataTable
            label="Ledger entries"
            className="[&>table]:min-w-[440px]"
            columns={ENTRY_COLUMNS}
            rows={entries}
            rowKey={(e) => e.id}
            footer={["Total", <Money key="d" value={v.balance.debit} />, <Money key="c" value={v.balance.credit} />]}
          />
        </Panel>
        {(hasTables || v.narration) && (
          <div className={cn("flex min-w-0 flex-col gap-4", hasTables ? "flex-[1.2_1_30rem]" : "flex-[0.5_1_18rem]")}>
            {v.inventory_entries.length > 0 && (
              <Panel order={4}>
                <PanelHeader title="Inventory" />
                <DataTable label="Inventory" className="[&>table]:min-w-[560px]" columns={INVENTORY_COLUMNS} rows={v.inventory_entries} rowKey={(e) => e.id} />
              </Panel>
            )}
            {v.gst_details.length > 0 && (
              <Panel order={5}>
                <PanelHeader title="GST" />
                <DataTable label="GST" className="[&>table]:min-w-[520px]" columns={GST_COLUMNS} rows={v.gst_details} rowKey={(g) => g.id} />
              </Panel>
            )}
            {v.narration && (
              <Panel order={6}>
                <PanelHeader title="Narration" />
                <p className="mt-3 text-sm">{v.narration}</p>
              </Panel>
            )}
          </div>
        )}
      </PanelRow>
    </DetailPage>
  );
}
