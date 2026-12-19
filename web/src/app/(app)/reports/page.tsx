"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  FileText, Download, Eye, ArrowRight,
  Users, Package, Receipt,
  Calendar, BarChart3, BookOpen, Layers,
} from "lucide-react";
import { cn } from "@/lib/utils";

const container = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item = { hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.2 } } };

const reportGroups = [
  {
    label: "Financial statements",
    icon: BarChart3,
    color: "#5B5BD6",
    reports: [
      { name: "Profit & Loss", desc: "Income statement with gross and net margins", updated: "Today", starred: true },
      { name: "Balance Sheet", desc: "Assets, liabilities and equity snapshot", updated: "Today", starred: true },
      { name: "Cash Flow Statement", desc: "Operating, investing and financing activities", updated: "Today" },
      { name: "Trial Balance", desc: "All ledger account balances", updated: "Today" },
    ],
  },
  {
    label: "Party reports",
    icon: Users,
    color: "#0D9373",
    reports: [
      { name: "Receivables aging", desc: "Outstanding customer dues by age bucket", updated: "2h ago", starred: true },
      { name: "Payables aging", desc: "Outstanding supplier dues by age bucket", updated: "2h ago" },
      { name: "Customer ledger", desc: "Party-wise transaction history", updated: "30m ago" },
      { name: "Supplier ledger", desc: "Vendor-wise transaction history", updated: "30m ago" },
    ],
  },
  {
    label: "Inventory reports",
    icon: Package,
    color: "#E07B39",
    reports: [
      { name: "Stock summary", desc: "Quantity and value by item", updated: "1h ago" },
      { name: "Stock movement", desc: "Inward and outward movement by date", updated: "1h ago" },
      { name: "Slow-moving items", desc: "Items with no movement for 30+ days", updated: "4h ago" },
      { name: "Reorder report", desc: "Items below minimum stock level", updated: "4h ago" },
    ],
  },
  {
    label: "Tax reports",
    icon: Receipt,
    color: "#DC2626",
    reports: [
      { name: "GSTR-1", desc: "Outward supplies — monthly summary", updated: "Today" },
      { name: "GSTR-3B", desc: "Summary return with tax liability", updated: "Today" },
      { name: "GSTR-2A reconciliation", desc: "Comparison of purchase data vs portal", updated: "6h ago" },
      { name: "HSN summary", desc: "Sales and purchase by HSN code", updated: "Today" },
    ],
  },
  {
    label: "MIS reports",
    icon: Layers,
    color: "#7C3AED",
    reports: [
      { name: "Sales register", desc: "All sales invoices in a date range", updated: "30m ago" },
      { name: "Purchase register", desc: "All purchase bills in a date range", updated: "30m ago" },
      { name: "Day book", desc: "All vouchers in chronological order", updated: "5m ago" },
      { name: "Cash / Bank book", desc: "Cash and bank transactions", updated: "5m ago" },
    ],
  },
];

const recentReports = [
  { name: "P&L — May 2025", type: "P&L", runAt: "Today, 10:22 AM", format: "PDF" },
  { name: "GSTR-1 — May 2025", type: "GST", runAt: "Today, 9:15 AM", format: "Excel" },
  { name: "Receivables aging — Jun 10", type: "Parties", runAt: "Yesterday", format: "PDF" },
  { name: "Stock summary — Jun 2025", type: "Inventory", runAt: "2 days ago", format: "Excel" },
];

export default function ReportsPage() {
  const [period] = useState("Jun 2025");
  const [hoveredReport, setHoveredReport] = useState<string | null>(null);

  return (
    <div className="flex h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-5 border-b border-border flex items-center justify-between shrink-0">
          <div>
            <h1 className="text-base font-semibold text-foreground">Reports</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Generate and export statutory and management reports</p>
          </div>
          <div className="flex items-center gap-2">
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
              <Calendar className="h-3 w-3" /> {period}
            </button>
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
              <BookOpen className="h-3 w-3" /> Custom range
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Recently run */}
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Recently run</div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {recentReports.map((r) => (
                <div key={r.name} className="bg-card border border-border rounded-lg p-3 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all">
                  <div className="flex items-start justify-between mb-2">
                    <div className="w-7 h-7 rounded-md bg-primary/10 flex items-center justify-center">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted px-1.5 py-0.5 rounded">{r.format}</span>
                  </div>
                  <div className="text-xs font-medium text-foreground leading-tight">{r.name}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">{r.runAt}</div>
                  <div className="flex items-center gap-2 mt-2">
                    <button className="flex items-center gap-1 text-[10px] text-primary hover:underline cursor-pointer">
                      <Eye className="h-2.5 w-2.5" /> View
                    </button>
                    <button className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer">
                      <Download className="h-2.5 w-2.5" /> Download
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* All reports */}
          <motion.div className="space-y-5" variants={container} initial="hidden" animate="show">
            {reportGroups.map((group) => (
              <motion.div key={group.label} variants={item}>
                <div className="flex items-center gap-2 mb-2.5">
                  <div className="w-5 h-5 rounded flex items-center justify-center" style={{ background: group.color + "20" }}>
                    <group.icon className="h-3 w-3" style={{ color: group.color }} />
                  </div>
                  <div className="text-xs font-semibold text-foreground">{group.label}</div>
                </div>
                <div className="border border-border rounded-xl overflow-hidden">
                  {group.reports.map((r, i) => (
                    <div
                      key={r.name}
                      onMouseEnter={() => setHoveredReport(r.name)}
                      onMouseLeave={() => setHoveredReport(null)}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 transition-colors duration-100 cursor-pointer",
                        i > 0 && "border-t border-border",
                        hoveredReport === r.name ? "bg-muted/50" : "bg-card"
                      )}
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-foreground">{r.name}</span>
                          {r.starred && (
                            <span className="text-[8px] bg-warning/10 text-warning px-1.5 py-0.5 rounded font-semibold">Popular</span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">{r.desc}</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[10px] text-muted-foreground">{r.updated}</span>
                        <div className={cn("flex items-center gap-2 transition-opacity", hoveredReport === r.name ? "opacity-100" : "opacity-0")}>
                          <button className="flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-primary text-primary-foreground font-medium cursor-pointer hover:bg-primary/90 transition-colors">
                            <Eye className="h-2.5 w-2.5" /> Run
                          </button>
                          <button className="flex items-center gap-1 px-2 py-1 rounded text-[10px] border border-border text-muted-foreground hover:bg-accent cursor-pointer transition-colors">
                            <Download className="h-2.5 w-2.5" /> Export
                          </button>
                        </div>
                        <ArrowRight className={cn("h-3 w-3 text-muted-foreground transition-opacity", hoveredReport === r.name ? "opacity-100" : "opacity-30")} />
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
