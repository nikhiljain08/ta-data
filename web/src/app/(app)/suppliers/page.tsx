"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ExternalLink, Calendar, Search, ArrowUpDown } from "lucide-react";
import { formatCurrency } from "@/lib/data";
import { useSuppliers, type Supplier } from "@/hooks/use-tally-data";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};
const item = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0, transition: { duration: 0.2 } },
};

export default function SuppliersPage() {
  const { data: suppliers = [], isLoading } = useSuppliers();
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [search, setSearch] = useState("");

  const totalPayables = suppliers.reduce((sum, s) => sum + s.outstanding, 0);
  const dueCount = suppliers.filter((s) => s.status === "due").length;
  const overdueCount = suppliers.filter((s) => s.status === "overdue").length;

  const kpis = [
    { label: "Total payables", value: isLoading ? "—" : formatCurrency(totalPayables, true), sub: `${suppliers.length} active parties` },
    { label: "Due / Overdue", value: isLoading ? "—" : String(dueCount + overdueCount), sub: `${overdueCount} overdue`, color: overdueCount > 0 ? "text-danger" : "text-warning" },
    { label: "Active suppliers", value: isLoading ? "—" : String(suppliers.length), sub: "Sundry Creditors" },
    { label: "Avg. payable", value: isLoading || suppliers.length === 0 ? "—" : formatCurrency(totalPayables / suppliers.length, true), sub: "Per active party" },
  ];

  const filtered = suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.city.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex h-full">
      {/* Main */}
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

        {/* Filter bar */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border shrink-0 bg-card/50">
          <div className="flex items-center gap-2 px-3 py-1.5 border border-border rounded-md text-sm text-muted-foreground bg-background w-56">
            <Search className="h-3.5 w-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search suppliers..."
              className="bg-transparent outline-none flex-1 text-foreground text-sm"
            />
          </div>
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
            <Calendar className="h-3 w-3" /> Jun 2025
          </button>
          <div className="flex-1" />
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
            <ArrowUpDown className="h-3 w-3" /> Sort: Outstanding ↓
          </button>
          <button className="px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
            Export
          </button>
        </div>

        {/* Table header — hidden on mobile, visible on desktop */}
        <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_80px] gap-0 px-4 py-2 border-b border-border bg-muted/30 shrink-0">
          {["Party", "Outstanding", "Due date", "Last purchase", "YTD purchases", "Status"].map((h, i) => (
            <div key={h} className={cn("text-[10px] font-semibold uppercase tracking-wider text-muted-foreground", i > 0 && "text-right")}>
              {h}
            </div>
          ))}
        </div>

        {/* Rows */}
        <motion.div className="flex-1 overflow-y-auto" variants={container} initial="hidden" animate="show">
          {isLoading && (
            <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">Loading suppliers…</div>
          )}
          {!isLoading && filtered.length === 0 && (
            <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">No suppliers found</div>
          )}
          {filtered.map((s) => (
            <motion.div
              key={s.id}
              variants={item}
              onClick={() => setSelected(s)}
              className={cn(
                "flex md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_80px] items-center gap-0 px-4 py-3 border-b border-border cursor-pointer transition-colors duration-100",
                selected?.id === s.id
                  ? "bg-primary/5 border-l-2 border-l-primary"
                  : "hover:bg-muted/50"
              )}
            >
              {/* Party — always visible */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full text-xs font-semibold shrink-0"
                    style={{ background: "#FEF3C7", color: "#B45309" }}>
                    {s.name.split(" ").map(w => w[0]).join("").slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground truncate">{s.name}</div>
                    <div className="text-xs text-muted-foreground truncate">{s.city} · {s.gstin || "—"}</div>
                  </div>
                </div>
              </div>
              {/* Outstanding — always visible on mobile (right side) */}
              <div className="flex items-center justify-end md:justify-end shrink-0">
                <span className={cn("num text-sm font-medium", s.daysUntilDue === 0 && "text-danger")}>{formatCurrency(s.outstanding, true)}</span>
              </div>
              {/* Desktop-only columns */}
              <div className="hidden md:flex items-center justify-end">
                <span className={cn("text-sm", s.daysUntilDue === 0 ? "text-danger font-medium" : s.daysUntilDue <= 7 ? "text-warning" : "text-muted-foreground")}>
                  {s.dueDate || "—"}
                </span>
              </div>
              <div className="hidden md:flex items-center justify-end text-sm text-muted-foreground">{s.lastPurchase}</div>
              <div className="hidden md:flex items-center justify-end num text-sm text-foreground">{formatCurrency(s.ytdPurchases, true)}</div>
              <div className="hidden md:flex items-center justify-end">
                <StatusBadge status={s.status} />
              </div>
            </motion.div>
          ))}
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
                <div className="flex items-center gap-1.5 text-xs text-primary cursor-pointer hover:underline">
                  <ExternalLink className="h-3 w-3" /> Open full page
                </div>
                <button onClick={() => setSelected(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="flex items-center justify-center w-10 h-10 rounded-full text-sm font-semibold"
                  style={{ background: "#FEF3C7", color: "#B45309" }}>
                  {selected.name.split(" ").map(w => w[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <div className="text-sm font-semibold text-foreground">{selected.name}</div>
                  <div className="text-xs text-muted-foreground">{selected.city}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-3 border-b border-border">
              {[
                { label: "Outstanding", value: formatCurrency(selected.outstanding, true), color: selected.daysUntilDue === 0 ? "text-danger" : "text-foreground" },
                { label: "Due date", value: selected.dueDate },
                { label: "YTD purchases", value: formatCurrency(selected.ytdPurchases, true) },
                { label: "Last purchase", value: selected.lastPurchase },
              ].map((m) => (
                <div key={m.label} className="bg-muted/50 rounded-lg p-2.5">
                  <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">{m.label}</div>
                  <div className={cn("text-sm font-semibold num", m.color || "text-foreground")}>{m.value}</div>
                </div>
              ))}
            </div>

            <div className="flex-1 p-3 overflow-y-auto">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Info</div>
              <div className="space-y-1.5">
                {[
                  { label: "GSTIN", value: selected.gstin || "—" },
                  { label: "City / State", value: selected.city || "—" },
                  { label: "Last purchase", value: selected.lastPurchase || "—" },
                  { label: "Status", value: selected.status.charAt(0).toUpperCase() + selected.status.slice(1) },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-1.5 border-b border-border last:border-0">
                    <span className="text-[11px] text-muted-foreground">{row.label}</span>
                    <span className="text-xs text-foreground font-medium font-mono">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3 border-t border-border flex gap-2">
              <button className="flex-1 py-2 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
                Statement
              </button>
              <button className="flex-1 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer hover:bg-primary/90 transition-colors">
                Schedule payment
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
