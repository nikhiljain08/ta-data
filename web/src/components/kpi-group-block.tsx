import Link from "next/link";
import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";
import { STOCK_NOTE } from "@/components/stock-columns";
import { StateBlock } from "@/components/ui/state-block";
import type { CompanyKpis, CurrencyGroup } from "@/lib/kpi-types";
import { cn } from "@/lib/utils";

const isZero = (v: string) => !/[1-9]/.test(v);

function Figure({ label, hint, href, big = false, children }: { label: string; hint: string; href?: string; big?: boolean; children: ReactNode }) {
  const body = (
    <>
      <span className={cn("block font-medium text-foreground", big ? "text-sm" : "text-xs")}>{label}</span>
      <span className={cn("figure mt-1.5 block break-words font-semibold leading-tight tracking-tight text-foreground", big ? "text-3xl" : "text-lg")}>{children}</span>
      <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
    </>
  );
  const cls = cn("block bg-card", big ? "px-5 py-5" : "px-5 py-3.5");
  return href === undefined ? <div className={cls}>{body}</div> : (
    <Link href={href} className={cn(cls, "transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>{body}</Link>
  );
}

/** One currency's figures: first the money that is owed and held today, then this year's trade. */
export function KpiGroupBlock({ group, companies, heading = true }: { group: CurrencyGroup; companies: CompanyKpis[]; heading?: boolean }) {
  const n = group.companyIds.length;
  const t = group.totals;
  const unsynced = companies.filter((c) => c.currency === group.currency && !c.hasData).length;
  const money = (value: string, hasData = true) => <Money value={value} mode="compact" currency={group.currency} hasData={hasData} />;
  return (
    <section className="mb-6" aria-label={`Figures in ${group.currency}`}>
      {(heading || unsynced > 0) && (
        <h2 className="mb-2 text-sm font-semibold text-foreground">
          {group.currency}
          <span className="ml-2 font-normal text-muted-foreground">
            {n} {n === 1 ? "company" : "companies"}
            {t && unsynced > 0 ? `, ${unsynced} not synced yet` : ""}
          </span>
        </h2>
      )}
      {t === null ? (
        <StateBlock kind="never-synced" />
      ) : (
        // The gaps show the border colour, so the figures read as one sheet, not seven boxes.
        <div className="overflow-hidden rounded-xl border border-border bg-border">
          <div className="grid gap-px md:grid-cols-3">
            <Figure big label="Receivable" hint="Customers owe you" href="/reports/outstanding">{money(t.receivable)}</Figure>
            <Figure big label="Payable" hint="You owe suppliers" href="/reports/outstanding?side=payable">{money(t.payable)}</Figure>
            <Figure big label="Cash and bank" hint="An overdraft lowers it" href="/ledgers?type=Assets">{money(t.cashBank)}</Figure>
          </div>
          <div className="mt-px grid grid-cols-2 gap-px lg:grid-cols-4">
            <Figure label="Sales" hint="This year, less returns" href="/vouchers?type=sales">{money(t.sales)}</Figure>
            <Figure label="Purchases" hint="This year, less returns" href="/vouchers?type=purchase">{money(t.purchases)}</Figure>
            <Figure label="Margin" hint="Sales minus purchases" href="/analytics">{money(t.margin)}</Figure>
            <Figure label="Stock value" hint={group.stockSynced ? "From Tally's Stock Summary report" : STOCK_NOTE} href="/stock">{money(t.stockValue, group.stockSynced || !isZero(t.stockValue))}</Figure>
          </div>
        </div>
      )}
    </section>
  );
}
