"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { adaptLedger } from "@/lib/local/detail-adapt";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format/money";

type LedgerView = ReturnType<typeof adaptLedger> & { name?: string; parent?: string; gst_registration_type?: string; gstin?: string; pan?: string; mobile?: string; email?: string; state?: string; pincode?: string; synced_at?: string };

async function fetchLedger(id: string): Promise<LedgerView | null> {
  const res = await fetch(`/w/api/data/ledger/${id}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error("read failed");
  return res.json();
}

const th = "px-4 py-2 text-[10px] uppercase text-muted-foreground font-medium";

export default function LedgerDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: l, isLoading, isError, refetch } = useQuery({ queryKey: ["ledger-detail", params.id], queryFn: () => fetchLedger(params.id) });

  if (isLoading) return <DetailSkeleton />;
  if (isError && !l) {
    return (
      <div className="p-6">
        <StateBlock kind="error" title="This ledger could not be read" action={<button onClick={() => void refetch()} className="text-xs text-primary hover:underline">Try again</button>} />
      </div>
    );
  }
  if (!l) {
    return (
      <div className="p-6">
        <StateBlock
          kind="empty"
          title="Ledger not found"
          hint="It may belong to a company that is not synced."
          action={<button onClick={() => router.push("/ledgers")} className="text-xs text-primary hover:underline">Back to ledgers</button>}
        />
      </div>
    );
  }

  const info = [
    { label: "GSTIN", value: l.gstin || "—" },
    { label: "GST type", value: l.gst_registration_type || "—" },
    { label: "PAN", value: l.pan || "—" },
    { label: "Mobile", value: l.mobile || "—" },
    { label: "Email", value: l.email || "—" },
    { label: "State", value: l.state || "—" },
    { label: "Pincode", value: l.pincode || "—" },
  ];

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <button onClick={() => router.push("/ledgers")} className="mb-4 flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to ledgers
      </button>

      <PageHeader
        title={l.name ?? ""}
        subtitle={`${String(l.parent ?? "")} · ${l.company_name}`}
        actions={
          <Button variant="outline" size="sm" className="gap-1.5 print:hidden" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Closing balance</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight"><Money value={l.closing_balance_text} mode="drcr" /></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Opening balance</p>
          <p className="mt-2 text-lg font-medium"><Money value={l.opening_balance_text} mode="drcr" /></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Vouchers</p>
          <p className="num mt-2 text-lg font-medium">{l.voucher_count.toLocaleString("en-IN")}</p>
        </div>
      </div>

      <section className="mb-5 overflow-hidden rounded-xl border border-border bg-card">
        <p className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Recent vouchers</p>
        {l.recent_vouchers.length === 0 ? (
          <div className="p-4"><StateBlock kind="empty" title="No vouchers yet" hint="No voucher touches this ledger in the synced books." /></div>
        ) : (
          <>
            <div className="overflow-x-auto"><table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th scope="col" className={`${th} text-left`}>Date</th>
                  <th scope="col" className={`${th} text-left`}>Voucher</th>
                  <th scope="col" className={`${th} text-left`}>Party</th>
                  <th scope="col" className={`${th} text-right`}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {l.recent_vouchers.map((v) => (
                  <tr key={v.id} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-2"><DateText value={v.date_raw} /></td>
                    <td className="px-4 py-2">
                      <Link href={`/voucher/${v.id}`} className="text-primary hover:underline">{v.type} {v.number}</Link>
                      {v.is_cancelled && <span className="ml-2 text-danger">Cancelled</span>}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{v.party || "—"}</td>
                    <td className="px-4 py-2 text-right"><span className="num">{formatMoney(v.amount_text.replace(/^-/, ""))} {v.side}</span></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            {l.voucher_count > l.recent_vouchers.length && (
              <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                Showing the latest {l.recent_vouchers.length} of {l.voucher_count.toLocaleString("en-IN")} vouchers.
              </p>
            )}
          </>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Contact and tax</p>
        {info.map((f) => (
          <div key={f.label} className="flex justify-between border-b border-border/50 py-2 text-xs last:border-0">
            <span className="text-muted-foreground">{f.label}</span>
            <span className="text-foreground">{f.value}</span>
          </div>
        ))}
        {l.address.length > 0 && <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">{l.address.join(", ")}</p>}
      </section>
    </div>
  );
}
