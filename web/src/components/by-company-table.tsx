import { formatAmount, hasData, relativeFrom, type OverviewRow } from "@/lib/local/overview";

const num = "px-3 py-2 text-right tabular-nums";

export function ByCompanyTable({ rows, now }: { rows: OverviewRow[]; now: Date }) {
  return (
    <div className="rounded-lg border border-border overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Company</th>
            <th className="px-3 py-2 text-right font-medium">Sales</th>
            <th className="px-3 py-2 text-right font-medium">Purchases</th>
            <th className="px-3 py-2 text-right font-medium">Receivable</th>
            <th className="px-3 py-2 text-left font-medium">Data from</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const ok = hasData(r);
            const cell = (n: number) => (ok ? formatAmount(n, r.currency) : "-");
            return (
              <tr key={r.company_id} className="border-t border-border">
                <td className="px-3 py-2 font-medium text-foreground">{r.name}</td>
                <td className={num}>{cell(r.sales)}</td>
                <td className={num}>{cell(r.purchases)}</td>
                <td className={num}>{cell(r.receivable)}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {ok ? relativeFrom(r.last_sync_at!, now) : "Not synced yet"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
