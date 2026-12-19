import { formatAmount, summarise, type KpiKey, type OverviewRow } from "@/lib/local/overview";

const CARDS: { key: KpiKey; label: string }[] = [
  { key: "sales", label: "Sales" },
  { key: "purchases", label: "Purchases" },
  { key: "receivable", label: "Receivable" },
  { key: "payable", label: "Payable" },
];

export function KpiCards({ rows, fyLabel }: { rows: OverviewRow[]; fyLabel: string }) {
  const s = summarise(rows);
  if (s.kind === "mixed") {
    return (
      <p className="text-sm text-muted-foreground">
        These companies use different currencies ({s.currencies.join(", ")}), so no combined totals are shown. See each
        company below.
      </p>
    );
  }
  const hint: Record<KpiKey, string> = {
    sales: fyLabel,
    purchases: fyLabel,
    // overdue_parties is always 0 today (D39), so we say so instead of showing a number.
    receivable: "Overdue not available yet",
    payable: "",
  };
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {CARDS.map((c) => (
        <div key={c.key} className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">{c.label}</div>
          <div data-testid={`kpi-${c.key}`} className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {s.kind === "sum" ? formatAmount(s.totals[c.key], s.currency) : "-"}
          </div>
          <div className="mt-1 text-xs text-muted-foreground min-h-4">{hint[c.key]}</div>
        </div>
      ))}
    </div>
  );
}
