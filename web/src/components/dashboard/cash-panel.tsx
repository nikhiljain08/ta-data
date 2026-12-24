import Link from "next/link";
import { CountUpMoney } from "@/components/ui/count-up";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { negate, sumDecimal } from "@/lib/decimal";
import type { KpiValues } from "@/lib/kpi-types";

function Owed({ label, hint, value, currency, href }: { label: string; hint: string; value: string; currency: string; href: string }) {
  return (
    <Link href={href} className="group flex-1 basis-32 rounded-xl">
      <span className="figure block text-xl font-extrabold tracking-tight group-hover:text-primary"><Money value={value} mode="compact" currency={currency} /></span>
      <span className="mt-0.5 block text-[13px] font-semibold">{label}</span>
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </Link>
  );
}

/** What is in hand, and what it becomes once everyone has paid. */
export function CashPanel({ totals, currency, order }: { totals: KpiValues; currency: string; order?: number }) {
  const net = sumDecimal(totals.cashBank, totals.receivable, negate(totals.payable));
  return (
    <Panel order={order} className="flex flex-col gap-4">
      <PanelHeader
        title="Cash and bank"
        action={
          <Link href="/ledgers?type=Assets" className="flex items-center gap-2 rounded-full bg-surface px-3 py-2 text-xs font-bold hover:bg-accent">
            <span aria-hidden className="size-2.5 rounded-full bg-ink" />
            Ledgers
          </Link>
        }
      />
      <div>
        <p className="figure text-[32px] font-extrabold leading-tight tracking-[-0.03em]"><CountUpMoney value={totals.cashBank} currency={currency} /></p>
        <p className="text-[13px] text-muted-foreground">In hand and in bank, less any overdraft</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <p className="text-[13px] font-bold">After you collect and pay<span className="block font-medium text-muted-foreground">Net position</span></p>
        <span className="num rounded-full bg-amber-light px-3 py-1.5 text-xs font-bold text-amber-foreground"><Money value={net} mode="compact" currency={currency} /></span>
      </div>
      <div className="mt-auto flex flex-wrap gap-4 border-t border-border pt-4">
        <Owed label="Receivable" hint="Customers owe you" value={totals.receivable} currency={currency} href="/reports/outstanding" />
        <Owed label="Payable" hint="You owe suppliers" value={totals.payable} currency={currency} href="/reports/outstanding?side=payable" />
      </div>
    </Panel>
  );
}
