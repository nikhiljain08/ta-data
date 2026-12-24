import Link from "next/link";
import type { CSSProperties } from "react";
import { Lollipop } from "@/components/charts/lollipop";
import { CountUpMoney } from "@/components/ui/count-up";
import { Panel } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { monthLabel, monthName, share } from "@/lib/dashboard";
import { formatCompact } from "@/lib/format/money";
import type { KpiValues } from "@/lib/kpi-types";
import type { AnalyticsMonth } from "@/lib/reports/types";
import { cn } from "@/lib/utils";

/** The page's one loud tile. Ten dots, one for each tenth of sales kept. */
export function MarginTile({ totals, currency, order, className }: { totals: KpiValues; currency: string; order?: number; className?: string }) {
  const pct = share(totals.margin, totals.sales);
  const lit = Math.round(Number(pct ?? 0) / 10);
  return (
    <Panel order={order} tone="iris" label="Margin this year" className={cn("p-0", className)}>
      <Link href="/analytics" className="flex h-full min-h-40 flex-col items-start gap-3 rounded-3xl p-5 focus-visible:outline-offset-4">
        {pct !== null && <Pill tone="white">{pct}% of sales</Pill>}
        <span aria-hidden className="flex gap-1.5">{Array.from({ length: 10 }, (_, i) => <span key={i} className={cn("rise size-2 rounded-full", i < lit ? "bg-white" : "bg-white/35")} style={{ "--i": 6 + i } as CSSProperties} />)}</span>
        <span className="mt-auto">
          <span className="block text-sm">Margin, sales minus purchases</span>
          <span className="figure block whitespace-nowrap text-[28px] font-extrabold leading-tight tracking-[-0.03em]"><CountUpMoney value={totals.margin} currency={currency} /></span>
        </span>
      </Link>
    </Panel>
  );
}

export function MarginMonths({ months, currency, order, className }: { months: AnalyticsMonth[] | undefined; currency: string; order?: number; className?: string }) {
  const last = (months ?? []).slice(-7);
  return (
    <Panel order={order} className={cn("flex flex-col gap-2 pb-4", className)}>
      <h2 className="text-sm font-bold">Margin by month</h2>
      {last.length === 0 ? <p className="my-auto py-6 text-center text-sm text-muted-foreground">{months ? "No vouchers yet" : "Loading"}</p> : (
        <div className="min-h-[112px] flex-1">
          <Lollipop label="Margin by month" points={last.map((m) => ({ key: m.month, tick: monthName(m.month), value: Number(m.margin), label: `${monthLabel(m.month)}: ${formatCompact(m.margin, currency)}` }))} />
        </div>
      )}
    </Panel>
  );
}
