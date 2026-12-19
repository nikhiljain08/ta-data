"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, BookOpen } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { formatCurrency } from "@/lib/data";
import { useEntityVersions, useRawArchive } from "@/hooks/use-tally-data";
import { XmlViewer } from "@/components/xml-viewer";
import { VersionTimeline } from "@/components/version-timeline";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { cn } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LedgerRow = Record<string, any>;

const tabsList = ["Overview", "Versions", "Raw XML"] as const;
type Tab = (typeof tabsList)[number];

async function fetchLedger(id: string): Promise<LedgerRow | null> {
  const res = await fetch(`/w/api/data/ledger/${id}`);
  if (!res.ok) return null;
  return res.json();
}

export default function LedgerDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Overview");

  const { data: ledger, isLoading } = useQuery({
    queryKey: ["ledger-detail", params.id],
    queryFn: () => fetchLedger(params.id),
  });

  const { data: versions = [] } = useEntityVersions({ entityType: "ledger", guid: ledger?.guid, limit: 50 });
  const { data: raw } = useRawArchive({ entityType: "ledger", guid: ledger?.guid });
  const rawArchive = (Array.isArray(raw) ? raw[0] : raw) as import("@/lib/domain-types").RawArchive | undefined;

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (!ledger) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2">
        <BookOpen className="h-6 w-6 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">Ledger not found</p>
        <button onClick={() => router.push("/ledgers")} className="text-xs text-primary hover:underline mt-2">
          Back to ledgers
        </button>
      </div>
    );
  }

  const balance = Math.abs(ledger.closing_balance);
  const isDr = ledger.is_deemed_positive ? ledger.closing_balance >= 0 : ledger.closing_balance < 0;

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <button
        onClick={() => router.push("/ledgers")}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-4 cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to ledgers
      </button>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">{ledger.name}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{ledger.parent}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Closing balance</p>
          <p className="text-xl font-semibold num text-foreground">
            {formatCurrency(balance)} <span className="text-sm text-muted-foreground">{isDr ? "Dr" : "Cr"}</span>
          </p>
        </div>
      </div>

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
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Ledger info</p>
                {[
                  { label: "GUID", value: ledger.guid },
                  { label: "Alter ID", value: String(ledger.alter_id) },
                  { label: "Company", value: ledger.company_name },
                  { label: "Opening balance", value: formatCurrency(Math.abs(ledger.opening_balance)) },
                  { label: "Synced", value: new Date(ledger.synced_at).toLocaleString("en-IN") },
                ].map((f) => (
                  <div key={f.label} className="flex justify-between py-2 border-b border-border/50 last:border-0 text-xs">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="text-foreground font-mono">{f.value}</span>
                  </div>
                ))}
              </div>

              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Contact & tax</p>
                {[
                  { label: "GSTIN", value: ledger.gstin || "—" },
                  { label: "GST type", value: ledger.gst_registration_type || "—" },
                  { label: "PAN", value: ledger.pan || "—" },
                  { label: "Mobile", value: ledger.mobile || "—" },
                  { label: "Email", value: ledger.email || "—" },
                  { label: "State", value: ledger.state || "—" },
                  { label: "Pincode", value: ledger.pincode || "—" },
                ].map((f) => (
                  <div key={f.label} className="flex justify-between py-2 border-b border-border/50 last:border-0 text-xs">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="text-foreground">{f.value}</span>
                  </div>
                ))}
                {Array.isArray(ledger.address) && ledger.address.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-3 pt-3 border-t border-border">{ledger.address.join(", ")}</p>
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
            <XmlViewer xml={rawArchive?.xml ?? ""} filename={`ledger-${ledger.name}.xml`} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
