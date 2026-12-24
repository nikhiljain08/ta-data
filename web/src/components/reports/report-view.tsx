"use client";

import { Suspense, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, CalendarDays, Download, Printer } from "lucide-react";
import { useCompanyContext } from "@/contexts/company-context";
import { useCompanies, type Company } from "@/hooks/use-tally-data";
import { useUrlPatch, useUrlState } from "@/hooks/use-url-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Freshness } from "@/components/ui/freshness";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { PILL_CONTROL, PillLabel, PillSelect } from "@/components/reports/pill-label";
import { Segmented } from "@/components/ui/segmented";
import { useShellState } from "@/components/shell-status";
import { StateBlock } from "@/components/ui/state-block";
import { OutstandingTable, Pager, RegisterTable, TrialBalanceTable } from "@/components/reports/report-tables";
import { BalanceSheetTable, ProfitLossTable } from "@/components/reports/statement-tables";
import { reportBySlug } from "@/lib/reports/catalog";
import { reportApiUrl, REPORT_PAGE_SIZE } from "@/lib/reports/params";
import { isoToTally, PERIOD_KEYS, resolvePeriod, tallyToIso, type Period, type PeriodKey } from "@/lib/reports/period";
import type { OutstandingSide, ReportKind, ReportResult } from "@/lib/reports/types";
import { cn } from "@/lib/utils";
import { pickOne } from "@/lib/url-state";

const PERIOD_LABELS: Record<PeriodKey, string> = { fy: "This financial year", "last-fy": "Last financial year", month: "This month", all: "All dates", custom: "Custom dates" };
const SIDES = [{ key: "receivable", label: "Receivable" }, { key: "payable", label: "Payable" }] as const;

const noSubscribe = () => () => {};

