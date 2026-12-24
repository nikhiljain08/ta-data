import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import type { Company } from "@/hooks/use-tally-data";
import type { CompanyKpis } from "@/lib/kpi-types";
import { cn } from "@/lib/utils";

/** One Tally company: when it was read, this year's figures, and a button to look at it. The picked one is the iris panel. `kpis` missing = figures not loaded. */
export function CompanyCard({ company: c, kpis, failed = false, active, onSelect, order = 0 }: { company: Company; kpis?: CompanyKpis; failed?: boolean; active: boolean; onSelect: () => void; order?: number }) {
  const figures: [string, string | undefined][] = [["Sales", kpis?.sales], ["Purchases", kpis?.purchases], ["Receivable", kpis?.receivable], ["Payable", kpis?.payable]];
  const quiet = active ? "text-white" : "text-muted-foreground";
  return (
    <article aria-label={c.name} style={{ "--i": order } as CSSProperties} className={cn("rise flex min-w-0 flex-col rounded-3xl p-5 transition-colors", active ? "bg-iris text-white" : "bg-card text-foreground")}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("flex size-12 shrink-0 items-center justify-center rounded-full text-sm font-extrabold", active ? "bg-white text-iris" : "bg-iris-light text-iris-foreground")}>{c.initials}</span>
        <div className="min-w-0">
          <h2 className="break-words text-base font-bold leading-snug tracking-tight">{c.name}</h2>
          <p className={cn("mt-0.5 text-xs", quiet)}>{c.hasData ? `Last synced ${c.lastSync}` : "Not synced yet"}</p>
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-2">
        {figures.map(([label, v]) => (
          <div key={label} className={cn("min-w-0 rounded-2xl px-4 py-3", active ? "bg-white/10" : "bg-surface")}>
            <dt className={cn("text-xs", quiet)}>{label}</dt>
            <dd className="mt-1">
              {!c.hasData || v === undefined ? <span className={cn("text-xs", quiet)}>{c.hasData && failed ? "Could not be read" : "Not available yet"}</span> : <Money value={v} mode="compact" currency={kpis?.currency} className="text-lg font-extrabold leading-tight tracking-tight" />}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
        <p className={cn("text-xs", quiet)}>Books from <DateText value={c.booksFrom} /></p>
        <Button size="sm" variant={active ? "default" : "outline"} aria-pressed={active} onClick={onSelect} className={cn(active && "bg-white text-iris hover:bg-white/90")}>
          {active && <Check aria-hidden />}{active ? "Showing this company" : "Show this company"}
        </Button>
      </div>
    </article>
  );
}
