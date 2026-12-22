"use client";

import { Suspense } from "react";
import { AmountCell, DataList, UrlChips, type Column } from "@/components/data-list";
import { DateText } from "@/components/ui/date-text";
import { PageHeader } from "@/components/ui/page-header";
import { VOUCHER_TYPE_KEYS } from "@/lib/local/list-route";

type VoucherRow = {
  id: number; voucher_number: string; voucher_type: string; date: string; party_ledger: string; narration: string;
  amount: string; currency: string; company_name: string; is_cancelled: boolean; is_optional: boolean;
};

const TYPES = [{ key: "all", label: "All" }, ...VOUCHER_TYPE_KEYS.map((k) => ({ key: k, label: k[0]!.toUpperCase() + k.slice(1) }))];

const COLUMNS: Column<VoucherRow>[] = [
  { key: "voucher_number", header: "Voucher no.", sortable: true, cell: (r) => r.voucher_number || `#${r.id}` },
  { key: "date", header: "Date", sortable: true, firstDir: "desc", cell: (r) => <DateText value={r.date} className="num" /> },
  { key: "voucher_type", header: "Type", sortable: true, cell: (r) => r.voucher_type },
  {
    key: "party_ledger",
    header: "Party / narration",
    sortable: true,
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium text-foreground">{r.party_ledger || "—"}</span>
        {r.narration && <span className="block truncate text-[11px] text-muted-foreground">{r.narration}</span>}
      </span>
    ),
  },
  {
    key: "amount",
    header: "Amount",
    sortable: true,
    firstDir: "desc",
    align: "right",
    cell: (r) => (
      <>
        {r.is_cancelled && <span className="mr-1.5 rounded bg-muted px-1 text-[10px] uppercase text-muted-foreground">Cancelled</span>}
        {r.is_optional && !r.is_cancelled && <span className="mr-1.5 rounded bg-muted px-1 text-[10px] uppercase text-muted-foreground">Optional</span>}
        <AmountCell value={r.amount} currency={r.currency} className={r.is_cancelled ? "text-muted-foreground line-through" : undefined} />
      </>
    ),
  },
];

export default function VouchersPage() {
  return (
    <div className="page-enter flex h-full flex-col">
      <PageHeader title="Vouchers" className="px-4 pt-4 md:px-6" />
      <Suspense fallback={null}>
        <DataList<VoucherRow>
          kind="vouchers"
          noun="vouchers"
          columns={COLUMNS}
          filters={<UrlChips param="type" label="Voucher type" options={TYPES} />}
          rowHref={(r) => `/voucher/${r.id}`}
          rowKey={(r) => String(r.id)}
        />
      </Suspense>
    </div>
  );
}
