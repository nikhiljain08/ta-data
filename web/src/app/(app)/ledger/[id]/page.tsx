"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { adaptLedger } from "@/lib/local/detail-adapt";
import { RecentChart } from "@/components/recent-chart";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { DateText } from "@/components/ui/date-text";
import { BackButton, DetailMessage, DetailPage, PanelRow } from "@/components/ui/detail-page";
import { FactList } from "@/components/ui/fact-list";
import { FigureTile } from "@/components/ui/figure-tile";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { PrintButton } from "@/components/ui/print-button";
import { StateBlock } from "@/components/ui/state-block";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { Button } from "@/components/ui/button";
import { VoucherFlags } from "@/components/ui/voucher-flags";
import { VoucherLink } from "@/components/ui/voucher-link";
import { VoucherTypePill } from "@/components/ui/voucher-type-pill";
import { formatCompact, formatMoney } from "@/lib/format/money";

type LedgerView = ReturnType<typeof adaptLedger> & { name?: string; parent?: string; gst_registration_type?: string; gstin?: string; pan?: string; mobile?: string; email?: string; state?: string; pincode?: string; synced_at?: string };

async function fetchLedger(id: string): Promise<LedgerView | null> {
  const res = await fetch(`/w/api/data/ledger/${id}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error("read failed");
  return res.json();
}

type RecentVoucher = LedgerView["recent_vouchers"][number];

const unsignedAmount = (v: RecentVoucher) => v.amount_text.replace(/^-/, "");

const COLUMNS: TableColumn<RecentVoucher>[] = [
  { key: "date", header: "Date", tone: "quiet", cell: (v) => <DateText value={v.date_raw} className="whitespace-nowrap" /> },
  { key: "voucher", header: "Voucher", cell: (v) => <VoucherLink id={v.id} number={v.number} type={v.type} cancelled={v.is_cancelled} /> },
  { key: "party", header: "Party", tone: "quiet", cell: (v) => v.party || "—" },
  { key: "amount", header: "Amount", align: "right", tone: "strong", cell: (v) => <span className="num whitespace-nowrap">{formatMoney(unsignedAmount(v))} {v.side}</span> },
];

export default function LedgerDetailPage() {
  const params = useParams<{ id: string }>();
  const { data: l, isLoading, isError, refetch } = useQuery({ queryKey: ["ledger-detail", params.id], queryFn: () => fetchLedger(params.id) });

  if (isLoading) return <DetailSkeleton />;
  if (isError && !l) return <DetailMessage kind="error" title="This ledger could not be read" action={<Button onClick={() => void refetch()}>Try again</Button>} />;
  if (!l) return <DetailMessage kind="empty" title="Ledger not found" hint="It may belong to a company that is not synced." action={<BackButton href="/ledgers" label="Back to ledgers" />} />;

  const info: [string, string][] = [
    ["GSTIN", l.gstin || "—"],
    ["GST type", l.gst_registration_type || "—"],
    ["PAN", l.pan || "—"],
    ["Mobile", l.mobile || "—"],
    ["Email", l.email || "—"],
    ["State", l.state || "—"],
    ["Pincode", l.pincode || "—"],
  ];
  const recent = l.recent_vouchers;

  return (
    <DetailPage kicker="Ledger" title={l.name ?? ""} subtitle={[l.parent, l.company_name].filter(Boolean).join(", ")} back={{ href: "/ledgers", label: "Back to ledgers" }} actions={<PrintButton />}>
      <PanelRow>
        <div className="flex min-w-0 flex-[1_1_17rem] flex-col gap-4">
          <FigureTile tone="iris" order={0} className="flex-[1.4]" label="Closing balance" pill={l.parent && <Pill tone="white">{l.parent}</Pill>} value={<Money value={l.closing_balance_text} mode="drcr" />} />
          <FigureTile order={1} className="flex-1" label="Opening balance" value={<Money value={l.opening_balance_text} mode="drcr" />} />
        </div>
        <RecentChart
          order={2}
          className="flex-[2_1_28rem]"
          title="Voucher amounts"
          unit="Amount on this ledger"
          points={recent.map((v, i) => ({
            key: `${v.id}-${i}`,
            date: v.date_raw,
            value: Number(unsignedAmount(v)),
            figure: `${formatMoney(unsignedAmount(v))} ${v.side}`,
            tip: formatCompact(unsignedAmount(v)),
            name: v.number || `#${v.id}`,
            pill: <><VoucherTypePill type={v.type} /><VoucherFlags cancelled={v.is_cancelled} /></>,
            href: `/voucher/${v.id}`,
          }))}
        />
        <Panel order={3} className="flex-[1_1_18rem]">
          <PanelHeader title="Contact and tax" />
          <FactList facts={info} />
          {l.address.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{l.address.join(", ")}</p>}
        </Panel>
      </PanelRow>

      <Panel order={4}>
        <PanelHeader
          title="Recent vouchers"
          note={l.voucher_count > recent.length && recent.length > 0 ? `Showing the latest ${recent.length} of ${l.voucher_count.toLocaleString("en-IN")} vouchers.` : undefined}
          action={<Pill>{l.voucher_count.toLocaleString("en-IN")} {l.voucher_count === 1 ? "voucher" : "vouchers"}</Pill>}
        />
        {recent.length === 0 ? (
          <StateBlock className="mt-4 bg-surface" kind="empty" title="No vouchers yet" hint="No voucher touches this ledger in the synced books." />
        ) : (
          <DataTable label="Recent vouchers" className="[&>table]:min-w-[600px]" columns={COLUMNS} rows={recent} rowKey={(v, i) => `${v.id}-${i}`} />
        )}
      </Panel>
    </DetailPage>
  );
}
