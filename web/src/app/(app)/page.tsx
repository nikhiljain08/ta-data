"use client";

import Link from "next/link";
import { ArrowRight, Calendar, Clock } from "lucide-react";
import { useAgentState } from "@/components/agent-panel";
import { CashPanel } from "@/components/dashboard/cash-panel";
import { CollectPanel } from "@/components/dashboard/collect-panel";
import { LatestVouchers } from "@/components/dashboard/latest-vouchers";
import { MarginMonths, MarginTile } from "@/components/dashboard/margin-tiles";
import { OwedPanel } from "@/components/dashboard/owed-panel";
import { SmallTiles } from "@/components/dashboard/small-tiles";
import { SyncPanel } from "@/components/dashboard/sync-panel";
import { TrendPanel } from "@/components/dashboard/trend-panel";
import { KpiGroupBlock } from "@/components/kpi-group-block";
import { useShellState } from "@/components/shell-status";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { CardGridSkeleton } from "@/components/ui/table-skeleton";
import { useAnalyticsReport, useDashboard, useKpiGroups, useSyncHealth } from "@/hooks/use-tally-data";
import { booksChecks, trendMonths } from "@/lib/dashboard";
import { formatAgo, formatTallyDate } from "@/lib/format/date";
import type { CurrencyGroup, KpiValues } from "@/lib/kpi-types";

function Bento({ group, totals }: { group: CurrencyGroup; totals: KpiValues }) {
  const { currency, stockSynced } = group;
  const { data: dash, isError: dashError } = useDashboard();
  const { data: report, isError: reportError } = useAnalyticsReport();
  const { data: health } = useSyncHealth();
  const { data: agent } = useAgentState();
  const { state, lastSyncAt } = useShellState();
  const trend = report?.groups.find((g) => g.currency === currency);
  const months = report && (trend ? trendMonths(trend.previousMonths, trend.months) : []);
  const failing = health?.companies.some((c) => c.status === "failing");
  const checks = booksChecks({ lastSyncAt, failing, pinSet: agent?.pinSet, totals, currency, stockSynced });

  return (
    <div className="@container space-y-4">
      <div className="grid gap-4 @[760px]:grid-cols-2 @[1200px]:grid-cols-[minmax(0,1fr)_minmax(0,2.05fr)_minmax(0,1fr)]">
        <div className="grid @[760px]:@max-[1200px]:order-1"><CashPanel order={0} totals={totals} currency={currency} /></div>
        <TrendPanel order={1} months={months} failed={reportError} currency={currency} className="@[760px]:@max-[1200px]:col-span-2" />
        <div className="grid @[760px]:@max-[1200px]:order-2"><OwedPanel order={2} customers={dash?.topCustomers} failed={dashError} checks={checks} /></div>
      </div>
      <div className="grid gap-4 @[760px]:grid-cols-2 @[1200px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1.7fr)_minmax(0,1.05fr)]">
        <SyncPanel order={3} state={state} failing={failing} lastSyncAt={lastSyncAt} vouchers={dash?.entityCounts.vouchers} />
        <div className="flex min-w-0 flex-col gap-4">
          <CollectPanel order={4} top={dash?.topCustomers[0]} receivable={totals.receivable} />
          <div className="flex flex-1 flex-wrap gap-4">
            <MarginTile order={5} totals={totals} currency={currency} className="flex-[1_1_230px]" />
            <MarginMonths order={6} months={months} currency={currency} className="flex-[1.3_1_220px]" />
          </div>
        </div>
        <div className="grid @[760px]:@max-[1200px]:col-span-2"><SmallTiles order={7} totals={totals} currency={currency} stockSynced={stockSynced} suppliers={dash?.topSuppliers} /></div>
      </div>
      <LatestVouchers order={9} canImport={agent?.remote !== true} />
    </div>
  );
}

const fact = "flex h-11 items-center gap-2.5 rounded-full bg-card px-4 text-sm font-semibold [&_svg]:size-[18px]";

export default function DashboardPage() {
  const { data: kpi, isLoading, isError, refetch } = useKpiGroups();
  const { lastSyncAt } = useShellState();
  const only = kpi?.groups.length === 1 ? kpi.groups[0]! : null;

  return (
    <div className="min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <PageHeader
        title="Dashboard"
        actions={kpi && (
          <>
            <span className={fact}><Calendar aria-hidden />{formatTallyDate(kpi.fy.start)} to {formatTallyDate(kpi.fy.end)}</span>
            {lastSyncAt && <span className={fact}><Clock aria-hidden />Synced {formatAgo(lastSyncAt)}</span>}
            <Link href="/analytics" className="group flex h-11 items-center gap-3.5 rounded-full bg-ink pl-5 pr-1.5 text-sm font-bold text-ink-foreground">
              Analytics
              <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-ink-foreground text-ink"><ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          </>
        )}
      />
      {isLoading && <CardGridSkeleton />}
      {isError && !kpi && <StateBlock kind="error" title="The figures could not be read" hint="Is TallySync running? Check it, then try again." action={<Button variant="outline" onClick={() => void refetch()}>Try again</Button>} />}
      {!isLoading && !isError && (!kpi || kpi.companies.length === 0) && <StateBlock kind="never-synced" />}
      {kpi && kpi.companies.length > 0 && (
        only?.totals ? <Bento group={only} totals={only.totals} /> : kpi.groups.map((g) => <KpiGroupBlock key={g.currency} group={g} companies={kpi.companies} heading={kpi.companies.length > 1} />)
      )}
    </div>
  );
}
