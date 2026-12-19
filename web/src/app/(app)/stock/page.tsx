"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { X, ExternalLink, Search, Filter, BarChart2, Package } from "lucide-react";
import { formatCurrency } from "@/lib/data";
import { useStock, type StockItem } from "@/hooks/use-tally-data";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from "recharts";

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};
const item = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0, transition: { duration: 0.2 } },
};


type TooltipEntry = { name: string; value: number; fill?: string };

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
}) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-2.5 shadow-lg text-xs">
      <p className="text-muted-foreground mb-1.5">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-sm" style={{ background: p.fill }} />
          <span className="num font-semibold text-foreground">{formatCurrency(p.value, true)}</span>
        </div>
      ))}
    </div>
  );
};

export default function StockPage() {
  const { data: stockItems = [], isLoading } = useStock();
  const [selected, setSelected] = useState<StockItem | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"list" | "grid">("list");
  // Thousands of animated rows freeze the browser, so rows are drawn in pages.
  const [limit, setLimit] = useState(100);

  const filtered = stockItems.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.group.toLowerCase().includes(search.toLowerCase())
  );

  const totalValue = stockItems.reduce((sum, s) => sum + s.value, 0);
  const lowStockCount = stockItems.filter((s) => s.status === "low").length;
  const categoryCount = new Set(stockItems.map((s) => s.group)).size;

  const kpis = [
    { label: "Total SKUs", value: isLoading ? "—" : String(stockItems.length), sub: `${categoryCount} categories` },
    { label: "Stock value", value: isLoading ? "—" : formatCurrency(totalValue, true), sub: "Current closing value" },
    { label: "Low stock alerts", value: isLoading ? "—" : String(lowStockCount), sub: "Below reorder level", color: lowStockCount > 0 ? "text-danger" : "text-foreground" },
    { label: "Categories", value: isLoading ? "—" : String(categoryCount), sub: "Unique stock groups" },
  ];

  // Stock value by group (for chart) — computed from real data
  const groupData = Object.entries(
    stockItems.reduce<Record<string, number>>((acc, s) => {
      acc[s.group] = (acc[s.group] ?? 0) + s.value;
      return acc;
    }, {})
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, value]) => ({ name: name.length > 12 ? name.slice(0, 12) + "…" : name, value }));

  return (
    <div className="flex h-full">
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* KPI strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 border-b border-border shrink-0">
          {kpis.map((k) => (
            <div key={k.label} className="px-5 py-3 border-r border-border last:border-r-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">{k.label}</p>
              <p className={cn("text-lg font-semibold num", k.color || "text-foreground")}>{k.value}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{k.sub}</p>
            </div>
          ))}
        </div>

        {/* Stock value by category chart */}
        {groupData.length > 0 && (
          <div className="border-b border-border px-5 py-3 shrink-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Stock value by category</p>
            <div className="h-20">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={groupData} barSize={14} barGap={2}>
                  <XAxis dataKey="name" tick={{ fontSize: 9, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: "var(--accent)", radius: 4 }} />
                  <Bar dataKey="value" name="value" fill="var(--iris)" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border shrink-0 bg-card/50">
          <div className="flex items-center gap-2 px-3 py-1.5 border border-border rounded-md text-sm text-muted-foreground bg-background w-56">
            <Search className="h-3.5 w-3.5" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setLimit(100); }}
              placeholder="Search stock..."
              className="bg-transparent outline-none flex-1 text-foreground text-sm"
            />
          </div>
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
            <Filter className="h-3 w-3" /> All categories
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
            Low stock
          </button>
          <div className="flex-1" />
          <div className="flex rounded-md border border-border overflow-hidden">
            {(["list", "grid"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={cn(
                  "px-2.5 py-1.5 text-xs transition-colors cursor-pointer",
                  view === v ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-muted"
                )}
              >
                {v === "list" ? <BarChart2 className="h-3 w-3" /> : <Package className="h-3 w-3" />}
              </button>
            ))}
          </div>
        </div>

        {/* Table header — desktop only */}
        <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_80px] gap-0 px-4 py-2 border-b border-border bg-muted/30 shrink-0">
          {["Item / SKU", "Category", "Qty on hand", "Rate", "Stock value", "Status"].map((h, i) => (
            <div key={h} className={cn("text-[10px] font-semibold uppercase tracking-wider text-muted-foreground", i > 0 && "text-right")}>
              {h}
            </div>
          ))}
        </div>

        {/* Rows */}
        <motion.div className="flex-1 overflow-y-auto" variants={container} initial="hidden" animate="show">
          {filtered.slice(0, limit).map((s) => {
            const stockPct = s.reorderLevel > 0 ? Math.min(100, (s.qty / (s.reorderLevel * 4)) * 100) : s.qty > 0 ? 100 : 0;
            return (
              <motion.div
                key={s.id}
                variants={item}
                onClick={() => setSelected(s)}
                className={cn(
                  "flex md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_80px] items-center gap-0 px-4 py-3 border-b border-border cursor-pointer transition-colors duration-100",
                  selected?.id === s.id ? "bg-primary/5 border-l-2 border-l-primary" : "hover:bg-muted/50"
                )}
              >
                {/* Item name — always visible */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Package className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-foreground truncate">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{s.group} · {s.unit}</div>
                    </div>
                  </div>
                </div>
                {/* Desktop-only columns */}
                <div className="hidden md:flex items-center justify-end text-sm text-muted-foreground">{s.group}</div>
                <div className="hidden md:flex flex-col items-end justify-center gap-1">
                  <span className={cn("num text-sm font-medium", s.qty <= s.reorderLevel ? "text-danger" : "text-foreground")}>
                    {s.qty.toLocaleString("en-IN")}
                  </span>
                  <div className="w-16 h-1 rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn("h-full rounded-full", stockPct < 25 ? "bg-danger" : stockPct < 60 ? "bg-warning" : "bg-success")}
                      style={{ width: `${stockPct}%` }}
                    />
                  </div>
                </div>
                <div className="hidden md:flex items-center justify-end num text-sm text-muted-foreground">
                  {formatCurrency(s.rate)}
                </div>
                {/* Stock value — visible on mobile (right side) */}
                <div className="flex items-center justify-end num text-sm text-foreground font-medium shrink-0">
                  {formatCurrency(s.value, true)}
                </div>
                <div className="hidden md:flex items-center justify-end">
                  <StatusBadge status={s.status} />
                </div>
              </motion.div>
            );
          })}
          {filtered.length > limit && (
            <div className="flex items-center justify-center gap-3 py-4 text-xs text-muted-foreground">
              Showing {limit.toLocaleString("en-IN")} of {filtered.length.toLocaleString("en-IN")}
              <button className="rounded-md border border-border px-3 py-1.5 text-foreground hover:bg-muted" onClick={() => setLimit((l) => l + 200)}>Show more</button>
            </div>
          )}
        </motion.div>
      </div>

      {/* Mobile backdrop */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="md:hidden fixed inset-0 z-30 bg-black/40"
            onClick={() => setSelected(null)}
          />
        )}
      </AnimatePresence>

      {/* Side panel */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              "flex flex-col bg-card overflow-hidden",
              "fixed inset-x-0 bottom-0 top-12 z-40 border-t border-border",
              "md:relative md:inset-auto md:top-auto md:z-auto md:w-[300px] md:border-t-0 md:border-l md:shrink-0"
            )}
          >
            <div className="px-4 py-3 border-b border-border">
              <div className="flex items-center justify-between mb-2">
                <Link href={`/stock-item/${selected.id}`} className="flex items-center gap-1.5 text-xs text-primary cursor-pointer hover:underline">
                  <ExternalLink className="h-3 w-3" /> Open full page
                </Link>
                <button onClick={() => setSelected(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                  <Package className="h-5 w-5 text-muted-foreground" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-foreground">{selected.name}</div>
                  <div className="text-xs text-muted-foreground">{selected.group} · {selected.unit}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-3 border-b border-border">
              {[
                { label: "Qty on hand", value: `${selected.qty.toLocaleString("en-IN")} ${selected.unit}`, color: selected.qty <= selected.reorderLevel ? "text-danger" : "text-foreground" },
                { label: "Reorder level", value: `${selected.reorderLevel.toLocaleString("en-IN")} ${selected.unit}` },
                { label: "Rate", value: formatCurrency(selected.rate) },
                { label: "Stock value", value: formatCurrency(selected.value, true) },
              ].map((m) => (
                <div key={m.label} className="bg-muted/50 rounded-lg p-2.5">
                  <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">{m.label}</div>
                  <div className={cn("text-sm font-semibold num", m.color || "text-foreground")}>{m.value}</div>
                </div>
              ))}
            </div>

            <div className="p-3 border-b border-border">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Stock level</div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-muted-foreground">0</span>
                <span className="text-xs text-muted-foreground">Min: {selected.reorderLevel}</span>
                <span className="text-xs text-muted-foreground">{(selected.reorderLevel * 4).toLocaleString()}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                {(() => {
                  const pct = Math.min(100, (selected.qty / (selected.reorderLevel * 4)) * 100);
                  return (
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.5, ease: "easeOut" }}
                      className={cn("h-full rounded-full", pct < 25 ? "bg-danger" : pct < 60 ? "bg-warning" : "bg-success")}
                    />
                  );
                })()}
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[10px] text-muted-foreground">{Math.round(Math.min(100, (selected.qty / (selected.reorderLevel * 4)) * 100))}% of max</span>
                <StatusBadge status={selected.status} />
              </div>
            </div>

            <div className="flex-1 p-3 overflow-y-auto">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Details</div>
              <div className="space-y-2">
                {[
                  { label: "HSN code", value: "—" },
                  { label: "GST applicable", value: "—" },
                  { label: "Base unit", value: selected.unit },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-1.5 border-b border-border last:border-0">
                    <span className="text-[11px] text-muted-foreground">{row.label}</span>
                    <span className="text-xs text-foreground font-medium">{row.value}</span>
                  </div>
                ))}
              </div>
              <Link href={`/stock-item/${selected.id}`} className="mt-4 flex items-center gap-1 text-[11px] text-primary hover:underline">
                View full details →
              </Link>
            </div>

            <div className="p-3 border-t border-border flex gap-2">
              <button className="flex-1 py-2 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
                Ledger
              </button>
              <button className="flex-1 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer hover:bg-primary/90 transition-colors">
                Create order
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
