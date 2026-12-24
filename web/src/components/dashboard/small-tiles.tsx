import Link from "next/link";
import type { ReactNode } from "react";
import { MiniBars } from "@/components/charts/pill-bars";
import { CountUpMoney } from "@/components/ui/count-up";
import { Money } from "@/components/ui/money";
import { Panel } from "@/components/ui/panel";
import { STOCK_NOTE } from "@/components/stock-columns";
import { isZeroDecimal } from "@/lib/decimal";
import type { PartyBalance } from "@/lib/domain-types";
import type { KpiValues } from "@/lib/kpi-types";

function Tile({ title, href, hint, children, order }: { title: string; href: string; hint: string; children: ReactNode; order?: number }) {
  return (
    <Panel order={order} label={title} className="rounded-[20px] p-0 transition-colors hover:bg-accent">
      <Link href={href} className="flex h-full min-h-[118px] flex-col gap-1 rounded-[20px] p-4">
        <span className="mb-auto text-sm font-bold">{title}</span>
        {children}
        <span className="truncate text-xs text-muted-foreground" title={hint}>{hint}</span>
      </Link>
    </Panel>
  );
}

/** Four small facts next to each other. */
export function SmallTiles({ totals, currency, stockSynced, suppliers, order = 0 }: { totals: KpiValues; currency: string; stockSynced: boolean; suppliers: PartyBalance[] | undefined; order?: number }) {
  const figure = "figure whitespace-nowrap text-base font-extrabold tracking-tight @[1300px]:text-lg";
  const top = suppliers?.[0];
  const stockKnown = stockSynced || !isZeroDecimal(totals.stockValue);
  return (
    <div className="grid grid-cols-2 gap-4 @[760px]:@max-[1200px]:grid-cols-4">
      <Tile order={order} title="You owe most" href={top ? `/ledger/${top.id}` : "/reports/outstanding?side=payable"} hint={top?.name ?? (suppliers ? "Nothing outstanding" : "Loading")}>
        {top && <><MiniBars values={suppliers!.map((s) => Number(s.balance))} className="my-1 h-11 rounded-xl p-2" /><span className={figure}><Money value={top.balance} mode="compact" currency={top.currency} /></span></>}
      </Tile>
      <Tile order={order + 1} title="Sales" href="/vouchers?type=sales" hint="This year, net"><span className={figure}><CountUpMoney value={totals.sales} currency={currency} /></span></Tile>
      <Tile order={order + 2} title="Purchases" href="/vouchers?type=purchase" hint="This year, net"><span className={figure}><CountUpMoney value={totals.purchases} currency={currency} /></span></Tile>
      <Tile order={order + 3} title="Stock value" href="/stock" hint={stockKnown ? "From Tally's Stock Summary report" : STOCK_NOTE}><span className={stockKnown ? figure : "text-sm font-semibold"}><Money value={totals.stockValue} mode="compact" currency={currency} hasData={stockKnown} /></span></Tile>
    </div>
  );
}
