import Link from "next/link";
import { KpiCards } from "@/components/kpi-cards";
import { ByCompanyTable } from "@/components/by-company-table";
import { isOnline } from "@/lib/v2/clients";
import { fyLabel, fyStartYear, relativeFrom, type OverviewRow } from "@/lib/v2/overview";
import type { CompanyOption, KpiRow } from "@/lib/v2/queries";
import { canManageComputers, type Role } from "@/lib/v2/status";

export type OverviewData = {
  kpis: KpiRow[];
  companies: CompanyOption[];
  agent: { device_name: string; last_seen_at: string | null } | null;
};

export async function OverviewContent({
  orgId,
  companyId,
  role,
  now,
  load,
}: {
  orgId: string;
  companyId: string;
  role: Role;
  now: Date;
  load: () => Promise<OverviewData>;
}) {
  const { kpis, companies, agent } = await load();
  const names = new Map(companies.map((c) => [c.id, c.name]));
  const rows: OverviewRow[] = kpis.map((k) => ({ ...k, name: names.get(k.company_id) ?? "Unknown company" }));

  if (rows.length === 0) {
    return (
      <div className="p-6 space-y-3">
        <Header title="All companies" now={now} currency="INR" agent={agent} lastSync={null} />
        <div className="rounded-lg border border-dashed border-border p-8 text-center space-y-3">
          <p className="text-sm text-foreground">No companies yet.</p>
          {canManageComputers(role) ? (
            <Link
              href={`/o/${orgId}/settings/computers`}
              className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm text-primary-foreground"
            >
              Add computer
            </Link>
          ) : (
            <p className="text-sm text-muted-foreground">
              Companies appear after a computer is added. Please ask an owner or accountant to add one.
            </p>
          )}
        </div>
      </div>
    );
  }

  const single = companyId !== "all";
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const lastSync = rows.map((r) => r.last_sync_at).filter((t): t is string => t !== null).sort().at(-1) ?? null;

  return (
    <div className="p-6 space-y-5">
      <Header
        title={single ? rows[0].name : "All companies"}
        now={now}
        currency={currencies.length === 1 ? currencies[0] : null}
        agent={agent}
        lastSync={lastSync}
      />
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

function Header({
  title,
  now,
  currency,
  agent,
  lastSync,
}: {
  title: string;
  now: Date;
  currency: string | null;
  agent: OverviewData["agent"];
  lastSync: string | null;
}) {
  const amounts =
    currency === "INR" ? "Amounts in ₹." : currency ? `Amounts in ${currency}.` : "Amounts in each company's own currency.";
  const online = agent ? isOnline(agent.last_seen_at, now) : false;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Overview</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {`${title}, April ${fyStartYear(now)} to now. ${amounts}`}
        </p>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {agent ? (
          <>
            <span
              className={
                online
                  ? "rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-600"
                  : "rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-600"
              }
            >
              {online ? "Online" : "Offline"}
            </span>
            <span>
              Computer: {agent.device_name}
              {lastSync ? ` · synced ${relativeFrom(lastSync, now)}` : ""}
            </span>
          </>
        ) : (
          <span className="rounded-full bg-muted px-2 py-0.5">Not paired</span>
        )}
      </div>
    </div>
  );
}
