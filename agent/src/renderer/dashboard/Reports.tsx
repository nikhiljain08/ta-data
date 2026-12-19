import type { Scope } from "../../main/query/types";
import type { QueryBridge } from "./bridge";
import { formatMoney } from "./format";
import { useQuery } from "./useQuery";

/** Sales and purchase summary for the financial year, from the synced data (ta-dashboard's Reports page). */
export function Reports({ api, scope, version }: { api: QueryBridge; scope: Scope; version: string }) {
  const { data, error } = useQuery(() => api.queryKpis({ company: scope }), [scope, version]);
  return (
    <section>
      <h1>Reports</h1>
      {data !== null && <p className="muted">Sales and purchase summary for {data.fy.label}, worked out from synced data. Each company is shown in its own currency.</p>}
      {error !== null && <p role="alert" className="error">{error}</p>}
      {data !== null && data.companies.length === 0 && <p className="muted">No companies yet.</p>}
      {data !== null && data.companies.length > 0 && (
        <table className="data" aria-label="Report">
          <thead>
            <tr>
              <th scope="col">Company</th>
              <th scope="col" className="right">Sales</th>
              <th scope="col" className="right">Purchases</th>
              <th scope="col" className="right">Gross margin</th>
              <th scope="col" className="right">Receivable</th>
              <th scope="col" className="right">Payable</th>
            </tr>
          </thead>
          <tbody>
            {data.companies.map((c) => (
              <tr key={c.companyId}>
                <td>{c.name}{c.hasData ? "" : " (waiting for first sync)"}</td>
                {c.hasData ? (
                  <>
                    <td className="right">{formatMoney(c.sales, c.currency)}</td>
                    <td className="right">{formatMoney(c.purchases, c.currency)}</td>
                    <td className="right">{formatMoney(c.margin, c.currency)}</td>
                    <td className="right">{formatMoney(c.receivable, c.currency)}</td>
                    <td className="right">{formatMoney(c.payable, c.currency)}</td>
                  </>
                ) : (
                  <td colSpan={5}>-</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
