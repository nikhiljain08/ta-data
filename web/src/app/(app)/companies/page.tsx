"use client";

import Link from "next/link";
import { CompanyCard } from "@/components/company-card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { CardGridSkeleton } from "@/components/ui/table-skeleton";
import { useCompanyContext } from "@/contexts/company-context";
import { useAllCompanyKpis, useCompanies } from "@/hooks/use-tally-data";

export default function CompaniesPage() {
  const { data: companies = [], isLoading, isError, refetch } = useCompanies();
  const { data: kpi, isError: kpiError } = useAllCompanyKpis();
  const { companyName, setCompanyName } = useCompanyContext();
  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader
        title="Companies"
        subtitle={kpi ? `Figures are for ${kpi.fy.label}` : undefined}
        actions={<Link href="/sync" className="text-xs text-primary hover:underline">Choose companies in Sync Center</Link>}
      />
      {isLoading ? (
        <CardGridSkeleton />
      ) : isError ? (
        <StateBlock kind="error" title="The companies could not be read" hint="Is TallySync running? Check it, then try again." action={<Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>} />
      ) : companies.length === 0 ? (
        <StateBlock kind="never-synced" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {companies.map((c) => (
            <CompanyCard key={c.id} company={c} kpis={kpi?.companies.find((k) => String(k.companyId) === c.id)} failed={kpiError && !kpi} active={c.name === companyName} onSelect={() => setCompanyName(c.name)} />
          ))}
        </div>
      )}
    </div>
  );
}
