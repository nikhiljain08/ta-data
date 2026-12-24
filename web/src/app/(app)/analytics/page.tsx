"use client";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { StateBlock } from "@/components/ui/state-block";
import { AnalyticsSections } from "@/components/analytics/analytics-sections";
import { useCompanyContext } from "@/contexts/company-context";
import { useAnalyticsReport, useCompanies } from "@/hooks/use-tally-data";

export default function AnalyticsPage() {
  const { companyName } = useCompanyContext();
  const { data: companies, isLoading: companiesLoading, isError: companiesError } = useCompanies();
  const scoped = (companies ?? []).filter((c) => companyName === null || c.name === companyName);
  const synced = scoped.filter((c) => c.hasData === true);
  const q = useAnalyticsReport();
  const result = q.data;

  return (
    <div className="min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <PageHeader
        title="Analytics"
        subtitle={result ? `${result.fy.label} so far, against the same days of ${result.previousFy.label}` : undefined}
        actions={<ReadOnlyBadge />}
      />
      {companiesLoading ? (
        <StateBlock kind="loading" />
      ) : companiesError && !companies ? (
        <StateBlock kind="error" title="The companies could not be read" hint="Is TallySync running? Check it, then reload the page." />
      ) : synced.length === 0 ? (
        <StateBlock kind="never-synced" hint="Analytics need synced data. Open Tally and start a sync from Sync Center." />
      ) : q.isError && !result ? (
        <StateBlock kind="error" action={<Button size="sm" className="mt-2" onClick={() => void q.refetch()}>Try again</Button>} />
      ) : !result ? (
        <StateBlock kind="loading" />
      ) : result.groups.length === 0 ? (
        <StateBlock kind="empty" hint="No sales or purchases to analyse yet." />
      ) : (
        <AnalyticsSections result={result} showCompany={companyName === null && scoped.length > 1} />
      )}
    </div>
  );
}
