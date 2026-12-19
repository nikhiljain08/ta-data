"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  X,
  ChevronDown,
  ExternalLink,
  Bell,
  TrendingUp,
  Clock,
  ShoppingCart,
  Receipt,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCurrency } from "@/lib/data";
import { useCustomers, useVouchers, type Customer, type Voucher } from "@/hooks/use-tally-data";
import { cn } from "@/lib/utils";

const STATES = ["All states", "Maharashtra", "Delhi", "Tamil Nadu", "Gujarat"];

// Avatar with colored initials
function PartyAvatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  // Deterministic color based on name
  const COLORS = [
    "#5B5BD6", "#0F6E56", "#B45309", "#C53030", "#2B6CB0",
    "#6B21A8", "#065F46", "#92400E",
  ];
  const idx = name.split("").reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length;
  const color = COLORS[idx];
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const sizeClasses = {
    sm: "h-7 w-7 text-[10px]",
    md: "h-9 w-9 text-xs",
    lg: "h-14 w-14 text-base",
  };

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full font-semibold text-white shrink-0",
        sizeClasses[size]
      )}
      style={{ background: color }}
    >
      {initials}
    </div>
  );
}

// Usage bar under credit limit — only shown when creditLimit is set
function CreditBar({ used, limit }: { used: number; limit: number }) {
  if (!limit) return <p className="text-[10px] text-muted-foreground mt-0.5 num">{formatCurrency(used, true)}</p>;
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const color =
    pct >= 90 ? "bg-danger" : pct >= 70 ? "bg-warning" : "bg-success";
  return (
    <div className="mt-1">
      <div className="h-1 w-full bg-muted rounded-full overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className={cn("h-full rounded-full", color)}
        />
      </div>
      <p className="text-[10px] text-muted-foreground mt-0.5 num">
        {formatCurrency(used, true)} / {formatCurrency(limit, true)} ({pct}%)
      </p>
    </div>
  );
}

// Oldest due coloring
function OldestDue({ days }: { days: number }) {
  const color =
    days > 60
      ? "text-danger"
      : days > 30
      ? "text-warning"
      : "text-success";
  return (
    <span className={cn("num text-xs font-medium", color)}>
      {days > 0 ? `${days}d` : "—"}
    </span>
  );
}

