import { ArrowRight } from "lucide-react";
import { Money } from "@/components/ui/money";
import { Panel } from "@/components/ui/panel";
import { Pill, RoundLink } from "@/components/ui/pill";
import { share } from "@/lib/dashboard";
import type { PartyBalance } from "@/lib/domain-types";

/** The one payment worth asking for first. */
export function CollectPanel({ top, receivable, order }: { top: PartyBalance | undefined; receivable: string; order?: number }) {
  const pct = top ? share(top.balance, receivable) : null;
  return (
    <Panel order={order} className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold leading-snug tracking-tight">{top ? `Ask ${top.name} for payment first` : "Nobody to ask for payment"}</h2>
        {top && <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Pill><Money value={top.balance} mode="compact" currency={top.currency} /></Pill>{pct !== null && `${pct}% of all you have to collect`}</p>}
      </div>
      {top && <RoundLink href={`/ledger/${top.id}`} label={`Open ${top.name}`} className="size-11"><ArrowRight /></RoundLink>}
    </Panel>
  );
}
