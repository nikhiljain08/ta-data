"use client";

import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { adaptVoucher } from "@/lib/local/detail-adapt";
import { BalanceCheck } from "@/components/balance-check";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { Button } from "@/components/ui/button";

type VoucherView = ReturnType<typeof adaptVoucher>;

async function fetchVoucher(id: string): Promise<VoucherView | null> {
  const res = await fetch(`/w/api/data/voucher/${id}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error("read failed");
  return res.json();
}

const th = "px-4 py-2 text-[10px] uppercase text-muted-foreground font-medium";

export default function VoucherDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: v, isLoading, isError, refetch } = useQuery({ queryKey: ["voucher-detail", params.id], queryFn: () => fetchVoucher(params.id) });

  if (isLoading) return <DetailSkeleton />;
  if (isError && !v) {
    return (
      <div className="p-6">
        <StateBlock kind="error" title="This voucher could not be read" action={<button onClick={() => void refetch()} className="text-xs text-primary hover:underline">Try again</button>} />
      </div>
    );
  }
  if (!v) {
    return (
      <div className="p-6">
        <StateBlock
          kind="empty"
          title="Voucher not found"
          hint="It may belong to a company that is not synced."
          action={<button onClick={() => router.push("/vouchers")} className="text-xs text-primary hover:underline">Back to vouchers</button>}
        />
      </div>
    );
  }

  const dr = v.ledger_entries.filter((e) => e.is_deemed_positive);
  const cr = v.ledger_entries.filter((e) => !e.is_deemed_positive);
  const ordered = [...dr, ...cr];

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <button onClick={() => router.push("/vouchers")} className="mb-4 flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to vouchers
      </button>

      <PageHeader
        title={`${v.voucher_type} ${v.voucher_number}`}
        subtitle={v.party_ledger ? `${v.party_ledger} · ${v.company_name}` : v.company_name}
        actions={
          <Button variant="outline" size="sm" className="gap-1.5 print:hidden" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground"><DateText value={v.date_raw} /></span>
        {v.is_cancelled && <span className="rounded-full bg-danger px-2 py-0.5 text-xs text-danger">Cancelled</span>}
        {v.is_optional && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Optional</span>}
        <BalanceCheck balance={v.balance} />
      </div>

      <section className="mb-5 overflow-hidden rounded-xl border border-border bg-card">
        <p className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Ledger entries</p>
        <div className="overflow-x-auto"><table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th scope="col" className={`${th} text-left`}>Ledger</th>
              <th scope="col" className={`${th} text-right`}>Debit</th>
              <th scope="col" className={`${th} text-right`}>Credit</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((e) => (
              <tr key={e.id} className="border-b border-border/50 last:border-0">
                <td className="px-4 py-2 text-foreground">{e.ledger_name}</td>
                <td className="px-4 py-2 text-right">{e.is_deemed_positive ? <Money value={e.amount_text.replace(/^-/, "")} /> : ""}</td>
                <td className="px-4 py-2 text-right">{e.is_deemed_positive ? "" : <Money value={e.amount_text.replace(/^-/, "")} />}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border bg-muted/30 font-medium">
              <td className="px-4 py-2">Total</td>
              <td className="px-4 py-2 text-right"><Money value={v.balance.debit} /></td>
              <td className="px-4 py-2 text-right"><Money value={v.balance.credit} /></td>
            </tr>
          </tfoot>
        </table></div>
      </section>

      {v.inventory_entries.length > 0 && (
        <section className="mb-5 overflow-hidden rounded-xl border border-border bg-card">
          <p className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Inventory</p>
          <div className="overflow-x-auto"><table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th scope="col" className={`${th} text-left`}>Item</th>
                <th scope="col" className={`${th} text-left`}>Godown</th>
                <th scope="col" className={`${th} text-right`}>Qty</th>
                <th scope="col" className={`${th} text-right`}>Rate</th>
                <th scope="col" className={`${th} text-right`}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {v.inventory_entries.map((e) => (
                <tr key={e.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-2 text-foreground">{e.stock_item_name}</td>
                  <td className="px-4 py-2 text-muted-foreground">{e.godown_name || "—"}</td>
                  <td className="num px-4 py-2 text-right">{e.quantity_text}</td>
                  <td className="px-4 py-2 text-right"><Money value={e.rate_text} /></td>
                  <td className="px-4 py-2 text-right"><Money value={e.amount_text.replace(/^-/, "")} /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}

      {v.gst_details.length > 0 && (
        <section className="mb-5 overflow-hidden rounded-xl border border-border bg-card">
          <p className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">GST</p>
          <div className="overflow-x-auto"><table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th scope="col" className={`${th} text-left`}>HSN</th>
                <th scope="col" className={`${th} text-right`}>Taxable</th>
                <th scope="col" className={`${th} text-right`}>IGST</th>
                <th scope="col" className={`${th} text-right`}>CGST</th>
                <th scope="col" className={`${th} text-right`}>SGST</th>
              </tr>
            </thead>
            <tbody>
              {v.gst_details.map((g) => (
                <tr key={g.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-2 text-foreground">{g.hsn_code || "—"} <span className="text-muted-foreground">{g.gst_type}</span></td>
                  <td className="px-4 py-2 text-right"><Money value={g.taxable_text} /></td>
                  <td className="px-4 py-2 text-right"><Money value={g.igst_text} /></td>
                  <td className="px-4 py-2 text-right"><Money value={g.cgst_text} /></td>
                  <td className="px-4 py-2 text-right"><Money value={g.sgst_text} /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}

      {v.narration && (
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Narration</p>
          <p className="text-sm text-foreground">{v.narration}</p>
        </section>
      )}
    </div>
  );
}
