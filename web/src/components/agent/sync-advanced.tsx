"use client";

import { useState } from "react";
import { ActivityLog } from "@/components/agent-panel";
import { SelectPill } from "@/components/ui/select-pill";
import { SyncRunStatusBadge } from "@/components/ui/sync-status-badge";
import { Td, Th, WhiteTable, WhiteTableHead } from "@/components/ui/white-table";
import { useSyncRuns } from "@/hooks/use-tally-data";
import { entityLabel, failureText } from "@/lib/agent-text";
import type { SyncHealth } from "@/lib/domain-types";

const when = (iso: string): string => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const ROW = "border-t border-border first:border-0";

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
    <div className="space-y-6 pt-5">
      <section aria-label="Reading history">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">Reading history</h3>
          <div className="flex flex-wrap gap-2">
            <SelectPill aria-label="Kind of record" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Every kind</option>
              {kinds.map((k) => <option key={k} value={k}>{entityLabel(k)}</option>)}
            </SelectPill>
            <SelectPill aria-label="Result" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Every result</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </SelectPill>
          </div>
        </div>
        <WhiteTable dense wide label="Reading history table" className="max-h-96">
          <WhiteTableHead><Th>Kind</Th>{many && <Th>Company</Th>}<Th>Result</Th><Th>When</Th><Th className="text-right">Records</Th><Th>Reason</Th></WhiteTableHead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={ROW}>
                <Td className="font-semibold text-foreground">{entityLabel(r.entity_type)}</Td>
                {many && <Td className="text-muted-foreground">{r.company_name}</Td>}
                <Td><SyncRunStatusBadge status={r.status} /></Td>
                <Td className="num whitespace-nowrap text-muted-foreground">{when(r.started_at)}</Td>
                <Td className="num text-right">{r.records_synced.toLocaleString("en-IN")}</Td>
                <Td className="text-muted-foreground">{r.status === "failed" ? failureText(r.error_message).text : ""}</Td>
              </tr>
            ))}
            {shown.length === 0 && <tr><Td colSpan={6} className="py-8 text-center text-muted-foreground">{isError && !runs ? "The history could not be read" : !runs ? "Loading" : "Nothing here"}</Td></tr>}
          </tbody>
        </WhiteTable>
      </section>
      <div className="grid gap-6 xl:grid-cols-2 xl:gap-4 [&>*]:min-w-0">
        <section aria-label="Positions">
          <h3 className="text-sm font-bold text-foreground">Positions</h3>
          <p className="mb-3 mt-1 text-xs text-muted-foreground">The last change number read from Tally (AlterID), per kind of record.</p>
          <WhiteTable dense label="Positions table" className="max-h-80">
            <WhiteTableHead><Th>Kind</Th>{many && <Th>Company</Th>}<Th className="text-right">AlterID</Th><Th>Checked</Th></WhiteTableHead>
            <tbody>
              {checkpoints.filter((c) => c.entity_type !== "balances").map((c) => (
                <tr key={c.id} className={ROW}>
                  <Td className="font-semibold text-foreground">{entityLabel(c.entity_type)}</Td>
                  {many && <Td className="text-muted-foreground">{c.company_name}</Td>}
                  <Td className="num text-right">{c.last_alter_id}</Td>
                  <Td className="num whitespace-nowrap text-muted-foreground">{c.last_synced_at ? when(c.last_synced_at) : "Never"}</Td>
                </tr>
              ))}
              {checkpoints.length === 0 && <tr><Td colSpan={4} className="py-8 text-center text-muted-foreground">Nothing read yet</Td></tr>}
            </tbody>
          </WhiteTable>
        </section>
        <ActivityLog />
      </div>
    </div>
  );
}
