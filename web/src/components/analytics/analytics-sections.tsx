"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAxis, formatCompact } from "@/lib/format/money";
import type { AnalyticsGroup, AnalyticsResult } from "@/lib/reports/types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(yyyymm: string): string {
  const m = Number.parseInt(yyyymm.slice(4, 6), 10);
  return `${MONTHS[m - 1] ?? yyyymm.slice(4, 6)} ${yyyymm.slice(0, 4)}`;
}

interface Point {
  label: string;
  salesText: string;
  purchasesText: string;
  marginText: string;
  /** For plotting only: the displayed figures are the strings above. */
  sales: number;
  purchases: number;
  margin: number;
}

export function chartData(g: AnalyticsGroup): Point[] {
  return g.months.map((m) => ({
    label: monthLabel(m.month),
    salesText: m.sales, purchasesText: m.purchases, marginText: m.margin,
    sales: Number(m.sales), purchases: Number(m.purchases), margin: Number(m.margin),
  }));
}

function ChartTip({ currency, active, payload }: { currency: string; active?: boolean; payload?: { payload: Point }[] }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="min-w-[160px] rounded-lg border border-border bg-card px-3 py-2.5 text-xs shadow-xl">
      <p className="mb-2 font-semibold text-foreground">{p.label}</p>
      {([["Sales", p.salesText], ["Purchases", p.purchasesText], ["Margin", p.marginText]] as const).map(([name, v]) => (
        <div key={name} className="mb-1 flex items-center justify-between gap-3 last:mb-0">
          <span className="text-muted-foreground">{name}</span>
          <span className="num font-semibold text-foreground">{formatCompact(v, currency)}</span>
        </div>
      ))}
    </div>
  );
}

function RatioCard({ label, value, basis }: { label: string; value: string | null; basis: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="num text-2xl font-bold tracking-tight text-foreground">{value === null ? "—" : `${value}%`}</p>
      <p className="text-[11px] text-muted-foreground">{value === null ? "Not available: nothing to divide by." : basis}</p>
    </div>
  );
}

function Section({ g, fy, many }: { g: AnalyticsGroup; fy: string; many: boolean }) {
  const data = chartData(g);
  return (
    <section aria-label={`Analytics (${g.currency})`} className="space-y-4">
      {many && <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.currency}</h2>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <RatioCard label="Gross margin" value={g.ratios.grossMarginPct} basis="Gross profit as a share of sales, this financial year." />
        <RatioCard label="Net margin" value={g.ratios.netMarginPct} basis="Net profit as a share of sales, this financial year." />
        <RatioCard label="Receivable of sales" value={g.ratios.receivableOfSalesPct} basis="Sundry debtors owing now as a share of the year's sales." />
        <RatioCard label="Payable of purchases" value={g.ratios.payableOfPurchasesPct} basis="Sundry creditors owed now as a share of the year's purchases." />
      </div>
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold text-foreground">Sales, purchases and margin by month</p>
        <p className="mb-4 mt-0.5 text-xs text-muted-foreground">{fy} · {g.currency}</p>
        {data.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">No sales or purchases this financial year.</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 0, right: 0, left: 0, bottom: 0 }} barSize={9} barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} style={{ fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} style={{ fontSize: 10 }} width={72} tickFormatter={(v: number) => formatAxis(v, g.currency)} />
                <Tooltip content={<ChartTip currency={g.currency} />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
                <Legend wrapperStyle={{ fontSize: 10, paddingTop: 8 }} iconType="circle" iconSize={8} />
                <Bar dataKey="sales" name="Sales" fill="var(--chart-1)" radius={[2, 2, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="var(--chart-4)" fillOpacity={0.8} radius={[2, 2, 0, 0]} />
                <Bar dataKey="margin" name="Margin" fill="var(--chart-2)" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}

export function AnalyticsSections({ result }: { result: AnalyticsResult }) {
  const many = result.groups.length > 1;
  return (
    <div className="space-y-6">
      {result.groups.map((g) => <Section key={g.currency} g={g} fy={result.fy.label} many={many} />)}
      <div className="flex flex-wrap gap-3 text-sm">
        <Link href="/reports/profit-loss" className="text-primary hover:underline">Profit and loss</Link>
        <Link href="/reports/balance-sheet" className="text-primary hover:underline">Balance sheet</Link>
      </div>
      <p className="text-xs text-muted-foreground">
        Worked out by the agent from synced vouchers and ledger balances. Closing stock is not synced, so margins can differ from Tally&apos;s. Amounts of different currencies are never added.
      </p>
    </div>
  );
}
