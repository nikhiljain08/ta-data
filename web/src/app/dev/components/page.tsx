import { notFound } from "next/navigation";
import { DateText } from "@/components/ui/date-text";
import { Freshness } from "@/components/ui/freshness";
import { KpiCard } from "@/components/ui/kpi-card";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { StateBlock, type StateKind } from "@/components/ui/state-block";

const KINDS: StateKind[] = ["loading", "empty", "never-synced", "syncing", "stale", "tally-off", "error"];

export default function ComponentPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  // A server component drawn once per request, never re-rendered; Freshness measures against the real clock, so a fixed time would show every sample as days old.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const ago = (h: number) => new Date(now - h * 3_600_000).toISOString();
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-6">
      <PageHeader
        title="Component preview"
        subtitle="Dev only. Sample data is invented."
        freshness={<Freshness lastSyncAt={ago(0.2)} />}
        actions={<ReadOnlyBadge />}
      />
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Freshness</h2>
        <div className="flex flex-wrap gap-2">
          <Freshness lastSyncAt={ago(0.2)} />
          <Freshness lastSyncAt={ago(7)} />
          <Freshness lastSyncAt={null} />
          <Freshness lastSyncAt={ago(1)} syncing />
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Money and dates</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="Sales" value={<Money value="12345678" mode="compact" />} hint="This year" />
          <KpiCard label="Receivable" value={<Money value="-4500.5" mode="drcr" />} />
          <KpiCard label="Stock value" value={<Money value="0" hasData={false} />} />
          <KpiCard label="Loading" value="" loading />
        </div>
        <p className="text-sm">
          <Money value="120000" /> · <Money value="-500" /> · <DateText value="20260401" /> · <DateText value="00000000" />
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">States</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {KINDS.map((k) => (
            <StateBlock key={k} kind={k} />
          ))}
        </div>
      </section>
    </main>
  );
}
