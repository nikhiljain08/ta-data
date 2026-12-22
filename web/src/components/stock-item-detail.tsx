import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DateText } from "@/components/ui/date-text";
import { KpiCard } from "@/components/ui/kpi-card";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { formatQty } from "@/lib/format/quantity";
import { stockHasData, type StockDetail } from "@/lib/local/stock-adapt";

const th = "px-4 py-2 text-[10px] font-medium uppercase text-muted-foreground";
const NA = <span className="text-muted-foreground">Not available yet</span>;
const NOT_READ = <span className="text-muted-foreground">Not read from Tally</span>;

export function StockItemDetail({ item: s }: { item: StockDetail }) {
  const qty = (v: string) => (s.hasData ? <span className="num">{formatQty(v)}{s.unit ? ` ${s.unit}` : ""}</span> : NA);
  const money = (v: string) => <Money value={v} hasData={s.hasData} />;
  // The Stock Summary gives closing figures only, so an all-zero opening is unknown, not zero.
  const hasOpening = stockHasData({ balance: s.openingBalance, rate: s.openingRate, value: s.openingValue });
  const levels: [string, React.ReactNode][] = [
    ["Opening quantity", hasOpening ? qty(s.openingBalance) : NOT_READ],
    ["Opening rate", hasOpening ? money(s.openingRate) : NOT_READ],
    ["Opening value", hasOpening ? money(s.openingValue) : NOT_READ],
    ["Closing quantity", qty(s.closingBalance)],
    ["Closing rate", money(s.closingRate)],
    ["Closing value", money(s.closingValue)],
  ];
  const info: [string, string][] = [
    ["Group", s.group],
    ["Category", s.category],
    ["Unit", s.unit],
    ["HSN code", s.hsn],
    ["GST applicable", s.gstApplicable],
    ["Type of supply", s.gstSupply],
  ];
  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <Link href="/stock" className="mb-4 flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to stock items
      </Link>
      <PageHeader title={s.name} subtitle={`${s.group || "No group"} · ${s.company}`} />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard label="Closing quantity" value={qty(s.closingBalance)} />
        <KpiCard label="Closing value" value={money(s.closingValue)} hint={s.currency !== "INR" ? s.currency : undefined} />
        <KpiCard label="Vouchers" value={<span className="num">{s.voucherCount.toLocaleString("en-IN")}</span>} />
      </div>

      <section className="mb-5 overflow-hidden rounded-xl border border-border bg-card">
        <p className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Recent movements</p>
        {s.recent.length === 0 ? (
          <div className="p-4"><StateBlock kind="empty" title="No vouchers yet" hint="No voucher moves this item in the synced books." /></div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th scope="col" className={`${th} text-left`}>Date</th>
                    <th scope="col" className={`${th} text-left`}>Voucher</th>
                    <th scope="col" className={`${th} text-left`}>Godown</th>
                    <th scope="col" className={`${th} text-left`}>Direction</th>
                    <th scope="col" className={`${th} text-right`}>Quantity</th>
                    <th scope="col" className={`${th} text-right`}>Rate</th>
                    <th scope="col" className={`${th} text-right`}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {s.recent.map((m, i) => (
                    <tr key={`${m.id}-${i}`} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2"><DateText value={m.date} /></td>
                      <td className="px-4 py-2">
                        <Link href={`/voucher/${m.id}`} className="text-primary hover:underline">{m.type} {m.number}</Link>
                        {m.cancelled && <span className="ml-2 text-danger">Cancelled</span>}
                        {m.optional && <span className="ml-2 text-muted-foreground">Optional</span>}
                        {m.party && <span className="block text-[11px] text-muted-foreground">{m.party}</span>}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">{m.godown || "—"}</td>
                      <td className="px-4 py-2">{m.direction === "in" ? "In" : "Out"}</td>
                      <td className="num px-4 py-2 text-right">{formatQty(m.quantity)}{s.unit ? ` ${s.unit}` : ""}</td>
                      <td className="px-4 py-2 text-right"><Money value={m.rate} /></td>
                      <td className="px-4 py-2 text-right"><Money value={m.amount} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {s.voucherCount > s.recent.length && (
              <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                Showing the latest {s.recent.length} of {s.voucherCount.toLocaleString("en-IN")} vouchers.
              </p>
            )}
          </>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Stock levels</p>
          {levels.map(([label, value]) => (
            <div key={label} className="flex justify-between border-b border-border/50 py-2 text-xs last:border-0">
              <span className="text-muted-foreground">{label}</span>
              <span className="text-foreground">{value}</span>
            </div>
          ))}
          {!s.hasData && <p className="mt-3 text-xs text-muted-foreground">Shown after the first full sync, from Tally's Stock Summary report.</p>}
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">About this item</p>
          {info.map(([label, value]) => (
            <div key={label} className="flex justify-between border-b border-border/50 py-2 text-xs last:border-0">
              <span className="text-muted-foreground">{label}</span>
              <span className="text-foreground">{value || "—"}</span>
            </div>
          ))}
          {s.description && <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">{s.description}</p>}
        </section>
      </div>
    </div>
  );
}
