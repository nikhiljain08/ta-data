import { LAST_SYNC } from "./kpis";
import type { Sql } from "./db";
import type { CompanySyncHealth, EntitySync, SyncHealth, SyncStatus } from "./types";

export const STALE_AFTER_MS_DEFAULT = 15 * 60_000;
const RECENT_ERRORS = 20;
const SEVERITY: Record<SyncStatus, number> = { ok: 0, stale: 1, never: 2, failing: 3 };

const COUNTS = `
  SELECT (SELECT count(*) FROM ledger_groups WHERE company_id = @c) AS ledgerGroups, (SELECT count(*) FROM ledgers WHERE company_id = @c) AS ledgers,
         (SELECT count(*) FROM units WHERE company_id = @c) AS units, (SELECT count(*) FROM stock_groups WHERE company_id = @c) AS stockGroups,
         (SELECT count(*) FROM godowns WHERE company_id = @c) AS godowns, (SELECT count(*) FROM voucher_types WHERE company_id = @c) AS voucherTypes,
         (SELECT count(*) FROM stock_items WHERE company_id = @c) AS stockItems, (SELECT count(*) FROM vouchers WHERE company_id = @c) AS vouchers,
         (SELECT count(*) FROM purchase_orders WHERE company_id = @c) AS purchaseOrders`;

/** Latest run per entity (by id) joined with the checkpoint. */
const ENTITIES = `
  SELECT e.entity AS entity, coalesce(k.last_alter_id, 0) AS last_alter_id, k.updated_at AS checkpoint_at,
         r.id AS run_id, coalesce(r.finished_at, r.started_at) AS run_at, r.status AS status, coalesce(r.records, 0) AS records, r.error AS error
    FROM (SELECT entity FROM sync_checkpoints WHERE company_id = @c UNION SELECT entity FROM sync_runs WHERE company_id = @c) e
    LEFT JOIN sync_checkpoints k ON k.company_id = @c AND k.entity = e.entity
    LEFT JOIN sync_runs r ON r.id = (SELECT max(id) FROM sync_runs WHERE company_id = @c AND entity = e.entity)
   ORDER BY e.entity`;

interface EntityRaw {
  entity: string; last_alter_id: number; checkpoint_at: string | null; run_id: number | null; run_at: string | null;
  status: "ok" | "error" | null; records: number; error: string | null;
}

export function syncHealth(sql: Sql, now: Date, staleAfterMs: number): SyncHealth {
  const cos = sql.all<{ id: number; name: string; last_sync_at: string | null }>(
    `SELECT c.id AS id, c.name AS name, ${LAST_SYNC} AS last_sync_at
       FROM companies c ORDER BY c.name COLLATE NOCASE, c.id`,
  );
  const companies: CompanySyncHealth[] = cos.map((c) => {
    const raw = sql.all<EntityRaw>(ENTITIES, { c: c.id });
    const entities: EntitySync[] = raw.map((e) => ({
      entity: e.entity, lastAlterId: e.last_alter_id, checkpointAt: e.checkpoint_at, lastRunAt: e.run_at, lastRunStatus: e.status,
      lastRunRecords: e.records, lastError: e.status === "error" ? e.error : null,
    }));
    // The company's current failure is the newest run among entities whose latest run failed.
    const failing = raw.filter((e) => e.status === "error").sort((a, b) => (b.run_id ?? 0) - (a.run_id ?? 0))[0];
    let status: SyncStatus;
    if (failing !== undefined) status = "failing";
    else if (c.last_sync_at === null) status = "never";
    else status = now.getTime() - Date.parse(c.last_sync_at) > staleAfterMs ? "stale" : "ok";
    return {
      companyId: c.id, name: c.name, status, lastSyncAt: c.last_sync_at,
      lastError: failing === undefined ? null : { at: failing.run_at ?? "", entity: failing.entity, message: failing.error ?? "" },
      entities,
      skipped: sql.all<{ entity: string; count: number }>("SELECT entity, count(*) AS count FROM skipped_records WHERE company_id = @c GROUP BY entity ORDER BY entity", { c: c.id }),
      counts: sql.get<Record<string, number>>(COUNTS, { c: c.id }) ?? {},
    };
  });
  const recentErrors = sql
    .all<{ company_id: number; entity: string; at: string; error: string | null }>(
      `SELECT company_id, entity, coalesce(finished_at, started_at) AS at, error FROM sync_runs WHERE status = 'error' ORDER BY id DESC LIMIT ${RECENT_ERRORS}`,
    )
    .map((r) => ({ companyId: r.company_id, entity: r.entity, at: r.at, message: r.error ?? "" }));
  const status = companies.reduce<SyncStatus>((w, c) => (SEVERITY[c.status] > SEVERITY[w] ? c.status : w), companies.length === 0 ? "never" : "ok");
  return { checkedAt: now.toISOString(), staleAfterMs, status, companies, recentErrors };
}
