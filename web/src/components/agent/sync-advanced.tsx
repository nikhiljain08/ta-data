"use client";

import { useState } from "react";
import { ActivityLog } from "@/components/agent-panel";
import { SyncRunStatusBadge } from "@/components/ui/sync-status-badge";
import { useSyncRuns } from "@/hooks/use-tally-data";
import { entityLabel, failureText } from "@/lib/agent-text";
import type { SyncHealth } from "@/lib/domain-types";

const when = (iso: string): string => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const TH = "px-3 py-2 text-left font-medium text-muted-foreground";
const SELECT = "h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground";

/** What support asks for: each kind of record's position, the latest runs, and the raw requests. */
export function SyncAdvanced({ checkpoints }: { checkpoints: SyncHealth["checkpoints"] }) {
  const { data: runs, isError } = useSyncRuns({ limit: 50, all: true });
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const all = runs ?? [];
  const kinds = [...new Set(all.map((r) => r.entity_type))].sort();
  const shown = all.filter((r) => (!kind || r.entity_type === kind) && (!status || r.status === status));
  const many = new Set(checkpoints.map((c) => c.company_name)).size > 1;
  return (
    <div className="space-y-6 border-t border-border p-4">
      <section aria-label="Reading history">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Reading history</h3>
          <div className="flex gap-2">
            <select aria-label="Kind of record" className={SELECT} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Every kind</option>
              {kinds.map((k) => <option key={k} value={k}>{entityLabel(k)}</option>)}
            </select>
            <select aria-label="Result" className={SELECT} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Every result</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>
        <div tabIndex={0} role="region" aria-label="Reading history table" className="max-h-80 overflow-auto rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted"><tr>
              <th scope="col" className={TH}>Kind</th>{many && <th scope="col" className={TH}>Company</th>}<th scope="col" className={TH}>Result</th><th scope="col" className={TH}>When</th><th scope="col" className={`${TH} text-right`}>Records</th><th scope="col" className={TH}>Reason</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-2 text-foreground">{entityLabel(r.entity_type)}</td>
                  {many && <td className="px-3 py-2 text-muted-foreground">{r.company_name}</td>}
                  <td className="px-3 py-2"><SyncRunStatusBadge status={r.status} /></td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{when(r.started_at)}</td>
                  <td className="num px-3 py-2 text-right">{r.records_synced.toLocaleString("en-IN")}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.status === "failed" ? failureText(r.error_message).text : ""}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">{isError && !runs ? "The history could not be read" : !runs ? "Loading" : "Nothing here"}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-label="Positions">
        <h3 className="text-sm font-semibold text-foreground">Positions</h3>
        <p className="mb-2 text-xs text-muted-foreground">The last change number read from Tally (AlterID), per kind of record.</p>
        <div tabIndex={0} role="region" aria-label="Positions table" className="max-h-60 overflow-auto rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted"><tr><th scope="col" className={TH}>Kind</th>{many && <th scope="col" className={TH}>Company</th>}<th scope="col" className={`${TH} text-right`}>AlterID</th><th scope="col" className={TH}>Checked</th></tr></thead>
            <tbody>
              {checkpoints.filter((c) => c.entity_type !== "balances").map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <td className="px-3 py-2 text-foreground">{entityLabel(c.entity_type)}</td>
                  {many && <td className="px-3 py-2 text-muted-foreground">{c.company_name}</td>}
                  <td className="num px-3 py-2 text-right">{c.last_alter_id}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{c.last_synced_at ? when(c.last_synced_at) : "Never"}</td>
                </tr>
              ))}
              {checkpoints.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">Nothing read yet</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <ActivityLog />
    </div>
  );
}
