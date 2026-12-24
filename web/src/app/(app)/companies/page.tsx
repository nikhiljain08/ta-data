"use client";

import Link from "next/link";
import { CompanyCard } from "@/components/company-card";
import { Button, buttonVariants } from "@/components/ui/button";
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
    <div className="min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <PageHeader
        title="Companies"
        subtitle={kpi ? `Figures are for ${kpi.fy.label}` : undefined}
        actions={<Link href="/sync" className={buttonVariants()}>Choose companies in Sync Center</Link>}
      />
      {isLoading ? (
        <CardGridSkeleton />
      ) : isError ? (
        <StateBlock kind="error" title="The companies could not be read" hint="Is TallySync running? Check it, then try again." action={<Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>} />
      ) : companies.length === 0 ? (
        <StateBlock kind="never-synced" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {companies.map((c, i) => (
            <CompanyCard key={c.id} order={i} company={c} kpis={kpi?.companies.find((k) => String(k.companyId) === c.id)} failed={kpiError && !kpi} active={c.name === companyName} onSelect={() => setCompanyName(c.name)} />
          ))}
        </div>
      )}
    </div>
  );
}
