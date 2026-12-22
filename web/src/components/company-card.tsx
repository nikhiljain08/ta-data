import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { AmountCell } from "@/components/data-list";
import type { Company } from "@/hooks/use-tally-data";
import type { CompanyKpis } from "@/lib/kpi-types";
import { cn } from "@/lib/utils";

/** One Tally company: when it was read, this year's figures, and a button to look at it. `kpis` missing = figures not loaded. */
export function CompanyCard({ company: c, kpis, active, onSelect }: { company: Company; kpis?: CompanyKpis; active: boolean; onSelect: () => void }) {
  const figures: [string, string | undefined][] = [["Sales", kpis?.sales], ["Purchases", kpis?.purchases], ["Receivable", kpis?.receivable], ["Payable", kpis?.payable]];
  return (
    <article aria-label={c.name} className={cn("rounded-xl border bg-card p-4", active ? "border-primary" : "border-border")}>
      <h2 className="text-sm font-semibold text-foreground">{c.name}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">Books from <DateText value={c.booksFrom} /></p>
      <p className="mt-0.5 text-xs text-muted-foreground">{c.hasData ? `Last synced ${c.lastSync}` : "Not synced yet"}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        {figures.map(([label, v]) => (
          <div key={label} className="rounded-lg bg-muted/40 px-2.5 py-2">
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-xs font-semibold text-foreground">
              {!c.hasData || v === undefined ? <span className="font-normal text-muted-foreground">Not available yet</span> : (kpis?.currency ?? "INR") === "INR" ? <Money value={v} mode="compact" /> : <AmountCell value={v} currency={kpis?.currency ?? ""} />}
            </dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={cn("mt-3 h-8 rounded-md border px-3 text-xs font-medium", active ? "border-primary bg-primary/10 text-primary" : "border-border text-foreground hover:bg-accent")}
      >
        {active ? "Showing this company" : "Show this company"}
      </button>
    </article>
  );
}
