import Link from "next/link";
import { KpiCard } from "@/components/ui/kpi-card";
import { Money } from "@/components/ui/money";
import { STOCK_NOTE } from "@/components/stock-columns";
import { StateBlock } from "@/components/ui/state-block";
import type { CompanyKpis, CurrencyGroup } from "@/lib/kpi-types";

const isZero = (v: string) => !/[1-9]/.test(v);

export function KpiGroupBlock({ group, companies }: { group: CurrencyGroup; companies: CompanyKpis[] }) {
  const n = group.companyIds.length;
  const t = group.totals;
  const unsynced = companies.filter((c) => c.currency === group.currency && !c.hasData).length;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Currency {group.currency} · {n} {n === 1 ? "company" : "companies"}
        {t && unsynced > 0 ? ` · ${unsynced} not synced yet` : ""}
      </h2>
      {t === null ? (
        <StateBlock kind="never-synced" />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link href="/vouchers?type=sales"><KpiCard label="Sales" value={<Money value={t.sales} mode="compact" currency={group.currency} />} hint="This year, less returns" /></Link>
          <Link href="/vouchers?type=purchase"><KpiCard label="Purchases" value={<Money value={t.purchases} mode="compact" currency={group.currency} />} hint="This year, less returns" /></Link>
          <KpiCard label="Margin" value={<Money value={t.margin} mode="compact" currency={group.currency} />} hint="Sales minus purchases" />
          <Link href="/customers"><KpiCard label="Receivable" value={<Money value={t.receivable} mode="compact" currency={group.currency} />} hint="Sundry debtors" /></Link>
          <Link href="/suppliers"><KpiCard label="Payable" value={<Money value={t.payable} mode="compact" currency={group.currency} />} hint="Sundry creditors" /></Link>
          <KpiCard label="Cash and bank" value={<Money value={t.cashBank} mode="compact" currency={group.currency} />} hint="Overdrawn lowers it" />
          <Link href="/stock"><KpiCard label="Stock value" value={<Money value={t.stockValue} hasData={group.stockSynced || !isZero(t.stockValue)} mode="compact" currency={group.currency} />} hint={group.stockSynced ? "From Tally's Stock Summary report" : STOCK_NOTE} /></Link>
        </div>
      )}
    </section>
  );
}
