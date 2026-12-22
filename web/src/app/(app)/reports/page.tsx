import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { REPORTS } from "@/lib/reports/catalog";

export default function ReportsPage() {
  return (
    <div className="page-enter mx-auto w-full max-w-5xl p-4 md:p-6">
      <PageHeader title="Reports" subtitle="Seven fixed reports, worked out from the data synced from Tally." actions={<ReadOnlyBadge />} />
      <ul className="grid gap-3 md:grid-cols-2">
        {REPORTS.map((r) => (
          <li key={r.slug}>
            <Link
              href={`/reports/${r.slug}`}
              className="group flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">{r.title}</span>
                <ArrowRight aria-hidden className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </span>
              <span className="text-sm text-muted-foreground">{r.summary}</span>
              <span className="text-xs text-muted-foreground">{r.definition}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">
        Each report can be saved as a CSV file or printed. Totals come from the agent and are exact; amounts of different currencies are never added together.
      </p>
    </div>
  );
}
