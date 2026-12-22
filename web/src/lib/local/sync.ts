import type { SyncHealth, SyncRun } from "@/lib/domain-types";
import { agentCall } from "./client";
import type { Scope } from "./serve";

type Status = "ok" | "stale" | "failing" | "never";
type Entity = { entity: string; lastAlterId: number; checkpointAt: string | null; lastRunAt: string | null; lastRunStatus: "ok" | "error" | null; lastRunRecords: number; lastError: string | null };
export type AgentHealth = {
  status: Status;
  companies: { companyId: number; name: string; status: Status; lastSyncAt: string | null; lastError: { at: string; entity: string; message: string } | null; entities: Entity[]; skipped: { entity: string; count: number }[]; counts: Record<string, number> }[];
  recentErrors: { companyId: number; entity: string; at: string; message: string }[];
};

/**
 * What the site shows of the agent's sync health. The agent keeps the latest run per entity, not a history, so the "runs" are those
 * latest runs plus recent errors. An entity whose latest run failed is in both lists: it is one failure, not two.
 */
export function shapeSync(h: AgentHealth, scope: Scope, now = new Date()): { runs: SyncRun[]; counts: Record<string, number>; health: SyncHealth } {
  const cs = scope === "all" ? h.companies : h.companies.filter((c) => c.companyId === scope);
  const runs: SyncRun[] = [];
  const checkpoints: SyncHealth["checkpoints"] = [];
  const seen = new Set<string>();
  const key = (companyId: number, entity: string, at: string) => `${companyId}|${entity}|${at}`;
  let id = 1;
  for (const c of cs) {
    for (const e of c.entities) {
      checkpoints.push({ id: id++, company_name: c.name, entity_type: e.entity, last_alter_id: e.lastAlterId, last_synced_at: e.checkpointAt });
      if (e.lastRunAt === null) continue;
      const failed = e.lastRunStatus === "error";
      if (failed) seen.add(key(c.companyId, e.entity, e.lastRunAt));
      runs.push({ id: id++, company_name: c.name, entity_type: e.entity, started_at: e.lastRunAt, finished_at: e.lastRunAt, status: failed ? "failed" : "completed", records_synced: e.lastRunRecords, error_message: e.lastError });
    }
  }
  for (const e of h.recentErrors) {
    const c = cs.find((x) => x.companyId === e.companyId);
    if (c === undefined || seen.has(key(e.companyId, e.entity, e.at))) continue;
    runs.push({ id: id++, company_name: c.name, entity_type: e.entity, started_at: e.at, finished_at: e.at, status: "failed", records_synced: 0, error_message: e.message });
  }
  runs.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const counts: Record<string, number> = {};
  for (const c of cs) for (const [k, v] of Object.entries(c.counts)) counts[k] = (counts[k] ?? 0) + v;
  const has = (s: Status) => cs.some((c) => c.status === s);
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const todays = runs.filter((r) => Date.parse(r.started_at) >= midnight.getTime());
  const newest = (a: string | null, b: string | null) => (a === null ? b : b === null || a > b ? a : b);
  return {
    runs, counts,
    health: {
      status: has("failing") ? "failing" : has("stale") ? "degraded" : has("ok") ? "healthy" : "unknown",
      // One company read a minute ago must not make another, failing one look new.
      lastSyncAt: cs.filter((c) => c.status === "failing" && c.lastSyncAt !== null).map((c) => c.lastSyncAt).sort()[0] ?? cs.reduce<string | null>((t, c) => newest(t, c.lastSyncAt), null),
      companies: cs.map((c) => ({ name: c.name, status: c.status, lastSyncAt: c.lastSyncAt, lastError: c.lastError, skipped: c.skipped.reduce((n, s) => n + s.count, 0) })),
      checkpoints,
      failedToday: todays.filter((r) => r.status === "failed").length,
    },
  };
}

export async function syncData(scope: Scope) {
  return shapeSync(await agentCall<AgentHealth>("sync-health"), scope);
}