// Aging bar section in side panel
function AgingBars({ aging }: { aging: Customer["aging"] }) {
  const total = Object.values(aging).reduce((s, v) => s + v, 0);
  const buckets = [
    { label: "0-30d", value: aging["0-30"], color: "bg-success" },
    { label: "31-60d", value: aging["31-60"], color: "bg-warning" },
    { label: "61-90d", value: aging["61-90"], color: "bg-danger" },
    { label: "90+d", value: aging["90+"], color: "bg-red-900" },
  ].filter((b) => b.value > 0);

  if (total === 0) return null;

  return (
    <div className="space-y-2">
      {buckets.map((b) => {
        const pct = Math.round((b.value / total) * 100);
        return (
          <div key={b.label} className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">{b.label}</span>
              <span className="num text-foreground font-medium">
                {formatCurrency(b.value, true)}
              </span>
            </div>
            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className={cn("h-full rounded-full", b.color)}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Mini KPI for side panel
function MiniKpi({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ElementType;
}) {
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className="h-3 w-3 text-muted-foreground" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="num text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

// Side panel
function CustomerPanel({
  customer,
  vouchers,
  onClose,
}: {
  customer: Customer;
  vouchers: Voucher[];
  onClose: () => void;
}) {
  const related = vouchers.filter((v) => v.party === customer.name);

  return (
    <motion.div
      key={customer.id}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "flex flex-col bg-card overflow-hidden",
        // Mobile: fixed overlay below topbar
        "fixed inset-x-0 bottom-0 top-12 z-40 border-t border-border",
        // Desktop: inline side panel
        "md:relative md:inset-auto md:top-auto md:z-auto md:w-[320px] md:shrink-0 md:border-t-0 md:border-l"
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between p-4 border-b border-border">
        <div className="flex items-center gap-3">
          <PartyAvatar name={customer.name} size="lg" />
          <div>
            <h3 className="text-sm font-semibold text-foreground leading-tight">
              {customer.name}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {customer.city}, {customer.state}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* 4 KPI cards */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Key Metrics
          </p>
          <div className="grid grid-cols-2 gap-2">
            <MiniKpi
              label="Outstanding"
              value={formatCurrency(customer.outstanding, true)}
              icon={TrendingUp}
            />
            <MiniKpi
              label="Oldest due"
              value={customer.oldestDue > 0 ? `${customer.oldestDue}d` : "—"}
              icon={Clock}
            />
            <MiniKpi
              label="YTD sales"
              value={customer.ytdSales ? formatCurrency(customer.ytdSales, true) : "—"}
              icon={ShoppingCart}
            />
            <MiniKpi
              label="Avg debtor days"
              value={customer.avgDays ? `${customer.avgDays}d` : "—"}
              icon={Receipt}
            />
          </div>
        </section>

        {/* Aging analysis */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Aging Analysis
          </p>
          <div className="bg-muted/30 rounded-lg p-3">
            <AgingBars aging={customer.aging} />
          </div>
        </section>

        {/* Recent transactions */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Recent Transactions
          </p>
          <div className="rounded-lg border border-border overflow-hidden">
            {related.length > 0 ? (
              related.map((v, i) => (
                <div
                  key={v.id}
                  className={cn(
                    "flex items-center justify-between px-3 py-2",
                    i > 0 && "border-t border-border"
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground num">
                      {v.number}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{v.date}</p>
                  </div>
                  <span className="num text-xs font-medium text-foreground ml-2 shrink-0">
                    {formatCurrency(v.amount, true)}
                  </span>
                </div>
              ))
            ) : (
              <div className="px-3 py-3 text-xs text-muted-foreground text-center">
                No recent transactions
              </div>
            )}
          </div>
        </section>

        {/* GSTIN */}
        <div className="px-3 py-2 bg-muted/30 rounded-lg">
          <p className="text-[10px] text-muted-foreground">GSTIN</p>
          <p className="text-xs font-mono text-foreground mt-0.5">
            {customer.gstin}
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="flex gap-2 p-4 border-t border-border">
        <Button variant="ghost" size="sm" className="flex-1 gap-1.5">
          <ExternalLink className="h-3.5 w-3.5" />
          Statement
        </Button>
        <Button size="sm" className="flex-1 gap-1.5">
          <Bell className="h-3.5 w-3.5" />
          Send reminder
        </Button>
      </div>
    </motion.div>
  );
}

export default function CustomersPage() {
  const { data: allCustomers = [], isLoading } = useCustomers();
  const { data: vouchers = [] } = useVouchers();
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedState, setSelectedState] = useState("All states");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Filter customers
  const filtered = useMemo<Customer[]>(() => {
    let data = allCustomers;
    if (overdueOnly) {
      data = data.filter((c) => c.status === "critical" || c.status === "overdue");
    }
    if (selectedState !== "All states") {
      data = data.filter((c) => c.state === selectedState);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          c.gstin.toLowerCase().includes(q)
      );
    }
    return data;
  }, [allCustomers, search, overdueOnly, selectedState]);

  // KPI totals
  const totalReceivables = allCustomers.reduce((s, c) => s + c.outstanding, 0);
  const totalOverdue = allCustomers
    .filter((c) => c.status !== "current")
    .reduce((s, c) => s + c.outstanding, 0);
  const avgDebtorDays = allCustomers.length > 0
    ? Math.round(allCustomers.reduce((s, c) => s + c.avgDays, 0) / allCustomers.length)
    : 0;

  return (
    <div className="flex flex-col h-full page-enter">
      {/* KPI strip */}
      <div className="grid grid-cols-2 md:flex md:items-stretch gap-0 border-b border-border shrink-0">
        {[
          {
            label: "Total receivables",
            value: formatCurrency(totalReceivables, true),
            sub: `${allCustomers.length} active parties`,
            color: "text-foreground",
          },
          {
            label: "Overdue",
            value: formatCurrency(totalOverdue, true),
            sub: `${allCustomers.filter((c) => c.status !== "current").length} parties`,
            color: "text-danger",
          },
          {
            label: "Avg debtor days",
            value: `${avgDebtorDays}d`,
            sub: "Target < 45d",
            color: "text-warning",
          },
          {
            label: "Overdue parties",
            value: String(allCustomers.filter((c) => c.status !== "current").length),
            sub: "With outstanding balance",
            color: allCustomers.some((c) => c.status !== "current") ? "text-warning" : "text-foreground",
          },
        ].map((kpi, i) => (
          <div
            key={kpi.label}
            className={cn(
              "flex-1 px-5 py-3.5 border-r border-border last:border-r-0",
              i > 0 && "border-l-0"
            )}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {kpi.label}
            </p>
            <p className={cn("num text-xl font-semibold mt-0.5", kpi.color)}>
              {kpi.value}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2 px-6 py-2.5 border-b border-border shrink-0">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search customers…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-7 text-xs w-52"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Overdue only toggle */}
        <button
          onClick={() => setOverdueOnly((p) => !p)}
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-150 border",
            overdueOnly
              ? "bg-danger/10 text-danger border-danger/30"
              : "bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground"
          )}
        >
          Overdue only
        </button>

        {/* State selector */}
        <div className="relative">
          <select
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            className="appearance-none h-7 pl-2.5 pr-7 text-xs bg-muted/50 border border-border rounded-md text-muted-foreground hover:bg-muted transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring/50"
          >
            {STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
        </div>

        <div className="flex-1" />

        {/* Sort */}
        <button className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground transition-colors">
          <ChevronDown className="h-3 w-3" />
          Sort: Outstanding
        </button>
      </div>

      {/* Content: table + side panel */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Table area */}
        <div className="flex-1 overflow-auto">
          <table className="w-full min-w-[640px] text-sm border-collapse">
            <thead className="sticky top-0 z-10 bg-card border-b border-border">
              <tr>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Party
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Outstanding
                </th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Balance
                </th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Oldest Due
                </th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Last Txn
                </th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence>
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-16 text-center text-sm text-muted-foreground">
                      Loading customers…
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-16 text-center text-sm text-muted-foreground"
                    >
                      No customers found
                    </td>
                  </tr>
                ) : (
                  filtered.map((customer, i) => {
                    const isSelected = selectedCustomer?.id === customer.id;
                    const isOverdue =
                      customer.status === "critical" ||
                      customer.status === "overdue";
                    return (
                      <motion.tr
                        key={customer.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05, duration: 0.15 }}
                        onClick={() =>
                          setSelectedCustomer((p) =>
                            p?.id === customer.id ? null : customer
                          )
                        }
                        className={cn(
                          "cursor-pointer border-b border-border/50 transition-colors duration-100",
                          isSelected
                            ? "bg-primary/5 border-l-2 border-l-primary"
                            : "hover:bg-muted/50"
                        )}
                      >
                        {/* Party */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <PartyAvatar name={customer.name} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-foreground truncate">
                                {customer.name}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {customer.city} · {customer.gstin}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Outstanding */}
                        <td className="px-4 py-3 text-right">
                          <span
                            className={cn(
                              "num text-xs font-semibold",
                              isOverdue ? "text-danger" : "text-foreground"
                            )}
                          >
                            {formatCurrency(customer.outstanding)}
                          </span>
                        </td>

                        {/* Outstanding with bar (credit limit not available from Tally) */}
                        <td className="px-4 py-3 min-w-[160px]">
                          <CreditBar
                            used={customer.outstanding}
                            limit={customer.creditLimit}
                          />
                        </td>

                        {/* Oldest due */}
                        <td className="px-4 py-3 text-center">
                          <OldestDue days={customer.oldestDue} />
                        </td>

                        {/* Last txn */}
                        <td className="px-4 py-3 text-center">
                          <span className="text-xs text-muted-foreground">
                            {customer.lastTxn}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3 text-center">
                          <StatusBadge status={customer.status} />
                        </td>
                      </motion.tr>
                    );
                  })
                )}
              </AnimatePresence>
            </tbody>
          </table>
        </div>

        {/* Mobile backdrop */}
        <AnimatePresence>
          {selectedCustomer && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="md:hidden fixed inset-0 z-30 bg-black/40"
              onClick={() => setSelectedCustomer(null)}
            />
          )}
        </AnimatePresence>

        {/* Side panel */}
        <AnimatePresence>
          {selectedCustomer && (
            <CustomerPanel
              customer={selectedCustomer}
              vouchers={vouchers}
              onClose={() => setSelectedCustomer(null)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
