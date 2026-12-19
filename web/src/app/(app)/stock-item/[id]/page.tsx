"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Package } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { formatCurrency } from "@/lib/data";
import { useEntityVersions, useRawArchive } from "@/hooks/use-tally-data";
import { XmlViewer } from "@/components/xml-viewer";
import { VersionTimeline } from "@/components/version-timeline";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { cn } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StockItemRow = Record<string, any>;

const tabsList = ["Overview", "Versions", "Raw XML"] as const;
type Tab = (typeof tabsList)[number];

async function fetchStockItem(id: string): Promise<StockItemRow | null> {
  const res = await fetch(`/w/api/data/stock-item/${id}`);
  if (!res.ok) return null;
  return res.json();
}

export default function StockItemDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Overview");

  const { data: stockItem, isLoading } = useQuery({
    queryKey: ["stock-item-detail", params.id],
    queryFn: () => fetchStockItem(params.id),
  });

  const { data: versions = [] } = useEntityVersions({ entityType: "stock_item", guid: stockItem?.guid, limit: 50 });
  const { data: raw } = useRawArchive({ entityType: "stock_item", guid: stockItem?.guid });
  const rawArchive = (Array.isArray(raw) ? raw[0] : raw) as import("@/lib/domain-types").RawArchive | undefined;

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (!stockItem) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2">
        <Package className="h-6 w-6 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">Stock item not found</p>
        <button onClick={() => router.push("/stock")} className="text-xs text-primary hover:underline mt-2">
          Back to stock
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <button
        onClick={() => router.push("/stock")}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-4 cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to stock
      </button>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">{stockItem.name}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{stockItem.parent} · {stockItem.base_units}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Closing value</p>
          <p className="text-xl font-semibold num text-foreground">{formatCurrency(stockItem.closing_value)}</p>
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
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Stock info</p>
                {[
                  { label: "GUID", value: stockItem.guid },
                  { label: "Alter ID", value: String(stockItem.alter_id) },
                  { label: "Category", value: stockItem.category || "—" },
                  { label: "HSN code", value: stockItem.hsn_code || "—" },
                  { label: "GST applicable", value: stockItem.gst_applicable || "—" },
                  { label: "Synced", value: new Date(stockItem.synced_at).toLocaleString("en-IN") },
                ].map((f) => (
                  <div key={f.label} className="flex justify-between py-2 border-b border-border/50 last:border-0 text-xs">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="text-foreground font-mono">{f.value}</span>
                  </div>
                ))}
              </div>

              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Stock levels</p>
                {[
                  { label: "Opening balance", value: `${stockItem.opening_balance} ${stockItem.base_units}` },
                  { label: "Opening rate", value: formatCurrency(stockItem.opening_rate) },
                  { label: "Opening value", value: formatCurrency(stockItem.opening_value) },
                  { label: "Closing balance", value: `${stockItem.closing_balance} ${stockItem.base_units}` },
                  { label: "Closing rate", value: formatCurrency(stockItem.closing_rate) },
                  { label: "Closing value", value: formatCurrency(stockItem.closing_value) },
                ].map((f) => (
                  <div key={f.label} className="flex justify-between py-2 border-b border-border/50 last:border-0 text-xs">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="text-foreground num">{f.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "Versions" && (
            <div className="bg-card border border-border rounded-xl p-4">
              <VersionTimeline versions={versions} />
            </div>
          )}

          {tab === "Raw XML" && (
            <XmlViewer xml={rawArchive?.xml ?? ""} filename={`stock-item-${stockItem.name}.xml`} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
