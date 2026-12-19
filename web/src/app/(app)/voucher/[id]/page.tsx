"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Receipt } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { formatCurrency } from "@/lib/data";
import { useEntityVersions, useRawArchive } from "@/hooks/use-tally-data";
import { XmlViewer } from "@/components/xml-viewer";
import { VersionTimeline } from "@/components/version-timeline";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import type { VoucherDetail } from "@/lib/domain-types";
import { cn } from "@/lib/utils";

const tabsList = ["Overview", "Relationships", "Versions", "Raw XML"] as const;
type Tab = (typeof tabsList)[number];

async function fetchVoucher(id: string): Promise<VoucherDetail | null> {
  const res = await fetch(`/w/api/data/voucher/${id}`);
  if (!res.ok) return null;
  return res.json();
}

export default function VoucherDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Overview");

  const { data: voucher, isLoading } = useQuery({
    queryKey: ["voucher-detail", params.id],
    queryFn: () => fetchVoucher(params.id),
  });

  const { data: versions = [] } = useEntityVersions({ entityType: "voucher", guid: voucher?.guid, limit: 50 });
  const { data: raw } = useRawArchive({ entityType: "voucher", guid: voucher?.guid });
  const rawArchive = (Array.isArray(raw) ? raw[0] : raw) as import("@/lib/domain-types").RawArchive | undefined;

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (!voucher) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2">
        <Receipt className="h-6 w-6 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">Voucher not found</p>
        <button onClick={() => router.push("/vouchers")} className="text-xs text-primary hover:underline mt-2">
          Back to vouchers
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <button
        onClick={() => router.push("/vouchers")}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-4 cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to vouchers
      </button>

      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-foreground tracking-tight">{voucher.voucher_number}</h1>
            <StatusBadge status={voucher.is_cancelled ? "error" : "ok"} />
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {voucher.voucher_type} · {voucher.date} · {voucher.party_ledger}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Total amount</p>
          <p className="text-xl font-semibold num text-foreground">{formatCurrency(voucher.total_amount)}</p>
        </div>
      </div>

      {/* Tab control */}
      <div className="flex gap-1 p-1 bg-muted rounded-xl w-fit mb-6">
        {tabsList.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "relative px-4 py-1.5 text-xs font-medium rounded-lg transition-all duration-150 cursor-pointer",
              tab === t ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          {tab === "Overview" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Voucher info</p>
                {[
                  { label: "GUID", value: voucher.guid },
                  { label: "Alter ID", value: String(voucher.alter_id) },
                  { label: "Company", value: voucher.company_name },
                  { label: "Invoice?", value: voucher.is_invoice ? "Yes" : "No" },
                  { label: "Optional?", value: voucher.is_optional ? "Yes" : "No" },
                  { label: "Synced", value: new Date(voucher.synced_at).toLocaleString("en-IN") },
                ].map((f) => (
                  <div key={f.label} className="flex justify-between py-2 border-b border-border/50 last:border-0 text-xs">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="text-foreground font-mono">{f.value}</span>
                  </div>
                ))}
                {voucher.narration && (
                  <p className="text-xs text-muted-foreground italic mt-3 pt-3 border-t border-border">{voucher.narration}</p>
                )}
              </div>

              {voucher.gst_details.length > 0 && (
                <div className="bg-card border border-border rounded-xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">GST details</p>
                  {voucher.gst_details.map((g) => (
                    <div key={g.id} className="grid grid-cols-2 gap-2 text-xs py-2 border-b border-border/50 last:border-0">
                      <span className="text-muted-foreground">HSN {g.hsn_code} ({g.gst_type})</span>
                      <span className="text-right num text-foreground">{formatCurrency(g.taxable_value)}</span>
                      <span className="text-muted-foreground">IGST / CGST / SGST</span>
                      <span className="text-right num text-foreground">
                        {formatCurrency(g.igst_amount)} / {formatCurrency(g.cgst_amount)} / {formatCurrency(g.sgst_amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "Relationships" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-4 pt-4 pb-2">Ledger entries</p>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left px-4 py-2 text-[10px] uppercase text-muted-foreground">Ledger</th>
                      <th className="text-right px-4 py-2 text-[10px] uppercase text-muted-foreground">Dr/Cr</th>
                      <th className="text-right px-4 py-2 text-[10px] uppercase text-muted-foreground">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {voucher.ledger_entries.map((e) => (
                      <tr key={e.id} className="border-b border-border/50 last:border-0">
                        <td className="px-4 py-2 text-foreground">
                          <a href={`/ledgers?q=${encodeURIComponent(e.ledger_name)}`} className="hover:text-primary hover:underline">{e.ledger_name}</a>
                        </td>
                        <td className="px-4 py-2 text-right text-muted-foreground">{e.is_deemed_positive ? "Dr" : "Cr"}</td>
                        <td className="px-4 py-2 text-right num font-medium text-foreground">{formatCurrency(Math.abs(e.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-4 pt-4 pb-2">Inventory entries</p>
                {voucher.inventory_entries.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-8">No inventory entries</p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/30">
                        <th className="text-left px-4 py-2 text-[10px] uppercase text-muted-foreground">Stock item</th>
                        <th className="text-right px-4 py-2 text-[10px] uppercase text-muted-foreground">Qty</th>
                        <th className="text-right px-4 py-2 text-[10px] uppercase text-muted-foreground">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {voucher.inventory_entries.map((e) => (
                        <tr key={e.id} className="border-b border-border/50 last:border-0">
                          <td className="px-4 py-2 text-foreground">{e.stock_item_name}</td>
                          <td className="px-4 py-2 text-right num text-muted-foreground">{e.quantity}</td>
                          <td className="px-4 py-2 text-right num font-medium text-foreground">{formatCurrency(Math.abs(e.amount))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {tab === "Versions" && (
            <div className="bg-card border border-border rounded-xl p-4">
              <VersionTimeline versions={versions} />
            </div>
          )}

          {tab === "Raw XML" && (
            <XmlViewer xml={rawArchive?.xml ?? ""} filename={`voucher-${voucher.voucher_number}.xml`} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
