"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { useCompanyContext } from "@/contexts/company-context";
import { useCompanies, type Company } from "@/hooks/use-tally-data";
import { useUrlState } from "@/hooks/use-url-state";
import { Button } from "@/components/ui/button";
import { Freshness } from "@/components/ui/freshness";
import { PageHeader } from "@/components/ui/page-header";
import { useShellState } from "@/components/shell-status";
import { StateBlock } from "@/components/ui/state-block";
import { OutstandingTable, Pager, RegisterTable, TrialBalanceTable } from "@/components/reports/report-tables";
import { BalanceSheetTable, ProfitLossTable } from "@/components/reports/statement-tables";
import { reportBySlug } from "@/lib/reports/catalog";
import { reportApiUrl, REPORT_PAGE_SIZE } from "@/lib/reports/params";
import { isoToTally, PERIOD_KEYS, resolvePeriod, tallyToIso, type Period, type PeriodKey } from "@/lib/reports/period";
import type { OutstandingSide, ReportKind, ReportResult } from "@/lib/reports/types";
import { pickOne } from "@/lib/url-state";

const PERIOD_LABELS: Record<PeriodKey, string> = { fy: "This financial year", "last-fy": "Last financial year", month: "This month", all: "All dates", custom: "Custom dates" };
const FIELD = "h-8 rounded-lg border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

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
  const [periodParam, setPeriodParam] = useUrlState("period");
  const [fromParam, setFromParam] = useUrlState("from");
  const [toParam, setToParam] = useUrlState("to");
  const [pageParam, setPageParam] = useUrlState("page");
  const [sideParam, setSideParam] = useUrlState("side");
  const [scopeParam, setScopeParam] = useUrlState("scope");

  const periodKey = pickOne(periodParam, PERIOD_KEYS, "fy");
  const period = useMemo(() => resolvePeriod({ period: periodKey, from: fromParam, to: toParam }), [periodKey, fromParam, toParam]);
  const side: OutstandingSide = sideParam === "payable" ? "payable" : "receivable";
  const page = Math.max(0, Number.parseInt(pageParam, 10) || 0);
  const all = scopeParam === "all";
  const company = all ? null : companyName;

  const list: Company[] = companies ?? [];
  const inScope = all ? list : list.filter((c) => c.name === companyName);
  const synced = inScope.filter((c) => c.hasData === true);
  const waiting = companiesLoading || (!all && list.length > 0 && companyName === null);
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

  const setPeriod = (k: PeriodKey) => {
    setPeriodParam(k === "fy" ? null : k);
    if (k !== "custom") {
      setFromParam(null);
      setToParam(null);
    }
    setPageParam(null);
  };

  return (
    <div className="page-enter mx-auto w-full max-w-6xl space-y-4 p-4 md:p-6">
      <Link href="/reports" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft aria-hidden className="h-3 w-3" /> All reports
      </Link>
      <PageHeader
        title={info.title}
        subtitle={[scopeLabel, info.hasPeriod ? period.label : slug === "outstanding" ? (side === "receivable" ? "Receivable" : "Payable") : "Current balances"].filter(Boolean).join(" · ")}
        freshness={synced.length > 0 ? <Freshness lastSyncAt={lastSyncAt} className="print:hidden" /> : undefined}
        actions={
          <span className="flex items-center gap-2 print:hidden">
            <a
              href={csvUrl}
              download
              aria-disabled={!result || empty}
              className={`inline-flex h-7 items-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium hover:bg-muted ${!result || empty ? "pointer-events-none opacity-50" : ""}`}
            >
              <Download aria-hidden className="h-3.5 w-3.5" /> CSV
            </a>
            <Button variant="outline" size="sm" disabled={!result || empty} onClick={() => window.print()}>
              <Printer aria-hidden className="h-3.5 w-3.5" /> Print
            </Button>
          </span>
        }
      />

      <form className="flex flex-wrap items-end gap-3 print:hidden" onSubmit={(e) => e.preventDefault()} aria-label="Report settings">
        {list.length > 1 && (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Companies
            <select className={FIELD} value={all ? "all" : "one"} onChange={(e) => { setScopeParam(e.target.value === "all" ? "all" : null); setPageParam(null); }}>
              <option value="one">{companyName ?? "Current company"}</option>
              <option value="all">All companies (one total per currency)</option>
            </select>
          </label>
        )}
        {info.hasPeriod && (
          <>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Period
              <select className={FIELD} value={periodKey} onChange={(e) => setPeriod(e.target.value as PeriodKey)}>
                {PERIOD_KEYS.map((k) => (
                  <option key={k} value={k}>{PERIOD_LABELS[k]}</option>
                ))}
              </select>
            </label>
            {periodKey === "custom" && (
              <>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  From
                  <input type="date" className={FIELD} value={tallyToIso(fromParam)} onChange={(e) => { setFromParam(isoToTally(e.target.value)); setPageParam(null); }} />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  To
                  <input type="date" className={FIELD} value={tallyToIso(toParam)} onChange={(e) => { setToParam(isoToTally(e.target.value)); setPageParam(null); }} />
                </label>
              </>
            )}
          </>
        )}
        {slug === "outstanding" && (
          <div role="group" aria-label="Receivable or payable" className="flex gap-1">
            {(["receivable", "payable"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={side === s}
                onClick={() => { setSideParam(s === "receivable" ? null : s); setPageParam(null); }}
                className={`h-8 rounded-lg border px-3 text-sm ${side === s ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground hover:bg-muted"}`}
              >
                {s === "receivable" ? "Receivable" : "Payable"}
              </button>
            ))}
          </div>
        )}
      </form>

      <p className="max-w-3xl text-xs text-muted-foreground print:hidden">{info.definition}</p>
      <p className="hidden text-xs text-muted-foreground print:block">
        {scopeLabel} · {info.hasPeriod ? period.label : "current balances"} · data as of the last sync · read-only copy of Tally
      </p>

      {period.error ? (
        <StateBlock kind="error" title="Check the dates" hint={period.error} />
      ) : waiting ? (
        <StateBlock kind="loading" />
      ) : synced.length === 0 ? (
        <StateBlock kind="never-synced" title={inScope.length === 0 ? "No company yet" : "Not synced yet"} hint="Reports need synced data. Open Tally and start a sync from Sync Center." />
      ) : q.isError && !result ? (
        <StateBlock kind="error" hint={q.error instanceof Error ? q.error.message : undefined} action={<Button variant="outline" size="sm" onClick={() => void q.refetch()}>Try again</Button>} />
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
            <div className="space-y-3">
              <RegisterTable result={result} showCompany={showCompany} />
              <Pager page={result.page} pageSize={REPORT_PAGE_SIZE} total={result.total} onPage={(p) => setPageParam(p === 0 ? null : String(p))} />
            </div>
          )}
          {result.kind === "outstanding" && (
            <div className="space-y-3">
              <OutstandingTable result={result} showCompany={showCompany} />
              <Pager page={result.page} pageSize={REPORT_PAGE_SIZE} total={result.total} onPage={(p) => setPageParam(p === 0 ? null : String(p))} />
            </div>
          )}
          {q.isError && <p role="alert" className="mt-2 text-xs text-muted-foreground">Could not refresh. Showing the last result.</p>}
        </div>
      )}
    </div>
  );
}

export type { Period };
