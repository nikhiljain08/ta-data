"use client";

import { useState } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Money } from "@/components/ui/money";
import { formatAxis, formatCompact } from "@/lib/format/money";
import type { AnalyticsCompare, AnalyticsGroup, AnalyticsMonth, AnalyticsResult, AnalyticsTop } from "@/lib/reports/types";
import { cn } from "@/lib/utils";

/** The financial year's own order. */
const MONTHS = [["04", "Apr"], ["05", "May"], ["06", "Jun"], ["07", "Jul"], ["08", "Aug"], ["09", "Sep"], ["10", "Oct"], ["11", "Nov"], ["12", "Dec"], ["01", "Jan"], ["02", "Feb"], ["03", "Mar"]] as const;
type Measure = "sales" | "purchases";

export interface Point {
  label: string;
  currentText: string | null;
  previousText: string | null;
  /** For plotting only: the displayed figures are the strings above. */
  current: number | null;
  previous: number | null;
}

/** Twelve months side by side with the year before. A month with nothing is empty, not zero. */
export function chartData(g: AnalyticsGroup, measure: Measure): Point[] {
  const byMonth = (rows: AnalyticsMonth[]) => new Map(rows.map((m) => [m.month.slice(4), m[measure]]));
  const now = byMonth(g.months);
  const before = byMonth(g.previousMonths);
  const plot = (v: string | undefined) => (v === undefined ? null : Number(v));
  return MONTHS.map(([m, label]) => ({
    label, currentText: now.get(m) ?? null, previousText: before.get(m) ?? null, current: plot(now.get(m)), previous: plot(before.get(m)),
  }));
}

function ChartTip({ currency, names, active, payload }: { currency: string; names: [string, string]; active?: boolean; payload?: { payload: Point }[] }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="min-w-[170px] rounded-lg border border-border bg-popover px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-2 font-semibold text-foreground">{p.label}</p>
      {([[names[0], p.currentText], [names[1], p.previousText]] as const).map(([name, v]) => (
        <div key={name} className="mb-1 flex items-center justify-between gap-3 last:mb-0">
          <span className="text-muted-foreground">{name}</span>
          <span className="num font-semibold text-foreground">{v === null ? "None" : formatCompact(v, currency)}</span>
        </div>
      ))}
    </div>
  );
}

/** Up or down against last year. For purchases neither way is good or bad, so the colour stays neutral. */
export function Change({ pct, neutral = false }: { pct: string | null; neutral?: boolean }) {
  if (pct === null) return <span className="text-xs text-muted-foreground">Nothing last year to compare with</span>;
  const down = pct.startsWith("-");
  const flat = pct === "0.0";
  const Icon = down ? ArrowDown : ArrowUp;
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-medium", neutral || flat ? "text-foreground" : down ? "text-danger" : "text-success")}>
      {!flat && <Icon aria-hidden className="h-3.5 w-3.5" />}
      {flat ? "Same as last year" : `${pct.replace("-", "")}% ${down ? "less" : "more"} than last year`}
    </span>
  );
}

