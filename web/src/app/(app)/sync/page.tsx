"use client";

import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { useSyncHealth, useSyncRuns } from "@/hooks/use-tally-data";
import { SyncRunStatusBadge, SyncHealthIndicator } from "@/components/ui/sync-status-badge";
import { entityLabel, failureText, skippedText } from "@/lib/agent-text";
import { formatAgo } from "@/lib/format/date";
import { StatCard } from "@/components/ui/stat-card";
import { ListRowsSkeleton } from "@/components/ui/table-skeleton";
import { cn } from "@/lib/utils";
import { SyncAgentSection } from "@/components/agent/sync-panels";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

const CustomTooltip = ({ active, payload, label }: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-2.5 shadow-lg text-xs">
      <p className="text-muted-foreground mb-1.5">{label}</p>
      {payload.map((p: any) => ( // eslint-disable-line @typescript-eslint/no-explicit-any
        <div key={p.name} className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-sm" style={{ background: p.fill }} />
          <span className="text-muted-foreground capitalize">{p.name}:</span>
          <span className="num font-semibold text-foreground">{p.value.toLocaleString("en-IN")}</span>
        </div>
      ))}
    </div>
  );
};

export default function SyncCenterPage() {
  const { data: health, isLoading: healthLoading, isError: healthError } = useSyncHealth();
  const reduced = useReducedMotion() === true;
  const { data: runs = [], isLoading: runsLoading, isError: runsError } = useSyncRuns({ limit: 50 });
  const [entityFilter, setEntityFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");

  const entityTypes = Array.from(new Set(runs.map((r) => r.entity_type))).sort();

  const filtered = runs.filter(
    (r) => (!entityFilter || r.entity_type === entityFilter) && (!statusFilter || r.status === statusFilter)
  );

  const latest = new Map<string, number>();
  for (const r of runs) if (r.status === "completed") latest.set(r.entity_type, (latest.get(r.entity_type) ?? 0) + r.records_synced);
  const chartData = [...latest].map(([entity, records]) => ({ name: entityLabel(entity), records }));

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader
        title="Sync Center"
        subtitle="What TallySync is reading from Tally, and whether it is going well."
        freshness={health && <SyncHealthIndicator health={health} />}
        actions={<ReadOnlyBadge />}
      />

      <div className="mb-6"><SyncAgentSection /></div>

      {(healthError || runsError) && <StateBlock kind="error" title="The sync history could not be read" hint="Is TallySync running? This page tries again by itself." className="mb-6" />}

      {health?.companies.filter((c) => c.skipped > 0).map((c) => (
        <p key={c.name} role="note" className="mb-3 rounded-lg bg-warning px-4 py-2.5 text-sm text-warning">{c.name}: {skippedText(c.skipped)}. Open the records in Tally, check them and save them again.</p>
      ))}

      {/* Summary cards */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard label="Last successful sync" value={health ? formatAgo(health.lastSyncAt) : "Not known"} icon={Clock} loading={healthLoading} />
        <StatCard label="Failed today" value={health ? health.failedToday.toString() : "Not known"} icon={health?.failedToday ? AlertTriangle : CheckCircle2} loading={healthLoading} />
      </div>

      {/* Activity chart + checkpoints */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-6">
        <div className="lg:col-span-2 bg-card border border-border rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            Records in the latest read, by type
          </p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }} barSize={14}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
                <Bar isAnimationActive={!reduced} dataKey="records" name="Records" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Checkpoints</p>
          <div tabIndex={0} role="region" aria-label="Checkpoints" className="space-y-2 max-h-[220px] overflow-y-auto">
            {healthLoading ? (
              <ListRowsSkeleton count={5} />
            ) : (
            (health?.checkpoints ?? []).map((c) => (
              <div key={c.id} className="flex items-center justify-between text-xs py-1.5 border-b border-border/50 last:border-0">
                <span className="text-foreground font-medium">{entityLabel(c.entity_type)}</span>
                <div className="text-right">
                  <div className="num text-muted-foreground">alter_id {c.last_alter_id}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {c.last_synced_at ? formatDateTime(c.last_synced_at) : "never"}
                  </div>
                </div>
              </div>
            ))
            )}
            {!healthLoading && (!health?.checkpoints || health.checkpoints.length === 0) && (
              <p className="text-xs text-muted-foreground text-center py-6">{healthError && !health ? "Could not be read" : "No checkpoints recorded"}</p>
            )}
          </div>
        </div>
      </div>

      {/* Sync runs table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border gap-2">
          <p className="text-sm font-semibold text-foreground">Health: recent sync runs</p>
          <div className="flex gap-2">
            <select
              aria-label="Entity"
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              className="text-xs border border-border rounded-md px-2 py-1 bg-background text-foreground cursor-pointer"
            >
              <option value="">All entities</option>
              {entityTypes.map((t) => <option key={t} value={t}>{entityLabel(t)}</option>)}
            </select>
            <select
              aria-label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs border border-border rounded-md px-2 py-1 bg-background text-foreground cursor-pointer"
            >
              <option value="">All statuses</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                {["Type", "Status", "When", "Records", "Reason"].map((h, i) => (
                  <th scope="col" key={h} className={cn("text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-3 py-2", h === "Records" ? "text-right" : "text-left", i === 0 && "pl-4")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runsLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0">
                    {Array.from({ length: 5 }).map((__, c) => (
                      <td key={c} className="px-3 py-2.5">
                        <div className="h-3 bg-muted skeleton-shimmer rounded" style={{ width: c === 0 ? "60%" : "70%" }} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <>
                  {filtered.map((r) => (
                    <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-2.5 pl-4 font-medium text-foreground">{entityLabel(r.entity_type)}</td>
                      <td className="px-3 py-2.5"><SyncRunStatusBadge status={r.status} /></td>
                      <td className="px-3 py-2.5 text-muted-foreground font-mono">{formatDateTime(r.started_at)}</td>
                      <td className="px-3 py-2.5 text-right num">{r.records_synced.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{r.status === "failed" ? failureText(r.error_message).text : ""}</td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr><td colSpan={5} className="text-center py-10 text-muted-foreground">{runsError && !runs.length ? "Could not be read" : "No sync runs found"}</td></tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
