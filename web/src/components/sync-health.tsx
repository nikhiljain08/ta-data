import { clientChip, isOnline, lastSyncLabel } from "@/lib/v2/clients";
import type { Tone } from "@/lib/v2/status";

export type HealthCompany = {
  company_id: string;
  name: string;
  status: "waiting_first_sync" | "failing" | "stale" | "ok";
  last_sync_at: string | null;
};
export type HealthAgent = { id: string; device_name: string; version: string | null; last_seen_at: string | null };
export type HealthRun = {
  id: string; company_id: string; entity: string; started_at: string; finished_at: string | null;
  records: number; status: string; error: string | null;
};

const MAX_RUNS = 50;
const TONE: Record<Tone, string> = {
  ok: "bg-emerald-500/10 text-emerald-600",
  warn: "bg-amber-500/10 text-amber-600",
  bad: "bg-red-500/10 text-red-600",
  info: "bg-muted text-muted-foreground",
};

function newestFirst(runs: HealthRun[]): HealthRun[] {
  return [...runs].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
}

export function SyncHealth({
  companies,
  agents,
  runs,
  now,
}: {
  companies: HealthCompany[];
  agents: HealthAgent[];
  runs: HealthRun[];
  now: Date;
}) {
  const sorted = newestFirst(runs);
  const names = new Map(companies.map((c) => [c.company_id, c.name]));
  const anyOnline = agents.some((a) => isOnline(a.last_seen_at, now));

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Companies</h2>
        {companies.length === 0 && <p className="text-sm text-muted-foreground">No companies yet.</p>}
        <ul className="divide-y divide-border rounded-lg border border-border">
          {companies.map((c) => {
            const chip = clientChip(c, now);
            // The view already compares the newest run, so an old error never shows on an ok company.
            const err = c.status === "failing" ? sorted.find((r) => r.company_id === c.company_id)?.error : null;
            return (
              <li key={c.company_id} data-testid={`company-${c.company_id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-foreground">{c.name}</div>
                  <div className="text-xs text-muted-foreground">Last sync: {lastSyncLabel(c.last_sync_at, now)}</div>
                  {err && <div className="text-xs text-red-600 mt-1">{err}</div>}
                  {c.status === "stale" && !anyOnline && (
                    <div className="text-xs text-amber-600 mt-1">The computer is offline, so data may be old</div>
                  )}
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs ${TONE[chip.tone]}`}>{chip.text}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Computers</h2>
        {agents.length === 0 && <p className="text-sm text-muted-foreground">No computer is paired.</p>}
        <ul className="divide-y divide-border rounded-lg border border-border">
          {agents.map((a) => {
            const online = isOnline(a.last_seen_at, now);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="font-medium text-foreground">{a.device_name}</span>
                <span className="text-xs text-muted-foreground">{a.version ?? "unknown"}</span>
                <span className="text-xs text-muted-foreground">Last seen {lastSyncLabel(a.last_seen_at, now)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${TONE[online ? "ok" : "warn"]}`}>{online ? "Online" : "Offline"}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Recent runs</h2>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sync runs yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  {["Started", "Company", "Entity", "Records", "Result"].map((h) => (
                    <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody data-runs>
                {sorted.slice(0, MAX_RUNS).map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2">{lastSyncLabel(r.started_at, now)}</td>
                    <td className="px-3 py-2">{names.get(r.company_id) ?? "Unknown company"}</td>
                    <td className="px-3 py-2">{r.entity}</td>
                    <td className="px-3 py-2">{r.records}</td>
                    <td className="px-3 py-2">{r.status === "ok" ? "OK" : `Error: ${r.error ?? "unknown"}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
