"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";
import { ChevronDown, TrendingUp, TrendingDown, BarChart3 } from "lucide-react";
import { formatCurrency } from "@/lib/data";
import { useMonthlyRevenue, useAnalytics } from "@/hooks/use-tally-data";
import { useCompanyContext } from "@/contexts/company-context";

const container = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } };
const item = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: "easeOut" as const } },
};

const segmentTabs = ["P&L", "Balance Sheet", "Ratios"] as const;
type Segment = (typeof segmentTabs)[number];

interface PageMetric {
  id: string;
  label: string;
  value: number;
  sub?: string;
  trend?: number | null;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2.5 shadow-xl text-xs min-w-[140px]">
      <p className="font-semibold text-foreground mb-2">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-3 mb-1 last:mb-0">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
            <span className="text-muted-foreground capitalize">{p.name}</span>
          </div>
          <span className="num font-semibold text-foreground">{formatCurrency(p.value, true)}</span>
        </div>
      ))}
    </div>
  );
}

function RatioCard({
  name, value, unit, target, status, fill,
}: {
  name: string; value: number; unit: string; target: string;
  status: "good" | "warn" | "danger" | "none"; fill: number;
}) {
  const statusColor =
    status === "good" ? "var(--success)"
    : status === "warn" ? "var(--warning)"
    : status === "danger" ? "var(--danger)"
    : "var(--muted-foreground)";

  const statusLabel =
    status === "good" ? "Healthy"
    : status === "warn" ? "Below target"
    : status === "danger" ? "Needs attention"
    : "No data";

  return (
    <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{name}</p>
        <span
          className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
          style={{ color: statusColor, background: `color-mix(in oklch, ${statusColor} 12%, transparent)` }}
        >
          {statusLabel}
        </span>
      </div>
      <div>
        <span className="num text-2xl font-bold text-foreground tracking-tight">
          {status === "none" ? "—" : value}
        </span>
        {status !== "none" && <span className="text-sm font-medium text-muted-foreground ml-0.5">{unit}</span>}
      </div>
      <div>
        <div className="h-1.5 bg-muted rounded-full overflow-hidden mb-1.5">
          <div className="h-full rounded-full transition-all" style={{ width: `${fill}%`, backgroundColor: statusColor }} />
        </div>
        <p className="text-[10px] text-muted-foreground">Target: {target}</p>
      </div>
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-[220px] flex flex-col items-center justify-center gap-2 text-center">
      <BarChart3 className="h-8 w-8 text-muted-foreground/30" />
      <p className="text-xs font-medium text-muted-foreground">{message}</p>
      <p className="text-[10px] text-muted-foreground/60">Available once voucher data is synced from Tally</p>
    </div>
  );
}

