"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ExternalLink, X, Plus, Settings2 } from "lucide-react";
import { formatCurrency } from "@/lib/data";
import { useCompanies, type Company } from "@/hooks/use-tally-data";
import { cn } from "@/lib/utils";

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};
const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25 } },
};

const palette = ["#5B5BD6", "#0D9373", "#E07B39"];

export default function CompaniesPage() {
  const { data: companies = [], isLoading } = useCompanies();
  const [selected, setSelected] = useState<Company | null>(null);
  const [activeId, setActiveId] = useState<string>("");

  return (
    <div className="flex h-full">
      <div className="flex-1 overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-5 border-b border-border">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-base font-semibold text-foreground">Companies</h1>
              <p className="text-xs text-muted-foreground mt-0.5">{isLoading ? "Loading…" : `${companies.length} companies connected · switch context from sidebar`}</p>
            </div>
            <button className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer hover:bg-primary/90 transition-colors">
              <Plus className="h-3.5 w-3.5" /> Add company
            </button>
          </div>
        </div>

        <motion.div
          className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2 lg:grid-cols-3"
          variants={container}
          initial="hidden"
          animate="show"
        >
          {companies.map((c, idx) => {
            const accent = palette[idx % palette.length];
            const isActive = c.id === activeId;
            return (
              <motion.div
                key={c.id}
                variants={item}
                onClick={() => setSelected(c)}
                className={cn(
                  "bg-card border rounded-xl overflow-hidden cursor-pointer transition-all duration-150",
                  selected?.id === c.id ? "border-primary shadow-sm ring-1 ring-primary/30" : "border-border hover:border-border/80 hover:shadow-sm"
                )}
              >
                {/* Color band */}
                <div className="h-1.5 w-full" style={{ background: accent }} />

                <div className="p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-sm font-bold shrink-0"
                        style={{ background: accent }}
                      >
                        {c.name.split(" ").map(w => w[0]).join("").slice(0, 2)}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-foreground leading-tight">{c.name}</div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">{c.type}</div>
                      </div>
                    </div>
                    {isActive && (
                      <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-success/10 text-success text-[9px] font-semibold">
                        <div className="w-1 h-1 rounded-full bg-success" /> Active
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: "Revenue", value: c.revenue },
                      { label: "Profit", value: c.profit },
                      { label: "Receivables", value: c.receivables },
                    ].map((m) => (
                      <div key={m.label} className="bg-muted/40 rounded-lg px-2.5 py-2">
                        <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-0.5">{m.label}</div>
                        <div className="num text-xs font-semibold text-foreground">{formatCurrency(m.value, true)}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
                    <div className="text-[10px] text-muted-foreground">{c.type} · {c.city}</div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={(e) => { e.stopPropagation(); setActiveId(c.id); }}
                        className={cn(
                          "flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium cursor-pointer transition-colors",
                          isActive
                            ? "bg-success/10 text-success"
                            : "border border-border text-muted-foreground hover:bg-accent"
                        )}
                      >
                        {isActive ? <><Check className="h-2.5 w-2.5" /> Selected</> : "Switch to"}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setSelected(c); }}
                        className="flex items-center px-2 py-1 rounded border border-border text-[10px] text-muted-foreground hover:bg-accent cursor-pointer transition-colors"
                      >
                        <Settings2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}

          {/* Add company card */}
          <motion.div
            variants={item}
            className="border-2 border-dashed border-border rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-primary/40 hover:bg-primary/5 transition-all duration-150 min-h-[200px]"
          >
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <Plus className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="text-center">
              <div className="text-sm font-medium text-foreground">Add company</div>
              <div className="text-xs text-muted-foreground mt-0.5">Connect a Tally company</div>
            </div>
          </motion.div>
        </motion.div>
      </div>

      {/* Side panel */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ x: 320, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 320, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-[320px] border-l border-border bg-card flex flex-col overflow-hidden shrink-0"
          >
            {(() => {
              const idx = companies.findIndex((c: Company) => c.id === selected.id);
              const accent = palette[idx % palette.length];
              return (
                <>
                  <div className="h-1.5 w-full" style={{ background: accent }} />
                  <div className="px-4 py-3 border-b border-border">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-1.5 text-xs text-primary cursor-pointer hover:underline">
                        <ExternalLink className="h-3 w-3" /> Full settings
                      </div>
                      <button onClick={() => setSelected(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg flex items-center justify-center text-white text-sm font-bold" style={{ background: accent }}>
                        {selected.name.split(" ").map(w => w[0]).join("").slice(0, 2)}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-foreground">{selected.name}</div>
                        <div className="text-xs text-muted-foreground">{selected.type} · {selected.city}</div>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-4">
                    {/* Info */}
                    <div className="space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Company info</div>
                      {[
                        { label: "Type", value: selected.type },
                        { label: "City", value: selected.city },
                        { label: "Last sync", value: selected.lastSync },
                        { label: "Status", value: selected.id === activeId ? "Active" : "Inactive" },
                      ].map((f) => (
                        <div key={f.label} className="flex justify-between py-2 border-b border-border/50 last:border-0">
                          <span className="text-xs text-muted-foreground">{f.label}</span>
                          <span className={cn("text-xs font-medium text-foreground", f.label === "Status" && selected.id === activeId && "text-success")}>{f.value}</span>
                        </div>
                      ))}
                    </div>

                    {/* Financials */}
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">This year</div>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: "Revenue", value: formatCurrency(selected.revenue, true) },
                          { label: "Profit", value: formatCurrency(selected.profit, true), color: "text-success" },
                          { label: "Receivables", value: formatCurrency(selected.receivables, true) },
                        ].map((m) => (
                          <div key={m.label} className="bg-muted/50 rounded-lg p-2.5">
                            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">{m.label}</div>
                            <div className={cn("num text-sm font-semibold", m.color || "text-foreground")}>{m.value}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Data sync */}
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Data sync</div>
                      <div className="bg-muted/30 rounded-lg p-3 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Last synced</span>
                        <div className="flex items-center gap-1.5">
                          <div className={cn("w-1.5 h-1.5 rounded-full", selected.lastSync === "never" ? "bg-muted-foreground" : "bg-success")} />
                          <span className="text-foreground">{selected.lastSync}</span>
                        </div>
                      </div>
                      <a href="/sync" className="text-[10px] text-primary hover:underline mt-1.5 inline-block">View full sync history →</a>
                    </div>
                  </div>

                  <div className="p-3 border-t border-border flex gap-2">
                    {selected.id !== activeId && (
                      <button
                        onClick={() => setActiveId(selected.id)}
                        className="flex-1 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer hover:bg-primary/90 transition-colors"
                      >
                        Switch to this company
                      </button>
                    )}
                    <button className={cn("py-2 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors", selected.id === activeId ? "flex-1" : "px-3")}>
                      Settings
                    </button>
                  </div>
                </>
              );
            })()}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
