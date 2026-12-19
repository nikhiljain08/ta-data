import type { SyncHealth, SyncStatus, Scope } from "../../main/query/types";
import { Badge } from "../ui/badge";
import { formatAgo } from "./format";

export const STATUS_TEXT: Record<SyncStatus, string> = { ok: "Up to date", stale: "Stale", failing: "Failing", never: "Not synced yet" };
const TONE: Record<SyncStatus, "ok" | "warn" | "bad" | "neutral"> = { ok: "ok", stale: "warn", failing: "bad", never: "neutral" };

export function SyncPage({ health, scope, now }: { health: SyncHealth | null; scope: Scope; now: () => Date }) {
  if (health === null) return <section><h1>Sync health</h1><p className="muted">Loading</p></section>;
  const cos = health.companies.filter((c) => scope === "all" || c.companyId === scope);
  const nameOf = (id: number) => health.companies.find((c) => c.companyId === id)?.name ?? String(id);
  const errors = health.recentErrors.filter((e) => scope === "all" || e.companyId === scope);
  return (
    <section>
      <h1>Sync health</h1>
      {cos.map((c) => (
        <section key={c.companyId} aria-label={c.name} className="group">
          <h2>{c.name}</h2>
          <p>
            <Badge data-testid="sync-status" tone={TONE[c.status]}>{STATUS_TEXT[c.status]}</Badge>{" "}
            {c.lastSyncAt !== null && <span data-testid="last-sync" className="muted">Last data sync {formatAgo(c.lastSyncAt, now())}</span>}
          </p>
          {c.lastError !== null && <p className="error">{c.lastError.entity}: {c.lastError.message}</p>}
          {c.entities.length > 0 && (
            <table className="data" aria-label="Entities">
              <thead>
                <tr><th scope="col">Entity</th><th scope="col" className="right">Last AlterID</th><th scope="col">Last run</th><th scope="col" className="right">Records</th><th scope="col">Result</th></tr>
              </thead>
              <tbody>
                {c.entities.map((e) => (
                  <tr key={e.entity}>
                    <td>{e.entity}</td>
                    <td className="right">{e.lastAlterId}</td>
                    <td>{e.lastRunAt === null ? "\u2013" : formatAgo(e.lastRunAt, now())}</td>
                    <td className="right">{e.lastRunRecords}</td>
                    <td>{e.lastRunStatus === null ? "\u2013" : e.lastRunStatus === "ok" ? "ok" : `error: ${e.lastError ?? ""}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {Object.keys(c.counts).length > 0 && (
            <ul className="counts">
              {Object.entries(c.counts).map(([k, n]) => (
                <li key={k}>{`${k}: ${n}`}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <h2>Recent errors</h2>
      {errors.length === 0 ? (
        <p className="muted">No errors.</p>
      ) : (
        <table className="data" aria-label="Recent errors">
          <thead>
            <tr><th scope="col">When</th><th scope="col">Company</th><th scope="col">Entity</th><th scope="col">Message</th></tr>
          </thead>
          <tbody>
            {errors.map((e, i) => (
              <tr key={i}>
                <td>{formatAgo(e.at, now())}</td>
                <td>{nameOf(e.companyId)}</td>
                <td>{e.entity}</td>
                <td>{e.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