export default function AnalyticsPage() {
  const { data: monthlyRevenue = [] } = useMonthlyRevenue();
  const { data: an, isLoading } = useAnalytics();
  const { companyName } = useCompanyContext();
  const [activeSegment, setActiveSegment] = useState<Segment>("P&L");

  // ── P&L metric strip ────────────────────────────────────────────────────────
  const plMetrics: PageMetric[] = [
    {
      id: "income", label: "Total Income",
      value: an?.totalIncome ?? 0,
      sub: an?.hasData ? undefined : "No voucher data",
      trend: null,
    },
    {
      id: "gross", label: "Gross Profit",
      value: an?.grossProfit ?? 0,
      sub: an?.hasData ? `${an.grossMargin}% margin` : undefined,
      trend: an?.hasData && an.grossProfit > 0 ? 1 : an?.hasData && an.grossProfit < 0 ? -1 : null,
    },
    {
      id: "net", label: "Net Profit",
      value: an?.netProfit ?? 0,
      sub: an?.hasData ? `${an.netMargin}% margin` : undefined,
      trend: an?.hasData && an.netProfit > 0 ? 1 : an?.hasData && an.netProfit < 0 ? -1 : null,
    },
    {
      id: "expenses", label: "Total Expenses",
      value: (an?.cogs ?? 0) + (an?.indirectExp ?? 0),
      sub: undefined,
      trend: null,
    },
  ];

  // ── Balance Sheet metric strip ───────────────────────────────────────────────
  const bsMetrics: PageMetric[] = [
    { id: "assets", label: "Total Assets", value: an?.totalAssets ?? 0 },
    { id: "currassets", label: "Current Assets", value: an?.currentAssets ?? 0 },
    { id: "liab", label: "Total Liabilities", value: an?.totalLiab ?? 0 },
    { id: "capital", label: "Capital & Reserves", value: an?.capital ?? 0 },
    { id: "wc", label: "Working Capital", value: (an?.currentAssets ?? 0) - (an?.currentLiab ?? 0) },
  ];

  // ── Ratios ───────────────────────────────────────────────────────────────────
  const currentRatio = an?.currentRatio ?? 0;
  const debtEquity = an?.debtEquity ?? 0;
  const roe = an?.roe ?? 0;
  const netMargin = an?.netMargin ?? 0;
  const hasBS = an?.hasBalanceSheet;

  const ratioCards = [
    {
      name: "Current Ratio",
      value: currentRatio,
      unit: "×",
      target: "≥ 2.0×",
      status: !hasBS ? "none" : currentRatio >= 2 ? "good" : currentRatio >= 1.2 ? "warn" : "danger",
      fill: hasBS ? Math.min((currentRatio / 3) * 100, 100) : 0,
    },
    {
      name: "Debt / Equity",
      value: debtEquity,
      unit: "×",
      target: "< 0.5×",
      status: !hasBS ? "none" : debtEquity <= 0.5 ? "good" : debtEquity <= 1 ? "warn" : "danger",
      fill: hasBS ? Math.max(0, 100 - (debtEquity / 1.5) * 100) : 0,
    },
    {
      name: "ROE",
      value: roe,
      unit: "%",
      target: "≥ 15%",
      status: !an?.hasData ? "none" : roe >= 15 ? "good" : roe >= 8 ? "warn" : "danger",
      fill: an?.hasData ? Math.min((roe / 25) * 100, 100) : 0,
    },
    {
      name: "Net Margin",
      value: netMargin,
      unit: "%",
      target: "≥ 10%",
      status: !an?.hasData ? "none" : netMargin >= 10 ? "good" : netMargin >= 5 ? "warn" : "danger",
      fill: an?.hasData ? Math.min((netMargin / 20) * 100, 100) : 0,
    },
  ] satisfies { name: string; value: number; unit: string; target: string; status: "good" | "warn" | "danger" | "none"; fill: number }[];

  const activeMetrics = activeSegment === "P&L" ? plMetrics : activeSegment === "Balance Sheet" ? bsMetrics : [];

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      {/* Page header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
        className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-6"
      >
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {companyName ?? "All companies"} · Derived from ledger closing balances
          </p>
        </div>
        <button className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors self-start sm:self-auto">
          FY 2024–25
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </motion.div>

      {/* Segment control */}
      <motion.div
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, delay: 0.05 }}
        className="flex gap-1 p-1 bg-muted rounded-xl w-fit mb-6"
      >
        {segmentTabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveSegment(tab)}
            className={`relative px-4 py-1.5 text-xs font-medium rounded-lg transition-all duration-150 ${
              activeSegment === tab
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab}
          </button>
        ))}
      </motion.div>

      <AnimatePresence mode="wait">
        <motion.div key={activeSegment} variants={container} initial="hidden" animate="show" exit={{ opacity: 0 }}>

          {/* Metric strip */}
          {activeMetrics.length > 0 && (
            <motion.div variants={item} className="bg-card border border-border rounded-xl overflow-hidden mb-4">
              <div className="flex overflow-x-auto divide-x divide-border">
                {activeMetrics.map((metric) => {
                  const hasTrend = metric.trend != null;
                  const isPositive = metric.trend === 1 || (!hasTrend && metric.value >= 0);
                  const isNegativeValue = metric.value < 0;
                  return (
                    <div key={metric.id} className="flex flex-col gap-1 px-4 py-3 shrink-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                        {metric.label}
                      </span>
                      <span className={`num text-base font-bold tracking-tight leading-none ${isNegativeValue ? "text-[color:var(--danger)]" : "text-foreground"}`}>
                        {isLoading ? "…" : formatCurrency(metric.value, true)}
                      </span>
                      {metric.sub != null && (
                        <span className="text-[10px] text-muted-foreground">{metric.sub}</span>
                      )}
                      {hasTrend && (
                        <div className="flex items-center gap-1">
                          {isPositive
                            ? <TrendingUp className="h-3 w-3 text-[color:var(--success)]" />
                            : <TrendingDown className="h-3 w-3 text-[color:var(--danger)]" />}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ── P&L tab ──────────────────────────────────────────────────────── */}
          {activeSegment === "P&L" && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                {/* Revenue vs Expenses chart */}
                <motion.div variants={item} className="lg:col-span-2 bg-card border border-border rounded-xl p-4">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Revenue vs Expenses</p>
                      <p className="text-xs text-muted-foreground mt-0.5">12-month trend</p>
                    </div>
                  </div>
                  {monthlyRevenue.length > 0 ? (
                    <div className="h-[220px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={monthlyRevenue} margin={{ top: 0, right: 0, left: -20, bottom: 0 }} barSize={7} barGap={2}>
                          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                          <XAxis dataKey="month" axisLine={false} tickLine={false} style={{ fontSize: 10 }} />
                          <YAxis axisLine={false} tickLine={false} style={{ fontSize: 10 }} tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`} />
                          <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
                          <Legend wrapperStyle={{ fontSize: 10, paddingTop: 8 }} iconType="circle" iconSize={8} />
                          <Bar dataKey="revenue" name="Revenue" fill="var(--chart-1)" fillOpacity={0.9} radius={[2, 2, 0, 0]} />
                          <Bar dataKey="expenses" name="Expenses" fill="var(--chart-4)" fillOpacity={0.7} radius={[2, 2, 0, 0]} />
                          <Bar dataKey="profit" name="Profit" fill="var(--chart-2)" fillOpacity={0.9} radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptyChart message="No monthly revenue data" />
                  )}
                </motion.div>

                {/* Expense breakdown */}
                <motion.div variants={item} className="bg-card border border-border rounded-xl p-4">
                  <p className="text-sm font-semibold text-foreground mb-1">Expense Breakdown</p>
                  {an?.expBreakdown && an.expBreakdown.length > 0 ? (
                    <>
                      <p className="text-xs text-muted-foreground mb-4">
                        Total: {formatCurrency((an.cogs ?? 0) + (an.indirectExp ?? 0), true)}
                      </p>
                      {/* Stacked bar */}
                      <div className="h-3 rounded-full overflow-hidden flex mb-4">
                        {an.expBreakdown.map((exp, i) => {
                          const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"];
                          return (
                            <div
                              key={exp.name}
                              style={{ width: `${exp.pct}%`, backgroundColor: colors[i % colors.length] }}
                              className="transition-all"
                            />
                          );
                        })}
                      </div>
                      <div className="space-y-3">
                        {an.expBreakdown.map((exp, i) => {
                          const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"];
                          const color = colors[i % colors.length];
                          return (
                            <div key={exp.name}>
                              <div className="flex items-center justify-between mb-1">
                                <div className="flex items-center gap-2">
                                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                                  <span className="text-xs font-medium text-foreground">{exp.name}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="num text-xs text-muted-foreground">{formatCurrency(exp.amount, true)}</span>
                                  <span className="num text-xs font-semibold text-foreground w-8 text-right">{exp.pct}%</span>
                                </div>
                              </div>
                              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                                <div className="h-full rounded-full transition-all" style={{ width: `${exp.pct}%`, backgroundColor: color }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                      <BarChart3 className="h-6 w-6 text-muted-foreground/30" />
                      <p className="text-xs text-muted-foreground">No expense data</p>
                      <p className="text-[10px] text-muted-foreground/60">Needs voucher sync</p>
                    </div>
                  )}
                </motion.div>
              </div>
            </>
          )}

          {/* ── Balance Sheet tab ─────────────────────────────────────────────── */}
          {activeSegment === "Balance Sheet" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
              {/* Assets */}
              <motion.div variants={item} className="bg-card border border-border rounded-xl p-4">
                <p className="text-sm font-semibold text-foreground mb-1">Assets</p>
                <p className="text-xs text-muted-foreground mb-4">
                  Total: {isLoading ? "…" : formatCurrency(an?.totalAssets ?? 0, true)}
                </p>
                {an?.hasBalanceSheet ? (
                  <div className="space-y-3">
                    {[
                      { label: "Current Assets", value: an.currentAssets, color: "var(--chart-1)" },
                      { label: "Fixed Assets", value: an.fixedAssets, color: "var(--chart-2)" },
                      { label: "Investments", value: an.investments, color: "var(--chart-3)" },
                    ].map((row) => {
                      const pct = an.totalAssets > 0 ? (row.value / an.totalAssets) * 100 : 0;
                      return (
                        <div key={row.label}>
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                              <span className="text-xs font-medium text-foreground">{row.label}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="num text-xs text-muted-foreground">{formatCurrency(row.value, true)}</span>
                              <span className="num text-xs font-semibold text-foreground w-8 text-right">{Math.round(pct)}%</span>
                            </div>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: row.color }} />
                          </div>
                        </div>
                      );
                    })}
                    {/* Sub-breakdown of current assets */}
                    <div className="pt-3 border-t border-border space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Current Asset Detail</p>
                      {[
                        { label: "Receivables (Debtors)", value: an.receivables },
                        { label: "Bank & Cash", value: an.bankBalance },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{row.label}</span>
                          <span className="num font-semibold text-foreground">{formatCurrency(row.value, true)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                    <BarChart3 className="h-6 w-6 text-muted-foreground/30" />
                    <p className="text-xs text-muted-foreground">No balance sheet data</p>
                  </div>
                )}
              </motion.div>

              {/* Liabilities & Capital */}
              <motion.div variants={item} className="bg-card border border-border rounded-xl p-4">
                <p className="text-sm font-semibold text-foreground mb-1">Liabilities & Capital</p>
                <p className="text-xs text-muted-foreground mb-4">
                  Total: {isLoading ? "…" : formatCurrency((an?.totalLiab ?? 0) + (an?.capital ?? 0), true)}
                </p>
                {an?.hasBalanceSheet ? (
                  <div className="space-y-3">
                    {[
                      { label: "Current Liabilities", value: an.currentLiab, color: "var(--chart-4)" },
                      { label: "Long-term Loans", value: an.longTermLoans, color: "var(--chart-5)" },
                      { label: "Capital & Reserves", value: an.capital, color: "var(--chart-2)" },
                    ].map((row) => {
                      const total = an.totalLiab + an.capital;
                      const pct = total > 0 ? (row.value / total) * 100 : 0;
                      return (
                        <div key={row.label}>
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                              <span className="text-xs font-medium text-foreground">{row.label}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="num text-xs text-muted-foreground">{formatCurrency(row.value, true)}</span>
                              <span className="num text-xs font-semibold text-foreground w-8 text-right">{Math.round(pct)}%</span>
                            </div>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: row.color }} />
                          </div>
                        </div>
                      );
                    })}
                    {/* Sub-breakdown */}
                    <div className="pt-3 border-t border-border space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Current Liability Detail</p>
                      {[
                        { label: "Payables (Creditors)", value: an.payables },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{row.label}</span>
                          <span className="num font-semibold text-foreground">{formatCurrency(row.value, true)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                    <BarChart3 className="h-6 w-6 text-muted-foreground/30" />
                    <p className="text-xs text-muted-foreground">No balance sheet data</p>
                  </div>
                )}
              </motion.div>
            </div>
          )}

          {/* ── Ratios tab ────────────────────────────────────────────────────── */}
          {activeSegment === "Ratios" && (
            <motion.div variants={item}>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-foreground">Financial Ratios</p>
                <span className="text-xs text-muted-foreground">
                  {an?.hasBalanceSheet ? "Computed from ledger balances" : "No data yet"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {ratioCards.map((ratio) => (
                  <RatioCard key={ratio.name} {...ratio} />
                ))}
              </div>
              {!an?.hasData && an?.hasBalanceSheet && (
                <p className="mt-4 text-xs text-muted-foreground text-center">
                  ROE and Net Margin will populate once voucher data is synced from Tally.
                  Current Ratio and Debt/Equity are computed from live ledger balances.
                </p>
              )}
            </motion.div>
          )}

        </motion.div>
      </AnimatePresence>
    </div>
  );
}
