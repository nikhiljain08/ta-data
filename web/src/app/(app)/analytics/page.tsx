"use client";

import { Freshness } from "@/components/ui/freshness";
import { PageHeader } from "@/components/ui/page-header";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { StateBlock } from "@/components/ui/state-block";
import { AnalyticsSections } from "@/components/analytics/analytics-sections";
import { useShellState } from "@/components/shell-status";
import { useCompanyContext } from "@/contexts/company-context";
import { useAnalyticsReport, useCompanies } from "@/hooks/use-tally-data";

export default function AnalyticsPage() {
  const { companyName } = useCompanyContext();
  const { data: companies, isLoading: companiesLoading, isError: companiesError } = useCompanies();
  const scoped = (companies ?? []).filter((c) => companyName === null || c.name === companyName);
  const synced = scoped.filter((c) => c.hasData === true);
  const q = useAnalyticsReport();
  const { lastSyncAt } = useShellState();
  const result = q.data;

  return (
    <div className="page-enter mx-auto w-full max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        title="Analytics"
        subtitle={`${companyName ?? "All companies"}${result ? ` · ${result.fy.label}` : ""}`}
        freshness={synced.length > 0 ? <Freshness lastSyncAt={lastSyncAt} /> : undefined}
        actions={<ReadOnlyBadge />}
      />
      {companiesLoading ? (
        <StateBlock kind="loading" />
      ) : companiesError && !companies ? (
        <StateBlock kind="error" title="The companies could not be read" hint="Is TallySync running? Check it, then reload the page." />
      ) : synced.length === 0 ? (
        <StateBlock kind="never-synced" hint="Analytics need synced data. Open Tally and start a sync from Sync Center." />
      ) : q.isError && !result ? (
        <StateBlock kind="error" action={<button type="button" className="text-xs text-primary hover:underline" onClick={() => void q.refetch()}>Try again</button>} />
      ) : !result ? (
        <StateBlock kind="loading" />
      ) : result.groups.length === 0 ? (
        <StateBlock kind="empty" hint="No sales or purchases to analyse yet." />
      ) : (
        <AnalyticsSections result={result} />
      )}
    </div>
  );
}
