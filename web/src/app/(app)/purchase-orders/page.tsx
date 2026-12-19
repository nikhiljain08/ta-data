"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Search, ShoppingCart, ChevronDown, ChevronRight } from "lucide-react";
import { usePurchaseOrders } from "@/hooks/use-tally-data";
import { formatCurrency } from "@/lib/data";
import { StatusBadge } from "@/components/ui/status-badge";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { cn } from "@/lib/utils";

const container = { hidden: {}, show: { transition: { staggerChildren: 0.03 } } };
const item = { hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.18 } } };

export default function PurchaseOrdersPage() {
  const { data: orders = [], isLoading } = usePurchaseOrders();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);

  const filtered = orders.filter(
    (o) =>
      o.voucher_number?.toLowerCase().includes(search.toLowerCase()) ||
      o.party_ledger?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <div>
          <h1 className="text-base font-semibold text-foreground flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-primary" /> Purchase Orders
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isLoading ? "Loading…" : `${orders.length.toLocaleString("en-IN")} orders`}
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 border border-border rounded-md text-sm text-muted-foreground bg-background w-56">
          <Search className="h-3.5 w-3.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PO number or party..."
            className="bg-transparent outline-none flex-1 text-foreground text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-[24px_1.5fr_1fr_1fr_1fr_100px] gap-0 px-4 py-2 border-b border-border bg-muted/30 shrink-0">
        {["", "PO Number / Party", "Date", "Due date", "Total", "Status"].map((h, i) => (
          <div key={i} className={cn("text-[10px] font-semibold uppercase tracking-wider text-muted-foreground", i > 1 && "text-right")}>
            {h}
          </div>
        ))}
      </div>

      {isLoading ? (
        <TableSkeleton rows={10} cols={6} colWidths={["20px", "200px", "100px", "100px", "100px", "80px"]} />
      ) : (
      <motion.div className="flex-1 overflow-y-auto" variants={container} initial="hidden" animate="show">
        {filtered.map((o) => (
          <motion.div key={o.id} variants={item}>
            <div
              onClick={() => setExpanded(expanded === o.id ? null : o.id)}
              className="grid grid-cols-[24px_1.5fr_1fr_1fr_1fr_100px] gap-0 px-4 py-3 border-b border-border cursor-pointer hover:bg-muted/50 transition-colors"
            >
              <div className="flex items-center">
                {expanded === o.id ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
              </div>
              <div>
                <div className="text-sm font-medium text-foreground">{o.voucher_number}</div>
                <div className="text-xs text-muted-foreground">{o.party_ledger}</div>
              </div>
              <div className="flex items-center justify-end text-sm text-muted-foreground">{o.date}</div>
              <div className="flex items-center justify-end text-sm text-muted-foreground">{o.order_due_date || "—"}</div>
              <div className="flex items-center justify-end num text-sm font-medium text-foreground">
                {formatCurrency(o.total_amount ?? 0, true)}
              </div>
              <div className="flex items-center justify-end">
                <StatusBadge status={o.is_cancelled ? "error" : "ok"} />
              </div>
            </div>
            {expanded === o.id && (
              <div className="px-4 py-3 bg-muted/20 border-b border-border">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Items</div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] text-muted-foreground uppercase">
                      <th className="py-1">Stock item</th>
                      <th className="py-1 text-right">Qty</th>
                      <th className="py-1 text-right">Rate</th>
                      <th className="py-1 text-right">Amount</th>
                      <th className="py-1 text-left pl-3">Godown</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(o.items ?? []).map((i) => (
                      <tr key={i.id} className="border-t border-border/50">
                        <td className="py-1.5 text-foreground">{i.stock_item_name}</td>
                        <td className="py-1.5 text-right num text-muted-foreground">{i.quantity}</td>
                        <td className="py-1.5 text-right num text-muted-foreground">{formatCurrency(i.rate)}</td>
                        <td className="py-1.5 text-right num text-foreground font-medium">{formatCurrency(Math.abs(i.amount))}</td>
                        <td className="py-1.5 pl-3 text-muted-foreground">{i.godown_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {o.narration && <p className="text-xs text-muted-foreground mt-2 italic">{o.narration}</p>}
              </div>
            )}
          </motion.div>
        ))}
        {!isLoading && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 gap-2">
            <ShoppingCart className="h-6 w-6 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">No purchase orders found</p>
          </div>
        )}
      </motion.div>
      )}
    </div>
  );
}
