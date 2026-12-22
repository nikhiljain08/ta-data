"use client";

import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiGroupBlock } from "@/components/kpi-group-block";
import { useShellState } from "@/components/shell-status";
import { Button } from "@/components/ui/button";
import { Freshness } from "@/components/ui/freshness";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { CardGridSkeleton } from "@/components/ui/table-skeleton";
import { AmountCell } from "@/components/data-list";
import type { PartyBalance } from "@/lib/domain-types";
import { useDashboard, useKpiGroups, useMonthlyRevenue, useSyncHealth } from "@/hooks/use-tally-data";
import { needsAttention } from "@/lib/needs-attention";
import { formatCompact } from "@/lib/format/money";
import { cn } from "@/lib/utils";


function PartyList({ title, rows, failed, href }: { title: string; rows: PartyBalance[] | undefined; failed: boolean; href: string }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
        <Link href={href} className="text-xs text-primary hover:underline">See all</Link>
      </div>
      {rows === undefined ? (
        <p className="py-4 text-center text-xs text-muted-foreground">{failed ? "This list could not be read" : "Loading"}</p>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">Nothing outstanding</p>
      ) : (
        rows.map((r) => (
          <div key={r.id} className="flex items-center justify-between border-b border-border/50 py-2 text-xs last:border-0">
            <Link href={`/ledger/${r.id}`} className="truncate pr-3 text-foreground hover:text-primary">{r.name}</Link>
            {r.currency === "INR" ? <Money value={r.balance} mode="compact" /> : <AmountCell value={r.balance} currency={r.currency} />}
          </div>
        ))
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { data: kpi, isLoading, isError, refetch } = useKpiGroups();
  const reduced = useReducedMotion() === true;
  const { data: health } = useSyncHealth();
  const { data: months, isError: monthsError } = useMonthlyRevenue();
  const { data: dash, isError: dashError } = useDashboard();
  const { state, lastSyncAt } = useShellState();

  const attention = kpi ? needsAttention({ companies: kpi.companies, health: health ?? null }) : [];
  const singleCurrency = (kpi?.groups.length ?? 0) <= 1;
  const empty = !isLoading && !isError && (!kpi || kpi.companies.length === 0);

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader
        title="Dashboard"
        subtitle={kpi ? kpi.fy.label : undefined}
        freshness={<Freshness lastSyncAt={lastSyncAt} syncing={state === "syncing"} />}
      />

      {isLoading && <CardGridSkeleton />}
      {isError && !kpi && (
        <StateBlock kind="error" title="The figures could not be read" hint="Is TallySync running? Check it, then try again." action={<Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>} />
      )}
      {empty && <StateBlock kind="never-synced" />}

      {kpi && kpi.companies.length > 0 && (
        <>
          {attention.length > 0 && (
            <section aria-label="Needs attention" className="mb-6 space-y-2">
              {attention.map((a) => (
                <Link
                  key={a.id}
                  href={a.href ?? "/sync"}
                  className={cn("flex items-center gap-2.5 rounded-lg px-4 py-2.5 text-sm hover:underline", a.level === "danger" ? "bg-danger text-danger" : "bg-warning text-warning")}
                >
                  <AlertTriangle aria-hidden className="h-4 w-4 shrink-0" />
                  {a.text}
                </Link>
              ))}
            </section>
          )}

          {kpi.groups.map((g) => (
            <KpiGroupBlock key={g.currency} group={g} companies={kpi.companies} />
          ))}

          <section className="mb-6 rounded-xl border border-border bg-card p-4">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sales and purchases by month</h2>
            {!singleCurrency ? (
              <StateBlock kind="empty" title="One currency at a time" hint="Pick a single company to see the monthly chart." />
            ) : monthsError && !months ? (
              <StateBlock kind="error" title="The months could not be read" />
            ) : !months ? (
              <StateBlock kind="loading" />
            ) : months.length === 0 ? (
              <StateBlock kind="empty" title="No vouchers yet" hint="Months appear after the first sync brings in vouchers." />
            ) : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={months} margin={{ top: 0, right: 0, left: 0, bottom: 0 }} barGap={2}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                    <YAxis width={64} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} tickFormatter={(v: number) => formatCompact(String(Math.round(v))).replace("₹", "").replace(" crore", " Cr").replace(" lakh", " L")} />
                    <Tooltip formatter={(v) => formatCompact(String(Math.round(Number(v))))} cursor={{ fill: "var(--muted)", opacity: 0.5 }} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                    <Bar isAnimationActive={!reduced} dataKey="revenue" name="Sales" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                    <Bar isAnimationActive={!reduced} dataKey="expenses" name="Purchases" fill="var(--chart-3)" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {singleCurrency && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <PartyList title="Top customers by balance" rows={dash?.topCustomers} failed={dashError} href="/reports/outstanding" />
              <PartyList title="Top suppliers by balance" rows={dash?.topSuppliers} failed={dashError} href="/reports/outstanding?side=payable" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
