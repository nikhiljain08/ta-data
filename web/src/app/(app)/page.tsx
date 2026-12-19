"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import {
  AlertTriangle,
  Download,
  Plus,
  X,
  ExternalLink,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Send,
  FileText,
  Activity,
  Database,
  History,
  Building2,
  BookOpen,
  Receipt,
  Package,
  ShoppingCart,
} from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { SyncHealthIndicator } from "@/components/ui/sync-status-badge";
import { CardGridSkeleton, ListRowsSkeleton } from "@/components/ui/table-skeleton";
import { formatCurrency, formatRelativeTime } from "@/lib/data";
import { useKpis, useMonthlyRevenue, useCustomers, useCompanies, useDashboard, type Customer } from "@/hooks/use-tally-data";
import { useCompanyContext } from "@/contexts/company-context";

const container = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.04,
    },
  },
};

const item = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: "easeOut" as const } },
};


interface RevenueTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
}

function RevenueTooltip({ active, payload, label }: RevenueTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-foreground mb-1">{label}</p>
      <p className="num text-foreground">{formatCurrency(payload[0].value, true)}</p>
    </div>
  );
}

export default function DashboardPage() {
  const { data: kpis, isLoading: kpisLoading } = useKpis();
  const { data: monthlyRevenue = [] } = useMonthlyRevenue();
  const { data: customers = [] } = useCustomers();
  const { data: companies = [] } = useCompanies();
  const { data: dashboard, isLoading: dashboardLoading } = useDashboard();
  const { companyName } = useCompanyContext();
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const loading = kpisLoading;

  const overdueCustomers = customers.filter(
    (c) => c.status === "critical" || c.status === "overdue"
  );

  // Greeting
  const displayName = "there";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  // Active company for sync time
  const activeCompany = companies.find((c) => c.name === companyName) ?? companies[0];

  // Revenue total from monthly data
  const totalRevenue = monthlyRevenue.reduce((s, m) => s + m.revenue, 0);
  const lastMonthRevenue = monthlyRevenue[monthlyRevenue.length - 1]?.revenue ?? 0;
  const prevMonthRevenue = monthlyRevenue[monthlyRevenue.length - 2]?.revenue ?? 0;
  const revenueChange = prevMonthRevenue > 0
    ? Math.round(((lastMonthRevenue - prevMonthRevenue) / prevMonthRevenue) * 100)
    : null;

  // Working capital from KPIs (receivables vs payables)
  const receivables = kpis?.receivables ?? 0;
  const payables = kpis?.payables ?? 0;
  const netWorkingCapital = receivables - payables;
  const maxFlow = Math.max(receivables, payables, 1);

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      {/* Overdue alert strip */}
      <AnimatePresence>
        {overdueCustomers.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: "auto", marginBottom: 16 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            className="flex items-center gap-2.5 rounded-lg border border-[color:var(--warning)] bg-[color:var(--warning-bg)] px-4 py-2.5 text-sm text-[color:var(--warning)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="font-medium">
              {overdueCustomers.length} overdue {overdueCustomers.length === 1 ? "party" : "parties"} —&nbsp;
              {formatCurrency(
                overdueCustomers.reduce((s, c) => s + c.outstanding, 0),
                true
              )}{" "}
              outstanding. Oldest bucket: {Math.max(...overdueCustomers.map((c) => c.oldestDue))}d
            </span>
            <a href="#outstanding" className="ml-auto flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline">
              View <ArrowRight className="h-3 w-3" />
            </a>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Page header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-6"
      >
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            {greeting}, {displayName}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {companyName ?? "All companies"} &middot; Last synced {activeCompany?.lastSync ?? "—"}
          </p>
        </div>
        <div className="flex items-center gap-2 mt-3 sm:mt-0">
          <button className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors">
            <Download className="h-3.5 w-3.5" />
            Export MIS
          </button>
          <button className="inline-flex items-center gap-1.5 rounded-lg bg-[color:var(--iris)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 transition-opacity">
            <Plus className="h-3.5 w-3.5" />
            New Voucher
          </button>
        </div>
      </motion.div>

      {/* Platform health strip */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-card border border-border rounded-xl p-4 mb-6"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold text-foreground">Sync health</span>
            {dashboard && <SyncHealthIndicator status={dashboard.syncHealth.status} />}
          </div>
          <Link href="/sync" className="text-xs text-primary hover:underline flex items-center gap-0.5">
            Sync Center <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {dashboardLoading ? (
          <CardGridSkeleton count={8} className="mb-4" />
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 mb-4">
          {[
            { label: "Companies", value: dashboard?.entityCounts.companies, icon: Building2 },
            { label: "Ledgers", value: dashboard?.entityCounts.ledgers, icon: BookOpen },
            { label: "Vouchers", value: dashboard?.entityCounts.vouchers, icon: Receipt },
            { label: "Stock items", value: dashboard?.entityCounts.stock_items, icon: Package },
            { label: "Purchase orders", value: dashboard?.entityCounts.purchase_orders, icon: ShoppingCart },
            { label: "Godowns", value: dashboard?.entityCounts.godowns, icon: Database },
            { label: "Units", value: dashboard?.entityCounts.units, icon: Database },
            { label: "Voucher types", value: dashboard?.entityCounts.voucher_types, icon: Database },
          ].map((m) => (
            <div key={m.label} className="bg-muted/40 rounded-lg px-2.5 py-2">
              <div className="flex items-center gap-1 mb-0.5">
                <m.icon className="h-3 w-3 text-muted-foreground" />
                <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground truncate">{m.label}</span>
              </div>
              <div className="num text-sm font-semibold text-foreground">{(m.value ?? 0).toLocaleString("en-IN")}</div>
            </div>
          ))}
        </div>
        )}

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border">
          <div className="text-center">
            <p className="num text-sm font-semibold text-success">{(dashboard?.syncHealth.todayInserted ?? 0).toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-muted-foreground">Inserted today</p>
          </div>
          <div className="text-center">
            <p className="num text-sm font-semibold text-primary">{(dashboard?.syncHealth.todayUpdated ?? 0).toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-muted-foreground">Updated today</p>
          </div>
          <div className="text-center">
            <p className="num text-sm font-semibold text-warning">{(dashboard?.syncHealth.todaySkipped ?? 0).toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-muted-foreground">Skipped today</p>
          </div>
        </div>
      </motion.div>

      {/* KPI Stat Cards */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6"
      >
        <motion.div variants={item}>
          {loading ? (
            <StatCard label="" value="" loading />
          ) : (
            <StatCard
              label="Revenue MTD"
              value={formatCurrency(kpis?.revenueMTD ?? 0, true)}
              delta={kpis?.revenueYoY}
              deltaLabel="MoM"
            />
          )}
        </motion.div>
        <motion.div variants={item}>
          {loading ? (
            <StatCard label="" value="" loading />
          ) : (
            <StatCard
              label="Cash Balance"
              value={formatCurrency(kpis?.cashBalance ?? 0, true)}
              delta={kpis?.cashMoM}
              deltaLabel="MoM"
            />
          )}
        </motion.div>
        <motion.div variants={item}>
          {loading ? (
            <StatCard label="" value="" loading />
          ) : (
            <StatCard
              label="Receivables"
              value={formatCurrency(kpis?.receivables ?? 0, true)}
              deltaLabel={`${kpis?.receivableParties ?? 0} parties`}
            />
          )}
        </motion.div>
        <motion.div variants={item}>
          {loading ? (
            <StatCard label="" value="" loading />
          ) : (
            <StatCard
              label="Payables"
              value={formatCurrency(kpis?.payables ?? 0, true)}
              deltaLabel={`${kpis?.payableParties ?? 0} parties`}
            />
          )}
        </motion.div>
      </motion.div>

      {/* Charts row */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-6"
      >
        {/* Revenue bar chart — spans 2 cols */}
        <motion.div
          variants={item}
          className="lg:col-span-2 bg-card border border-border rounded-xl p-4"
        >
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Revenue
              </p>
              <p className="text-lg font-semibold num text-foreground tracking-tight leading-tight mt-0.5">
                {totalRevenue > 0 ? formatCurrency(totalRevenue, true) : "—"}
                {revenueChange !== null && (
                  <span className={`text-xs font-medium ml-1.5 ${revenueChange >= 0 ? "text-[color:var(--success)]" : "text-[color:var(--danger)]"}`}>
                    {revenueChange >= 0 ? "+" : ""}{revenueChange}% MoM
                  </span>
                )}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">{monthlyRevenue.length === 0 ? "No voucher data" : "Current FY"}</span>
          </div>
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyRevenue}
                margin={{ top: 0, right: 0, left: -20, bottom: 0 }}
                barSize={18}
              >
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `₹${(v / 100000).toFixed(0)}L`}
                />
                <Tooltip content={<RevenueTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
                <Bar dataKey="revenue" radius={[3, 3, 0, 0]}>
                  {monthlyRevenue.map((entry, index) => (
                    <Cell
                      key={entry.month}
                      fill={
                        index === monthlyRevenue.length - 1
                          ? "var(--iris)"
                          : "var(--chart-1)"
                      }
                      fillOpacity={index === monthlyRevenue.length - 1 ? 1 : 0.55}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        {/* Cash flow card */}
        <motion.div
          variants={item}
          className="bg-card border border-border rounded-xl p-4 flex flex-col gap-4"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Working Capital
            </p>
            <p className="text-xs text-muted-foreground">Bank balance: {formatCurrency(kpis?.cashBalance ?? 0, true)}</p>
          </div>

          <div className="flex flex-col gap-3 flex-1 justify-center">
            {/* Receivables */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-[color:var(--success)]" />
                  <span className="text-xs text-muted-foreground">Receivables</span>
                </div>
                <span className="num text-xs font-semibold text-[color:var(--success)]">
                  {formatCurrency(receivables, true)}
                </span>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-[color:var(--success)] transition-all"
                  style={{ width: `${(receivables / maxFlow) * 100}%` }}
                />
              </div>
            </div>

            {/* Payables */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  <TrendingDown className="h-3.5 w-3.5 text-[color:var(--danger)]" />
                  <span className="text-xs text-muted-foreground">Payables</span>
                </div>
                <span className="num text-xs font-semibold text-[color:var(--danger)]">
                  {formatCurrency(payables, true)}
                </span>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-[color:var(--danger)] transition-all"
                  style={{ width: `${(payables / maxFlow) * 100}%` }}
                />
              </div>
            </div>

            {/* Net */}
            <div className="mt-1 rounded-lg bg-muted/60 px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Net</span>
              <span className={`num text-sm font-bold ${netWorkingCapital >= 0 ? "text-[color:var(--success)]" : "text-[color:var(--danger)]"}`}>
                {netWorkingCapital >= 0 ? "+" : ""}{formatCurrency(netWorkingCapital, true)}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-border flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">Bank balance</span>
            <span className="num text-xs font-semibold text-foreground">
              {formatCurrency(kpis?.cashBalance ?? 0, true)}
            </span>
          </div>
        </motion.div>
      </motion.div>

      {/* Bottom row: outstanding + activity */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 lg:grid-cols-3 gap-3"
      >
        {/* Outstanding customers table */}
        <motion.div
          variants={item}
          id="outstanding"
          className="lg:col-span-2 bg-card border border-border rounded-xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <p className="text-sm font-semibold text-foreground">Top Outstanding</p>
            <a
              href="/ledgers"
              className="text-xs text-[color:var(--iris)] hover:underline flex items-center gap-0.5"
            >
              View all <ArrowRight className="h-3 w-3" />
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-4 py-2">
                    Party
                  </th>
                  <th className="text-left text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-3 py-2 hidden sm:table-cell">
                    City
                  </th>
                  <th className="text-right text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-3 py-2">
                    Outstanding
                  </th>
                  <th className="text-right text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-3 py-2 hidden md:table-cell">
                    Oldest
                  </th>
                  <th className="text-right text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-4 py-2">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer, idx) => (
                  <motion.tr
                    key={customer.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: idx * 0.05 }}
                    onClick={() => setSelectedCustomer(customer)}
                    className="border-b border-border/60 last:border-0 cursor-pointer hover:bg-muted/50 transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded-full bg-[color:var(--iris-light)] flex items-center justify-center shrink-0">
                          <span className="text-[9px] font-bold text-[color:var(--iris)]">
                            {customer.name.slice(0, 2).toUpperCase()}
                          </span>
                        </div>
                        <span className="font-medium text-foreground truncate max-w-[120px]">
                          {customer.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground hidden sm:table-cell">
                      {customer.city}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="num font-semibold text-foreground">
                        {formatCurrency(customer.outstanding, true)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-muted-foreground hidden md:table-cell">
                      <span className={customer.oldestDue > 60 ? "text-[color:var(--danger)] font-medium" : customer.oldestDue > 30 ? "text-[color:var(--warning)] font-medium" : ""}>
                        {customer.oldestDue}d
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <StatusBadge status={customer.status} />
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>

        {/* Recent entity versions */}
        <motion.div
          variants={item}
          className="bg-card border border-border rounded-xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <History className="h-3.5 w-3.5 text-muted-foreground" /> Recent Versions
            </p>
            <Link
              href="/sync"
              className="text-xs text-[color:var(--iris)] hover:underline flex items-center gap-0.5"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {dashboardLoading ? (
            <ListRowsSkeleton count={6} />
          ) : dashboard && dashboard.recentVersions.length > 0 ? (
            <div className="divide-y divide-border/60 max-h-[280px] overflow-y-auto">
              {dashboard.recentVersions.map((v) => (
                <div key={v.id} className="flex items-center justify-between px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate max-w-[160px]">{v.entity_name}</p>
                    <p className="text-[10px] text-muted-foreground">{v.entity_type} · alter_id {v.alter_id}</p>
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0">{formatRelativeTime(v.created_at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center gap-2">
              <FileText className="h-7 w-7 text-muted-foreground/40" />
              <p className="text-xs font-medium text-muted-foreground">No version history yet</p>
              <p className="text-[10px] text-muted-foreground/60 max-w-[180px]">
                Entity versions will appear here once the sync engine records changes.
              </p>
            </div>
          )}
        </motion.div>
      </motion.div>

      {/* Top customers / suppliers */}
      {(dashboardLoading || (dashboard && (dashboard.topCustomers.length > 0 || dashboard.topSuppliers.length > 0))) && (
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-3"
        >
          <motion.div variants={item} className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <p className="text-sm font-semibold text-foreground">Top Customers</p>
            </div>
            {dashboardLoading ? (
              <ListRowsSkeleton count={5} />
            ) : (
            <div className="divide-y divide-border/60">
              {dashboard?.topCustomers.map((c) => (
                <div key={c.name} className="flex items-center justify-between px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate max-w-[160px]">{c.name}</p>
                    <p className="text-[10px] text-muted-foreground">{c.state || "—"}</p>
                  </div>
                  <span className="num text-xs font-semibold text-foreground">{formatCurrency(c.balance, true)}</span>
                </div>
              ))}
            </div>
            )}
          </motion.div>

          <motion.div variants={item} className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <p className="text-sm font-semibold text-foreground">Top Suppliers</p>
            </div>
            {dashboardLoading ? (
              <ListRowsSkeleton count={5} />
            ) : (
            <div className="divide-y divide-border/60">
              {dashboard?.topSuppliers.map((s) => (
                <div key={s.name} className="flex items-center justify-between px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate max-w-[160px]">{s.name}</p>
                    <p className="text-[10px] text-muted-foreground">{s.state || "—"}</p>
                  </div>
                  <span className="num text-xs font-semibold text-foreground">{formatCurrency(s.balance, true)}</span>
                </div>
              ))}
            </div>
            )}
          </motion.div>
        </motion.div>
      )}

      {/* Side panel */}
      <AnimatePresence>
        {selectedCustomer && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setSelectedCustomer(null)}
              className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]"
            />

            {/* Panel */}
            <motion.div
              key="panel"
              initial={{ x: 320, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 320, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.32, 0, 0.16, 1] }}
              className="fixed right-0 top-0 z-50 h-full w-[300px] bg-card border-l border-border shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Panel header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-[color:var(--iris-light)] flex items-center justify-center">
                    <span className="text-[10px] font-bold text-[color:var(--iris)]">
                      {selectedCustomer.name.slice(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-foreground leading-tight">{selectedCustomer.name}</p>
                    <p className="text-[10px] text-muted-foreground">{selectedCustomer.city}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <a
                    href={`/ledgers/${selectedCustomer.id}`}
                    className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    title="Open full page"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    onClick={() => setSelectedCustomer(null)}
                    className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Panel body */}
              <div className="flex-1 overflow-y-auto">
                {/* KPI strip */}
                <div className="grid grid-cols-2 gap-px border-b border-border bg-border">
                  <div className="bg-card px-3 py-3">
                    <p className="text-[10px] text-muted-foreground mb-0.5">Outstanding</p>
                    <p className="num text-sm font-bold text-foreground">{formatCurrency(selectedCustomer.outstanding, true)}</p>
                  </div>
                  <div className="bg-card px-3 py-3">
                    <p className="text-[10px] text-muted-foreground mb-0.5">Credit limit</p>
                    <p className="num text-sm font-bold text-foreground">{formatCurrency(selectedCustomer.creditLimit, true)}</p>
                  </div>
                  <div className="bg-card px-3 py-3">
                    <p className="text-[10px] text-muted-foreground mb-0.5">YTD sales</p>
                    <p className="num text-sm font-bold text-foreground">{formatCurrency(selectedCustomer.ytdSales, true)}</p>
                  </div>
                  <div className="bg-card px-3 py-3">
                    <p className="text-[10px] text-muted-foreground mb-0.5">Avg days</p>
                    <p className="num text-sm font-bold text-foreground">{selectedCustomer.avgDays}d</p>
                  </div>
                </div>

                {/* Aging bars */}
                <div className="px-4 py-3 border-b border-border">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Aging
                  </p>
                  {Object.entries(selectedCustomer.aging).map(([bucket, value]) => {
                    const pct = selectedCustomer.outstanding > 0
                      ? ((value as number) / selectedCustomer.outstanding) * 100
                      : 0;
                    const color =
                      bucket === "0-30"
                        ? "var(--success)"
                        : bucket === "31-60"
                        ? "var(--warning)"
                        : "var(--danger)";
                    return (
                      <div key={bucket} className="mb-2 last:mb-0">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-muted-foreground">{bucket}d</span>
                          <span className="num text-[10px] font-medium text-foreground">
                            {formatCurrency(value as number, true)}
                          </span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Recent transactions */}
                <div className="px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Recent Transactions
                  </p>
                  <div className="flex flex-col items-center gap-1.5 py-4 text-center">
                    <FileText className="h-5 w-5 text-muted-foreground/40" />
                    <p className="text-[10px] text-muted-foreground">No voucher data available</p>
                  </div>
                </div>
              </div>

              {/* Panel footer */}
              <div className="border-t border-border px-4 py-3 flex gap-2">
                <button className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors">
                  <FileText className="h-3.5 w-3.5" />
                  Statement
                </button>
                <button className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[color:var(--iris)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 transition-opacity">
                  <Send className="h-3.5 w-3.5" />
                  Send reminder
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
