import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { REPORTS, REPORT_GROUPS } from "@/lib/reports/catalog";

export default function ReportsPage() {
  return (
    <div className="page-enter mx-auto w-full max-w-3xl p-4 md:p-6">
      <PageHeader title="Reports" subtitle="Every report can be printed or saved as a CSV file." actions={<ReadOnlyBadge />} className="mb-6" />
      <div className="space-y-7">
        {REPORT_GROUPS.map((g) => (
          <section key={g.key} aria-labelledby={`reports-${g.key}`}>
            <h2 id={`reports-${g.key}`} className="mb-2 text-sm font-semibold text-foreground">{g.label}</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {REPORTS.filter((r) => r.group === g.key).map((r) => (
                <li key={r.slug}>
                  <Link href={`/reports/${r.slug}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                    <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
                      <span className="block shrink-0 text-sm font-medium text-foreground sm:w-56">{r.title}</span>
                      <span className="block text-sm text-muted-foreground">{r.summary}</span>
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
