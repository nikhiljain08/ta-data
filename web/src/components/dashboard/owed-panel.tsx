import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { MiniBars } from "@/components/charts/pill-bars";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { RoundLink } from "@/components/ui/pill";
import type { BooksCheck } from "@/lib/dashboard";
import type { PartyBalance } from "@/lib/domain-types";
import { cn } from "@/lib/utils";

const chip = "rounded-full bg-surface px-3 py-1.5 text-xs font-bold hover:bg-accent";

function Checklist({ checks }: { checks: BooksCheck[] }) {
  const done = checks.filter((c) => c.ok).length;
  return (
    <div className="border-t border-border pt-3">
      <PanelHeader title="Books check" action={<span className="num shrink-0 text-[13px] text-muted-foreground">{done} of {checks.length} fine</span>} />
      <ul className="mt-1.5">
        {checks.map((c) => (
          <li key={c.id}>
            <Link href={c.href} className={cn("flex items-center gap-2.5 rounded-lg py-1.5 text-sm hover:text-primary", c.ok ? "font-medium text-muted-foreground" : "font-bold text-foreground")}>
              <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded-[6px]", c.ok ? "bg-ink text-ink-foreground" : "border-[1.5px] border-muted-foreground bg-surface")}>{c.ok && <Check className="size-3.5" strokeWidth={3} />}</span>
              <span className="min-w-0 flex-1">{c.label}<span className="sr-only">{c.ok ? ": fine" : ": needs a look"}</span></span>
              <span className="num shrink-0 text-[13px]">{c.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The biggest debtor, then whether the books can be trusted. `customers` undefined = not read yet. */
export function OwedPanel({ customers, failed, checks, order }: { customers: PartyBalance[] | undefined; failed: boolean; checks: BooksCheck[]; order?: number }) {
  const top = customers?.[0];
  return (
    <Panel order={order} className="flex flex-col gap-4">
      <PanelHeader title="Owes you most" action={<RoundLink href="/reports/outstanding" label="See all receivables"><ArrowRight /></RoundLink>} />
      {top ? (
        <div className="flex items-center gap-3.5">
          <MiniBars values={customers!.map((c) => Number(c.balance))} className="size-[76px] shrink-0" />
          <div className="min-w-0">
            <p className="figure text-xl font-extrabold tracking-tight"><Money value={top.balance} mode="compact" currency={top.currency} /></p>
            <p className="truncate text-sm">{top.name}</p>
            <p className="mt-1.5 flex flex-wrap gap-1.5"><Link href={`/ledger/${top.id}`} className={chip}>Ledger</Link><Link href="/customers" className={chip}>Customers</Link></p>
          </div>
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">{customers ? "Nothing outstanding" : failed ? "This list could not be read" : "Loading"}</p>
      )}
      <Checklist checks={checks} />
    </Panel>
  );
}
