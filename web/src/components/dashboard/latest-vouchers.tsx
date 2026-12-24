"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { AmountCell } from "@/components/data-list";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { VoucherTypePill } from "@/components/ui/voucher-type-pill";
import { useList } from "@/hooks/use-list";
import { cn } from "@/lib/utils";

type Row = { id: number; voucher_number: string; voucher_type: string; date: string; party_ledger: string; narration: string; amount: string; currency: string; is_cancelled: boolean };

/** The newest entries. `canImport` is false on another device: the import runs only on the computer itself. */
export function LatestVouchers({ canImport, order }: { canImport: boolean; order?: number }) {
  const { data, isError } = useList("vouchers", "pageSize=25");
  const rows = data?.rows.slice(0, 6) as unknown as Row[] | undefined;
  const th = "px-4 py-3 text-left text-[13px] font-medium text-muted-foreground";
  const td = "border-t border-border px-4 py-3.5";
  return (
    <Panel order={order}>
      <PanelHeader
        title="Latest vouchers"
        className="flex-wrap"
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/vouchers" className={buttonVariants({ variant: "outline", className: "border-transparent" })}>See all</Link>
            {canImport && <Link href="/import" className={buttonVariants()}><Plus aria-hidden />Import from Excel</Link>}
          </div>
        }
      />
      {!rows || rows.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-surface py-10 text-center text-sm text-muted-foreground">{rows ? "No vouchers yet" : isError ? "The vouchers could not be read" : "Loading"}</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl bg-surface">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr><th scope="col" className={th}>Voucher</th><th scope="col" className={th}>Date</th><th scope="col" className={th}>Party</th><th scope="col" className={th}>Narration</th><th scope="col" className={th}>Type</th><th scope="col" className={cn(th, "text-right")}>Amount</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="transition-colors hover:bg-accent">
                  <th scope="row" className={cn(td, "whitespace-nowrap text-left font-bold")}><Link href={`/voucher/${r.id}`} className="hover:text-primary hover:underline">{r.voucher_number || `#${r.id}`}</Link></th>
                  <td className={cn(td, "whitespace-nowrap text-muted-foreground")}><DateText value={r.date} className="num" /></td>
                  <td className={cn(td, "max-w-60 truncate font-semibold")}>{r.party_ledger || "—"}</td>
                  <td className={cn(td, "max-w-72 truncate text-muted-foreground")}>{r.narration}</td>
                  <td className={td}><VoucherTypePill type={r.voucher_type} /></td>
                  <td className={cn(td, "whitespace-nowrap text-right font-bold")}><AmountCell value={r.amount} currency={r.currency} className={r.is_cancelled ? "text-muted-foreground line-through" : undefined} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
