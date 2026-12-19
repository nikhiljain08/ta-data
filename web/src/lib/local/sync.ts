import { agentCall } from "./client";
import type { AgentCompany } from "./adapt";
import type { Scope } from "./serve";

type Entity = { entity: string; lastAlterId: number; checkpointAt: string | null; lastRunAt: string | null; lastRunStatus: "ok" | "error" | null; lastRunRecords: number; lastError: string | null };
type Health = {
  status: "ok" | "stale" | "failing" | "never";
  companies: { companyId: number; name: string; status: "ok" | "stale" | "failing" | "never"; entities: Entity[]; counts: Record<string, number> }[];
  recentErrors: { companyId: number; entity: string; at: string; message: string }[];
};

export type Run = {
  id: number; company_name: string; entity_type: string; started_at: string; finished_at: string | null;
  status: "running" | "completed" | "failed" | "partial"; records_synced: number; records_inserted: number; records_updated: number;
  records_skipped: number; error_message: string | null; parser_version: string; schema_version: string; duration_ms: number | null;
};

// The agent keeps the latest run per entity, not a history, so the "runs" are those latest runs plus recent errors.
export async function syncData(scope: Scope, _companies: AgentCompany[]) {
  const h = await agentCall<Health>("sync-health");
  const cs = scope === "all" ? h.companies : h.companies.filter((c) => c.companyId === scope);
  const runs: Run[] = [];
  const checkpoints: { id: number; company_name: string; entity_type: string; last_alter_id: number; last_synced_at: string | null }[] = [];
  let id = 1;
  for (const c of cs) {
    for (const e of c.entities) {
      checkpoints.push({ id: id, company_name: c.name, entity_type: e.entity, last_alter_id: e.lastAlterId, last_synced_at: e.checkpointAt });
      if (e.lastRunAt === null) { id++; continue; }
      runs.push({
        id: id++, company_name: c.name, entity_type: e.entity, started_at: e.lastRunAt, finished_at: e.lastRunAt,
        status: e.lastRunStatus === "error" ? "failed" : "completed", records_synced: e.lastRunRecords, records_inserted: e.lastRunRecords,
        records_updated: 0, records_skipped: 0, error_message: e.lastError, parser_version: "", schema_version: "", duration_ms: null,
      });
    }
  }
  for (const e of h.recentErrors.filter((x) => scope === "all" || x.companyId === scope)) {
    runs.push({
      id: id++, company_name: cs.find((c) => c.companyId === e.companyId)?.name ?? "", entity_type: e.entity, started_at: e.at, finished_at: e.at,
      status: "failed", records_synced: 0, records_inserted: 0, records_updated: 0, records_skipped: 0, error_message: e.message, parser_version: "", schema_version: "", duration_ms: null,
    });
  }
  runs.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const counts: Record<string, number> = {};
  for (const c of cs) for (const [k, v] of Object.entries(c.counts)) counts[k] = (counts[k] ?? 0) + v;
  const worst = cs.map((c) => c.status);
  const status = worst.includes("failing") ? "failing" : worst.includes("stale") ? "degraded" : worst.includes("ok") ? "healthy" : "unknown";
  const latest = runs[0] ?? null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todays = runs.filter((r) => Date.parse(r.started_at) >= today.getTime());
  return {
    runs, counts,
    health: {
      status: status as "healthy" | "degraded" | "failing" | "unknown",
      latestRun: latest, checkpoints,
      todayInserted: todays.reduce((s, r) => s + r.records_inserted, 0), todayUpdated: 0, todaySkipped: 0,
      todayRuns: todays.length, failedRuns: todays.filter((r) => r.status === "failed").length, parserVersion: "", schemaVersion: "",
    },
  };
}
