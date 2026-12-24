"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArcMeter } from "@/components/charts/arc-meter";
import { CountUpMoney } from "@/components/ui/count-up";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { Segmented } from "@/components/ui/segmented";
import { formatAxis, formatCompact } from "@/lib/format/money";
import type { AnalyticsCompare, AnalyticsGroup, AnalyticsMonth, AnalyticsResult, AnalyticsTop } from "@/lib/reports/types";
import { cn } from "@/lib/utils";

/** The financial year's own order. */
const MONTHS = [["04", "Apr"], ["05", "May"], ["06", "Jun"], ["07", "Jul"], ["08", "Aug"], ["09", "Sep"], ["10", "Oct"], ["11", "Nov"], ["12", "Dec"], ["01", "Jan"], ["02", "Feb"], ["03", "Mar"]] as const;
type Measure = "sales" | "purchases";
const MEASURES = [{ key: "sales", label: "Sales" }, { key: "purchases", label: "Purchases" }] as const;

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
    <div className="min-w-[180px] rounded-2xl bg-ink px-4 py-3 text-xs text-ink-foreground shadow-lg">
      <p className="mb-2 text-sm font-bold">{p.label}</p>
      {([[names[0], p.currentText], [names[1], p.previousText]] as const).map(([name, v]) => (
        <div key={name} className="mb-1 flex items-center justify-between gap-4 last:mb-0">
          <span>{name}</span>
          <span className="num font-bold">{v === null ? "None" : formatCompact(v, currency)}</span>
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
  const Icon = down ? ArrowDownRight : ArrowUpRight;
  return (
    <Pill tone={flat ? "quiet" : neutral ? "iris" : down ? "danger" : "success"}>
      {!flat && <Icon aria-hidden className="size-3.5" />}
      {flat ? "Same as last year" : `${pct.replace("-", "")}% ${down ? "less" : "more"} than last year`}
    </Pill>
  );
}

const AXIS = { axisLine: false, tickLine: false, tick: { fontSize: 12, fill: "var(--muted-foreground)" } } as const;

function LegendDot({ className, children }: { className: string; children: string }) {
  return <span className="flex items-center gap-1.5"><span aria-hidden className={cn("size-2.5 rounded-full", className)} />{children}</span>;
}

function Trend({ g, fy, previousFy, className }: { g: AnalyticsGroup; fy: string; previousFy: string; className?: string }) {
  const [measure, setMeasure] = useState<Measure>("sales");
  const reduced = useReducedMotion() === true;
  const c: AnalyticsCompare = g[measure];
  const data = chartData(g, measure);
  const empty = data.every((d) => d.current === null && d.previous === null);
  const name = MEASURES.find((m) => m.key === measure)!.label;
  return (
    <Panel order={0} label="This year against last year" className={cn("flex flex-col", className)}>
      <PanelHeader title="This year against last year" />
      <div className="mt-4 flex flex-wrap items-start gap-x-10 gap-y-4">
        <div>
          <p className="figure flex flex-wrap items-center gap-x-3 gap-y-1.5 text-3xl font-extrabold leading-none tracking-tight">
            <CountUpMoney value={c.current} currency={g.currency} />
            <span className="flex text-base font-normal tracking-normal"><Change pct={c.changePct} neutral={measure === "purchases"} /></span>
          </p>
          <p className="mt-1.5 text-[13px] text-muted-foreground">{name} in {fy} so far</p>
        </div>
        <div>
          <p className="figure text-3xl font-extrabold leading-none tracking-tight"><Money value={c.previous} mode="compact" currency={g.currency} /></p>
          <p className="mt-1.5 text-[13px] text-muted-foreground">Same days last year</p>
        </div>
      </div>
      {empty ? (
        <p className="my-auto py-16 text-center text-sm text-muted-foreground">No {measure} in this year or the last.</p>
      ) : (
        <div className="mt-5 min-h-[250px] flex-1">
          <ResponsiveContainer width="100%" height="100%" minHeight={250}>
            <BarChart data={data} margin={{ top: 6, right: 0, left: 0, bottom: 0 }} barGap={3} barCategoryGap="16%" maxBarSize={18}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
              <XAxis dataKey="label" {...AXIS} />
              <YAxis {...AXIS} width={62} tickFormatter={(v: number) => formatAxis(v, g.currency)} />
              <Tooltip content={<ChartTip currency={g.currency} names={[fy, previousFy]} />} cursor={{ fill: "var(--muted)", radius: 16 }} />
              <Bar isAnimationActive={!reduced} dataKey="previous" name={previousFy} fill="var(--bar)" radius={99} />
              <Bar isAnimationActive={!reduced} dataKey="current" name={fy} fill="var(--iris)" radius={99} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="What to compare" options={MEASURES} value={measure} onChange={setMeasure} className="-ml-1" />
        <p className="flex items-center gap-4 text-xs text-muted-foreground">
          <LegendDot className="bg-iris">{fy}</LegendDot>
          <LegendDot className="bg-bar">{previousFy}</LegendDot>
        </p>
      </div>
    </Panel>
  );
}

function TopList({ title, note, rows, currency, base, showCompany, order, wide = false }: { title: string; note: string; rows: AnalyticsTop[]; currency: string; base: string; showCompany: boolean; order: number; /** Alone in its row: the list takes two columns. */ wide?: boolean }) {
  // Bar length only: the figures are the strings.
  const longest = Math.max(...rows.map((r) => Number(r.sales)), 1);
  return (
    <Panel order={order} label={title} className="flex flex-col">
      <PanelHeader title={title} note={note} />
      {rows.length === 0 ? (
        <p className="my-auto py-8 text-center text-sm text-muted-foreground">None this financial year.</p>
      ) : (
        <ol className={cn("mt-5 grid gap-y-4", wide && "gap-x-10 lg:grid-flow-col lg:grid-cols-2")} style={wide ? { gridTemplateRows: `repeat(${Math.ceil(rows.length / 2)}, auto)` } : undefined}>
          {rows.map((r, i) => (
            <li key={`${r.companyId}-${r.name}`} className="flex items-center gap-3.5">
              <span aria-hidden className={cn("num flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold", i === 0 ? "bg-iris text-white" : "bg-surface")}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-semibold">
                    {r.id === null ? r.name : <Link href={`${base}/${r.id}`} className="hover:text-primary hover:underline">{r.name}</Link>}
                    {showCompany && <span className="ml-2 text-xs font-normal text-muted-foreground">{r.companyName}</span>}
                  </span>
                  <span className="figure shrink-0 font-extrabold"><Money value={r.sales} mode="compact" currency={currency} /></span>
                </div>
                <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                  <div className={cn("grow-right h-full rounded-full", i === 0 ? "bg-iris" : "bg-bar")} style={{ "--i": i, width: `${Math.max(1, (Number(r.sales) / longest) * 100)}%` } as CSSProperties} />
                </div>
                <p className="figure mt-1 flex justify-between gap-3 text-xs text-muted-foreground">
                  <span>{r.sharePct === null ? "" : `${r.sharePct}% of sales`}</span>
                  <span>{/[1-9]/.test(r.previous) ? <>Last year <Money value={r.previous} mode="compact" currency={currency} /></> : "New this year"}</span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Ratio({ label, value, basis, order, iris = false }: { label: string; value: string | null; basis: string; order: number; iris?: boolean }) {
  return (
    <div style={{ "--i": order } as CSSProperties} className={cn("rise flex min-w-0 flex-col rounded-3xl p-5", iris ? "bg-iris text-white shadow-[0_14px_28px_rgb(75_67_219/0.25)]" : "bg-card")}>
      <dt className="text-sm font-bold">{label}</dt>
      <dd aria-hidden className="mb-4 mt-4"><ArcMeter pct={value === null ? null : Number(value)} onIris={iris} /></dd>
      <dd className="num mt-auto text-[28px] font-extrabold leading-none tracking-tight">{value === null ? "—" : `${value}%`}</dd>
      <dd className={cn("mt-2 text-xs", iris ? "text-white/90" : "text-muted-foreground")}>{value === null ? "Not available: nothing to divide by" : basis}</dd>
    </div>
  );
}

function Section({ g, result, many, showCompany }: { g: AnalyticsGroup; result: AnalyticsResult; many: boolean; showCompany: boolean }) {
  // An empty list beside a full one would be a tall empty box.
  const alone = (g.topCustomers.length === 0) !== (g.topItems.length === 0);
  return (
    <section aria-label={`Analytics (${g.currency})`} className="space-y-4">
      {many && <h2 className="text-xl font-bold tracking-tight">{g.currency}</h2>}
      <div className="grid gap-4 xl:grid-cols-12">
        <Trend g={g} fy={result.fy.label} previousFy={result.previousFy.label} className="xl:col-span-8" />
        <dl aria-label="Ratios" className="grid grid-cols-2 gap-4 md:max-xl:grid-cols-4 xl:col-span-4">
          <Ratio order={1} iris label="Still to collect" value={g.ratios.receivableOfSalesPct} basis="Receivable now against this year's sales" />
          <Ratio order={2} label="Still to pay" value={g.ratios.payableOfPurchasesPct} basis="Payable now against this year's purchases" />
          <Ratio order={3} label="Gross margin" value={g.ratios.grossMarginPct} basis="Gross profit out of sales" />
          <Ratio order={4} label="Net margin" value={g.ratios.netMarginPct} basis="Net profit out of sales" />
        </dl>
      </div>
      <div className={cn("grid gap-4", !alone && "lg:grid-cols-2")}>
        <TopList order={5} wide={alone} title="Biggest customers" note="By sales this year, less returns" rows={g.topCustomers} currency={g.currency} base="/ledger" showCompany={showCompany} />
        <TopList order={6} wide={alone} title="Best selling items" note="By value of the stock lines on sales, before tax" rows={g.topItems} currency={g.currency} base="/stock-item" showCompany={showCompany} />
      </div>
    </section>
  );
}

const TEXT_LINK = "font-semibold text-primary hover:underline";

export function AnalyticsSections({ result, showCompany = false }: { result: AnalyticsResult; showCompany?: boolean }) {
  const many = result.groups.length > 1;
  return (
    <div className="space-y-6">
      {result.groups.map((g) => <Section key={g.currency} g={g} result={result} many={many} showCompany={showCompany} />)}
      <p className="text-xs text-muted-foreground">
        {result.groups.every((g) => g.stockIncluded) ? "Margins count opening and closing stock." : "Margins leave out opening and closing stock where Tally's stock value is not available, so they can differ from Tally's."} See the full <Link href="/reports/profit-loss" className={TEXT_LINK}>profit and loss</Link> and <Link href="/reports/balance-sheet" className={TEXT_LINK}>balance sheet</Link>.
      </p>
    </div>
  );
}
