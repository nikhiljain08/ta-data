import { KpiCards } from "@/components/kpi-cards";
import { ByCompanyTable } from "@/components/by-company-table";
import { fyLabel, fyStartYear, relativeFrom, type OverviewRow } from "@/lib/local/overview";

export function OverviewContent({ companyId, now, kpis }: { companyId: string; now: Date; kpis: OverviewRow[] }) {
  const rows = kpis;
  if (rows.length === 0) {
    return (
      <div className="p-6 space-y-3">
        <h1 className="text-lg font-semibold text-foreground">Overview</h1>
        <div className="rounded-lg border border-dashed border-border p-8 text-center space-y-3">
          <p className="text-sm text-foreground">No companies yet.</p>
          <p className="text-sm text-muted-foreground">
            Choose the companies to sync on the {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="text-primary hover:underline">agent page</a>.
          </p>
        </div>
      </div>
    );
  }

  const single = companyId !== "all";
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const lastSync = rows.map((r) => r.last_sync_at).filter((t): t is string => t !== null).sort().at(-1) ?? null;
  const currency = currencies.length === 1 ? currencies[0] : null;
  const amounts =
    currency === "INR" ? "Amounts in ₹." : currency ? `Amounts in ${currency}.` : "Amounts in each company's own currency.";

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Overview</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {`${single ? rows[0].name : "All companies"}, April ${fyStartYear(now)} to now. ${amounts}`}
          </p>
        </div>
        <span className="text-xs text-muted-foreground">
          {lastSync ? `Synced ${relativeFrom(lastSync, now)}` : "Not synced yet"}
        </span>
      </div>
      <KpiCards rows={rows} fyLabel={fyLabel(now)} />
      {!single && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">By company</h2>
          <ByCompanyTable rows={rows} now={now} />
          <p className="text-xs text-muted-foreground">
            Totals are shown together only for companies that use the same currency.
          </p>
        </section>
      )}
    </div>
  );
}
