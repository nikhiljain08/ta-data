import { Banknote, Boxes, HandCoins, Percent, Receipt, ShoppingCart, TrendingUp, type LucideIcon } from "lucide-react";
import { Card, CardTitle, CardValue } from "../ui/card";
import type { CompanyKpis, KpiValues, Scope } from "../../main/query/types";
import type { QueryBridge } from "./bridge";
import { DASH } from "./cells";
import { formatAgo, formatDate, formatMoney } from "./format";
import { useQuery } from "./useQuery";

const CARDS: { key: keyof KpiValues; label: string; icon: LucideIcon; tone: string }[] = [
  { key: "sales", label: "Sales", icon: TrendingUp, tone: "text-success bg-success-bg" },
  { key: "purchases", label: "Purchases", icon: ShoppingCart, tone: "text-iris bg-iris-light" },
  { key: "margin", label: "Margin", icon: Percent, tone: "text-iris bg-iris-light" },
  { key: "receivable", label: "Receivable", icon: Receipt, tone: "text-warning bg-warning-bg" },
  { key: "payable", label: "Payable", icon: HandCoins, tone: "text-danger bg-danger-bg" },
  { key: "cashBank", label: "Cash and bank", icon: Banknote, tone: "text-success bg-success-bg" },
  { key: "stockValue", label: "Stock value", icon: Boxes, tone: "text-iris bg-iris-light" },
];

export function Overview({ api, scope, version, now }: { api: QueryBridge; scope: Scope; version: string; now: () => Date }) {
  const { data, error } = useQuery(() => api.queryKpis({ company: scope }), [scope, version]);
  const name = (id: number) => data?.companies.find((c) => c.companyId === id)?.name ?? String(id);
  return (
    <section>
      <h1>Overview</h1>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {data !== null && (
        <>
          <p className="muted">
            <span>{data.fy.label}</span> <span>({formatDate(data.fy.start)} to {formatDate(data.fy.end)})</span>
          </p>
          {data.groups.length === 0 && <p className="muted">No companies yet.</p>}
          {data.groups.map((g) => {
            const unsynced = g.companyIds.filter((id) => !g.syncedCompanyIds.includes(id));
            if (g.totals === null) {
              return (
                <section key={g.currency} aria-label={`${g.currency} totals`} className="group">
                  <h2>{g.currency}</h2>
                  <p className="muted">
                    {scope === "all" ? "No company in this currency has synced yet." : `${g.companyIds.map(name).join(", ")} has not been synced yet.`}
                  </p>
                </section>
              );
            }
            const totals = g.totals;
            return (
              <section key={g.currency} aria-label={`${g.currency} totals`} className="group">
                <h2>{g.currency}</h2>
                <div className="cards">
                  {CARDS.map((c) => (
                    <Card key={c.key} className="gap-1">
                      <div className="flex items-center justify-between">
                        <CardTitle>{c.label}</CardTitle>
                        <span className={`grid size-7 place-items-center rounded-md ${c.tone}`}>
                          <c.icon className="size-3.5" />
                        </span>
                      </div>
                      <CardValue data-testid={`kpi-${g.currency}-${c.key}`}>{formatMoney(totals[c.key], g.currency, { compact: true })}</CardValue>
                    </Card>
                  ))}
                </div>
                {scope === "all" && <p className="muted">Includes {g.syncedCompanyIds.map(name).join(", ")}</p>}
                {unsynced.length > 0 && scope === "all" && <p className="muted">Not synced yet: {unsynced.map(name).join(", ")}</p>}
              </section>
            );
          })}
          {scope === "all" && <ByCompany rows={data.companies} now={now} />}
        </>
      )}
    </section>
  );
}

function ByCompany({ rows, now }: { rows: CompanyKpis[]; now: () => Date }) {
  return (
    <>
      <h2>By company</h2>
      <table className="data" aria-label="By company">
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col" className="right">Sales</th>
            <th scope="col" className="right">Purchases</th>
            <th scope="col" className="right">Receivable</th>
            <th scope="col" className="right">Payable</th>
            <th scope="col">Last sync</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) =>
            c.hasData ? (
              <tr key={c.companyId}>
                <td>{c.name}</td>
                <td className="right">{formatMoney(c.sales, c.currency)}</td>
                <td className="right">{formatMoney(c.purchases, c.currency)}</td>
                <td className="right">{formatMoney(c.receivable, c.currency)}</td>
                <td className="right">{formatMoney(c.payable, c.currency)}</td>
                <td>{formatAgo(c.lastSyncAt, now())}</td>
              </tr>
            ) : (
              <tr key={c.companyId}>
                <td>{c.name}</td>
                <td colSpan={4}>Not synced yet</td>
                <td>{DASH}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </>
  );
}