function Trend({ g, fy, previousFy }: { g: AnalyticsGroup; fy: string; previousFy: string }) {
  const [measure, setMeasure] = useState<Measure>("sales");
  const reduced = useReducedMotion() === true;
  const c: AnalyticsCompare = g[measure];
  const data = chartData(g, measure);
  const empty = data.every((d) => d.current === null && d.previous === null);
  return (
    <section aria-label="This year against last year" className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div role="group" aria-label="What to compare" className="inline-flex rounded-md border border-border p-0.5">
            {(["sales", "purchases"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={measure === m} onClick={() => setMeasure(m)} className={cn("h-7 rounded px-3 text-xs font-medium", measure === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {m === "sales" ? "Sales" : "Purchases"}
              </button>
            ))}
          </div>
          <p className="figure mt-3 text-3xl font-semibold leading-tight tracking-tight text-foreground"><Money value={c.current} mode="compact" currency={g.currency} /></p>
          <p className="mt-1"><Change pct={c.changePct} neutral={measure === "purchases"} /></p>
        </div>
        <p className="figure text-right text-xs text-muted-foreground">
          Same days last year
          <span className="mt-0.5 block text-base font-semibold text-foreground"><Money value={c.previous} mode="compact" currency={g.currency} /></span>
        </p>
      </div>
      {empty ? (
        <p className="py-10 text-center text-xs text-muted-foreground">No {measure} in this year or the last.</p>
      ) : (
        <div className="mt-4 h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 0, right: 0, left: 0, bottom: 0 }} barGap={2} barSize={16}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={60} tickFormatter={(v: number) => formatAxis(v, g.currency)} />
              <Tooltip content={<ChartTip currency={g.currency} names={[fy, previousFy]} />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
              <Legend itemSorter={null} verticalAlign="top" align="right" iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
              <Bar isAnimationActive={!reduced} dataKey="previous" name={previousFy} fill="var(--muted-foreground)" fillOpacity={0.55} radius={[3, 3, 0, 0]} />
              <Bar isAnimationActive={!reduced} dataKey="current" name={fy} fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function TopList({ title, note, rows, currency, base, showCompany }: { title: string; note: string; rows: AnalyticsTop[]; currency: string; base: string; showCompany: boolean }) {
  // Bar length only: the figures are the strings.
  const longest = Math.max(...rows.map((r) => Number(r.sales)), 1);
  return (
    <section aria-label={title} className="rounded-xl border border-border bg-card p-5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">None this financial year.</p>
      ) : (
        <ol className="mt-4 space-y-3.5">
          {rows.map((r) => (
            <li key={`${r.companyId}-${r.name}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  {r.id === null ? <span className="text-foreground">{r.name}</span> : <Link href={`${base}/${r.id}`} className="text-foreground hover:text-primary hover:underline">{r.name}</Link>}
                  {showCompany && <span className="ml-2 text-xs text-muted-foreground">{r.companyName}</span>}
                </span>
                <span className="figure shrink-0 font-medium text-foreground"><Money value={r.sales} mode="compact" currency={currency} /></span>
              </div>
              <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.max(1, (Number(r.sales) / longest) * 100)}%` }} /></div>
              <p className="figure mt-1 flex justify-between gap-3 text-xs text-muted-foreground">
                <span>{r.sharePct === null ? "" : `${r.sharePct}% of sales`}</span>
                <span>{/[1-9]/.test(r.previous) ? <>Last year <Money value={r.previous} mode="compact" currency={currency} /></> : "New this year"}</span>
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Ratio({ label, value, basis }: { label: string; value: string | null; basis: string }) {
  return (
    <div className="bg-card px-5 py-3.5">
      <dt className="text-xs font-medium text-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">{value === null ? "—" : `${value}%`}</dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{value === null ? "Not available: nothing to divide by" : basis}</dd>
    </div>
  );
}

function Section({ g, result, many, showCompany }: { g: AnalyticsGroup; result: AnalyticsResult; many: boolean; showCompany: boolean }) {
  return (
    <section aria-label={`Analytics (${g.currency})`} className="space-y-4">
      {many && <h2 className="text-sm font-semibold text-foreground">{g.currency}</h2>}
      <Trend g={g} fy={result.fy.label} previousFy={result.previousFy.label} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <TopList title="Biggest customers" note="By sales this year, less returns" rows={g.topCustomers} currency={g.currency} base="/ledger" showCompany={showCompany} />
        <TopList title="Best selling items" note="By value of the stock lines on sales, before tax" rows={g.topItems} currency={g.currency} base="/stock-item" showCompany={showCompany} />
      </div>
      <dl aria-label="Ratios" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
        <Ratio label="Gross margin" value={g.ratios.grossMarginPct} basis="Gross profit out of sales" />
        <Ratio label="Net margin" value={g.ratios.netMarginPct} basis="Net profit out of sales" />
        <Ratio label="Still to collect" value={g.ratios.receivableOfSalesPct} basis="Receivable now against this year's sales" />
        <Ratio label="Still to pay" value={g.ratios.payableOfPurchasesPct} basis="Payable now against this year's purchases" />
      </dl>
    </section>
  );
}

export function AnalyticsSections({ result, showCompany = false }: { result: AnalyticsResult; showCompany?: boolean }) {
  const many = result.groups.length > 1;
  return (
    <div className="space-y-6">
      {result.groups.map((g) => <Section key={g.currency} g={g} result={result} many={many} showCompany={showCompany} />)}
      <p className="text-xs text-muted-foreground">
        {result.groups.every((g) => g.stockIncluded) ? "Margins count opening and closing stock." : "Margins leave out opening and closing stock where Tally's stock value is not available, so they can differ from Tally's."} See the full <Link href="/reports/profit-loss" className="text-primary hover:underline">profit and loss</Link> and <Link href="/reports/balance-sheet" className="text-primary hover:underline">balance sheet</Link>.
      </p>
    </div>
  );
}
