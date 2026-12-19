import { formatAmount, fyLabel, hasData } from "@/lib/v2/overview";
import type { CompanyOption, KpiRow } from "@/lib/v2/queries";
import { reportTotals } from "@/lib/v2/reports";

export function ReportsContent({ kpis, companies, now }: { kpis: KpiRow[]; companies: CompanyOption[]; now: Date }) {
  const names = new Map(companies.map((c) => [c.id, c.name]));
  const totals = reportTotals(kpis);
  const th = "px-3 py-2 text-right font-medium";
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Reports</h1>
      <p className="text-sm text-muted-foreground">
        Sales and purchase summary for {fyLabel(now)}, worked out from synced data. Each company is shown in its own currency.
      </p>
      {kpis.length === 0 ? (
        <p className="text-sm text-muted-foreground">No companies yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Company</th>
                <th className={th}>Sales</th>
                <th className={th}>Purchases</th>
                <th className={th}>Gross margin</th>
                <th className={th}>Receivable</th>
                <th className={th}>Payable</th>
              </tr>
            </thead>
            <tbody>
              {kpis.map((k) => {
                const has = hasData(k);
                const cell = (n: number) => (has ? formatAmount(n, k.currency) : "-");
                return (
                  <tr key={k.company_id} className="border-t border-border">
                    <td className="px-3 py-2">{names.get(k.company_id) ?? "Unknown company"}{has ? "" : " (waiting for first sync)"}</td>
                    <td className="px-3 py-2 text-right">{cell(k.sales)}</td>
                    <td className="px-3 py-2 text-right">{cell(k.purchases)}</td>
                    <td className="px-3 py-2 text-right">{cell(k.sales - k.purchases)}</td>
                    <td className="px-3 py-2 text-right">{cell(k.receivable)}</td>
                    <td className="px-3 py-2 text-right">{cell(k.payable)}</td>
                  </tr>
                );
              })}
              {kpis.length > 1 && totals.kind === "sum" && (
                <tr className="border-t border-border font-medium">
                  <td className="px-3 py-2">Total</td>
                  {[totals.sales, totals.purchases, totals.margin, totals.receivable, totals.payable].map((n, i) => (
                    <td key={i} className="px-3 py-2 text-right">{formatAmount(n, totals.currency)}</td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {totals.kind === "mixed" && (
        <p className="text-xs text-muted-foreground">
          No total is shown because these companies use different currencies ({totals.currencies.join(", ")}).
        </p>
      )}
    </div>
  );
}
