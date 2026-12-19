import Link from "next/link";
import type { AgentRow } from "@/lib/local/adapt";
import { formatTallyDate } from "@/lib/local/time";

export function InfoList({ info }: { info: [string, string][] }) {
  return (
    <dl className="grid max-w-3xl grid-cols-1 gap-x-8 sm:grid-cols-2">
      {info.map(([k, v]) => (
        <div key={k} className="flex justify-between border-b border-border/50 py-2 text-sm">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="text-foreground text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

// The latest vouchers that touch a ledger or stock item; the agent caps the list.
export function RecentVouchers({
  rows, base, count, extra,
}: {
  rows: AgentRow[]; base: string; count: number;
  extra: { header: string; cell: (r: AgentRow) => string }[];
}) {
  const th = "px-3 py-2 font-medium";
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-foreground">Recent vouchers</h2>
      <p className="text-xs text-muted-foreground">{`Showing ${rows.length} of ${count.toLocaleString("en-IN")}`}</p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className={th}>Date</th><th className={th}>Voucher</th><th className={th}>Type</th>
              {extra.map((e) => <th key={e.header} className={`${th} text-right`}>{e.header}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.id}-${i}`} className="border-t border-border">
                <td className="px-3 py-2">{formatTallyDate(String(r.date))}</td>
                <td className="px-3 py-2"><Link href={`${base}/${r.id}`} className="hover:underline">{String(r.voucher_number)}</Link></td>
                <td className="px-3 py-2">{String(r.voucher_type)}</td>
                {extra.map((e) => <td key={e.header} className="px-3 py-2 text-right tabular-nums">{e.cell(r)}</td>)}
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="px-3 py-3 text-muted-foreground" colSpan={3 + extra.length}>No vouchers.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
