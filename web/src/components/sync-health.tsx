import { lastSyncLabel } from "@/lib/local/time";
import { statusLabel, type SyncStatus, type Tone } from "@/lib/local/types";

export type SyncHealthCompany = {
  companyId: number;
  name: string;
  status: SyncStatus;
  lastSyncAt: string | null;
  lastError: { at: string; entity: string; message: string } | null;
  entities: {
    entity: string; lastAlterId: number; lastRunAt: string | null; lastRunStatus: "ok" | "error" | null;
    lastRunRecords: number; lastError: string | null;
  }[];
  counts: Record<string, number>;
};
export type SyncHealthData = {
  companies: SyncHealthCompany[];
  recentErrors: { companyId: number; entity: string; at: string; message: string }[];
};

const TONE: Record<Tone, string> = {
  ok: "bg-emerald-500/10 text-emerald-600",
  warn: "bg-amber-500/10 text-amber-600",
  bad: "bg-red-500/10 text-red-600",
  info: "bg-muted text-muted-foreground",
};

export function SyncHealth({ companies, recentErrors, now }: { companies: SyncHealthCompany[]; recentErrors: SyncHealthData["recentErrors"]; now: Date }) {
  const names = new Map(companies.map((c) => [c.companyId, c.name]));
  return (
    <div className="space-y-6">
      {companies.length === 0 && <p className="text-sm text-muted-foreground">No companies yet.</p>}
      {companies.map((c) => {
        const chip = statusLabel(c.status);
        return (
          <section key={c.companyId} data-testid={`company-${c.companyId}`} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">{c.name}</h2>
                <div className="text-xs text-muted-foreground">Last sync: {lastSyncLabel(c.lastSyncAt, now)}</div>
                {c.status === "failing" && c.lastError && <div className="text-xs text-red-600 mt-1">{c.lastError.message}</div>}
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs ${TONE[chip.tone]}`}>{chip.text}</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    {["Entity", "Stored", "Last run", "Records", "Result"].map((h) => (
                      <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.entities.map((e) => (
                    <tr key={e.entity} className="border-t border-border">
                      <td className="px-3 py-2">{e.entity}</td>
                      <td className="px-3 py-2">{(c.counts[e.entity] ?? 0).toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2">{lastSyncLabel(e.lastRunAt, now)}</td>
                      <td className="px-3 py-2">{e.lastRunRecords}</td>
                      <td className="px-3 py-2">{e.lastRunStatus === null ? "-" : e.lastRunStatus === "ok" ? "OK" : `Error: ${e.lastError ?? "unknown"}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      {recentErrors.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">Recent errors</h2>
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {recentErrors.map((e, i) => (
              <li key={i} className="px-4 py-2">
                <span className="text-muted-foreground">{lastSyncLabel(e.at, now)} · {names.get(e.companyId) ?? "Unknown company"} · {e.entity}: </span>
                {e.message}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