async function load(url: string): Promise<ReportResult> {
  const res = await fetch(`/w${url}`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Could not load the report.");
  return (await res.json()) as ReportResult;
}

export function ReportView({ slug }: { slug: ReportKind }) {
  return (
    <Suspense fallback={null}>
      <Inner slug={slug} />
    </Suspense>
  );
}

function Inner({ slug }: { slug: ReportKind }) {
  const info = reportBySlug(slug)!;
  const { companyName } = useCompanyContext();
  const { data: companies, isLoading: companiesLoading } = useCompanies();
  const [periodParam] = useUrlState("period");
  const [fromParam] = useUrlState("from");
  const [toParam] = useUrlState("to");
  const [pageParam] = useUrlState("page");
  const [sideParam] = useUrlState("side");
  const [scopeParam] = useUrlState("scope");
  const patchUrl = useUrlPatch();

  const periodKey = pickOne(periodParam, PERIOD_KEYS, "fy");
  const period = useMemo(() => resolvePeriod({ period: periodKey, from: fromParam, to: toParam }), [periodKey, fromParam, toParam]);
  const side: OutstandingSide = sideParam === "payable" ? "payable" : "receivable";
  const page = Math.max(0, Number.parseInt(pageParam, 10) || 0);
  const all = scopeParam === "all";
  const company = all ? null : companyName;

  // The shell may have read the companies before this part hydrates; the first render has to match the server's empty one.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const list: Company[] = hydrated ? (companies ?? []) : [];
  const inScope = all ? list : list.filter((c) => c.name === companyName);
  const synced = inScope.filter((c) => c.hasData === true);
  const waiting = !hydrated || companiesLoading || (!all && list.length > 0 && companyName === null);
  const url = reportApiUrl(slug, { company, period, page, side });
  const canLoad = !waiting && synced.length > 0 && !period.error;
  const q = useQuery({ queryKey: ["report", url], queryFn: () => load(url), enabled: canLoad, staleTime: 30_000, placeholderData: (prev) => prev });
  const csvUrl = `/w${reportApiUrl(slug, { company, period, side, format: "csv" })}`;
  const result = q.data;
  // A statement with no figures still shows its zeros; only the row reports have an empty state.
  const empty =
    result !== undefined &&
    (result.kind === "trial-balance" ? result.rows.length === 0 : result.kind === "profit-loss" || result.kind === "balance-sheet" ? result.statements.length === 0 : result.total === 0);
  const showCompany = all && inScope.length > 1;
  const scopeLabel = all ? "All companies" : (companyName ?? "");
  const { lastSyncAt } = useShellState();

  const setPage = (p: number) => patchUrl({ page: p === 0 ? null : String(p) });
  const setPeriod = (k: PeriodKey) => patchUrl({ period: k === "fy" ? null : k, page: null, ...(k === "custom" ? {} : { from: null, to: null }) });

  return (
    <div className="min-h-full space-y-4 px-4 pb-8 pt-4 md:pl-3 md:pr-7 print:p-0">
      <PageHeader
        kicker="Reports"
        title={info.title}
        subtitle={[scopeLabel, info.hasPeriod ? period.label : slug === "outstanding" ? (side === "receivable" ? "Receivable" : "Payable") : "Current balances"].filter(Boolean).join(", ")}
        freshness={synced.length > 0 ? <Freshness lastSyncAt={lastSyncAt} className="print:hidden" /> : undefined}
        actions={
          <span className="flex flex-wrap items-center gap-2 print:hidden">
            <a href={csvUrl} download aria-disabled={!result || empty} className={cn(buttonVariants({ variant: "outline" }), (!result || empty) && "pointer-events-none opacity-50")}>
              <Download aria-hidden /> CSV
            </a>
            <Button disabled={!result || empty} onClick={() => window.print()}>
              <Printer aria-hidden /> Print
            </Button>
          </span>
        }
      />

      <Panel order={0} label="Report settings and what is counted" className="p-4 print:hidden">
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => e.preventDefault()} aria-label="Report settings">
          <Link href="/reports" className="inline-flex h-11 items-center gap-2 rounded-full bg-surface pl-3.5 pr-5 text-sm font-semibold transition-colors hover:bg-ink hover:text-ink-foreground">
            <ArrowLeft aria-hidden className="size-4" /> All reports
          </Link>
          {list.length > 1 && (
            <PillLabel text="Companies" icon={<Building2 />}>
              <PillSelect value={all ? "all" : "one"} onChange={(e) => patchUrl({ scope: e.target.value === "all" ? "all" : null, page: null })}>
                <option value="one">{companyName ?? "Current company"}</option>
                <option value="all">All companies (one total per currency)</option>
              </PillSelect>
            </PillLabel>
          )}
          {info.hasPeriod && (
            <>
              <PillLabel text="Period" icon={<CalendarDays />}>
                <PillSelect value={periodKey} onChange={(e) => setPeriod(e.target.value as PeriodKey)}>
                  {PERIOD_KEYS.map((k) => (
                    <option key={k} value={k}>{PERIOD_LABELS[k]}</option>
                  ))}
                </PillSelect>
              </PillLabel>
              {periodKey === "custom" && (
                <>
                  <PillLabel text="From">
                    <input type="date" className={PILL_CONTROL} value={tallyToIso(fromParam)} onChange={(e) => patchUrl({ from: isoToTally(e.target.value), page: null })} />
                  </PillLabel>
                  <PillLabel text="To">
                    <input type="date" className={PILL_CONTROL} value={tallyToIso(toParam)} onChange={(e) => patchUrl({ to: isoToTally(e.target.value), page: null })} />
                  </PillLabel>
                </>
              )}
            </>
          )}
          {slug === "outstanding" && (
            <Segmented label="Receivable or payable" options={SIDES} value={side} onChange={(s) => patchUrl({ side: s === "receivable" ? null : s, page: null })} className="rounded-full bg-surface p-1" />
          )}
        </form>
        <p className="mt-3 max-w-5xl px-2 text-[13px] leading-relaxed text-muted-foreground">{info.definition}</p>
      </Panel>
      <p className="hidden text-xs text-muted-foreground print:block">
        {scopeLabel}, {info.hasPeriod ? period.label : "current balances"}, data as of the last sync, copy of Tally books
      </p>

      {period.error ? (
        <StateBlock kind="error" title="Check the dates" hint={period.error} />
      ) : waiting ? (
        <StateBlock kind="loading" />
      ) : synced.length === 0 ? (
        <StateBlock kind="never-synced" title={inScope.length === 0 ? "No company yet" : "Not synced yet"} hint="Reports need synced data. Open Tally and start a sync from Sync Center." />
      ) : q.isError && !result ? (
        <StateBlock kind="error" hint={q.error instanceof Error ? q.error.message : undefined} action={<Button size="sm" className="mt-2" onClick={() => void q.refetch()}>Try again</Button>} />
      ) : !result ? (
        <StateBlock kind="loading" />
      ) : empty ? (
        <StateBlock kind="empty" hint={info.hasPeriod ? `No vouchers in ${period.label}. Try another period.` : "Nothing to show for this company."} />
      ) : (
        <div aria-busy={q.isFetching} className={q.isFetching ? "opacity-70 transition-opacity" : "transition-opacity"}>
          {result.kind === "trial-balance" && <TrialBalanceTable result={result} showCompany={showCompany} />}
          {result.kind === "profit-loss" && <ProfitLossTable result={result} />}
          {result.kind === "balance-sheet" && <BalanceSheetTable result={result} />}
          {(result.kind === "day-book" || result.kind === "sales-register" || result.kind === "purchase-register") && (
            <RegisterTable result={result} showCompany={showCompany} pager={<Pager page={result.page} pageSize={REPORT_PAGE_SIZE} total={result.total} onPage={setPage} />} />
          )}
          {result.kind === "outstanding" && (
            <OutstandingTable result={result} showCompany={showCompany} pager={<Pager page={result.page} pageSize={REPORT_PAGE_SIZE} total={result.total} onPage={setPage} />} />
          )}
          {q.isError && <p role="alert" className="mt-2 text-xs text-muted-foreground">Could not refresh. Showing the last result.</p>}
        </div>
      )}
    </div>
  );
}

export type { Period };
