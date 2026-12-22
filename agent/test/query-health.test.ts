import { afterEach, describe, expect, it } from "vitest";
import { QueryInputError, openReader } from "../src/main/query";
import type { QueryApi } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: (QueryApi & { close(): void }) | undefined;
afterEach(() => {
  q?.close();
  q = undefined;
  fx?.close();
});
/** Seeded runs finish "5 minutes ago" so freshness does not depend on the wall clock. */
function open(now = NOW) {
  fx = seed();
  fx.raw("UPDATE sync_runs SET started_at = '2026-12-19T09:55:00.000Z', finished_at = '2026-12-19T09:55:00.000Z'");
  fx.raw("UPDATE sync_checkpoints SET updated_at = '2026-12-19T09:55:00.000Z'");
  q = openReader({ path: fx.path, keyHex: KEY, now: () => now });
  return q;
}
const co = (h: ReturnType<QueryApi["syncHealth"]>, id: number) => h.companies.find((c) => c.companyId === id)!;

describe("sync health", () => {
  it("fresh data is ok; a company that never synced is 'never'; the worst status wins overall", () => {
    const h = open().syncHealth();
    expect(h.checkedAt).toBe(NOW.toISOString());
    expect(h.staleAfterMs).toBe(15 * 60_000);
    expect(co(h, fx.ids.acme)).toMatchObject({ status: "ok", name: "Acme Ltd", lastSyncAt: "2026-12-19T09:55:00.000Z", lastError: null });
    expect(co(h, fx.ids.delta)).toMatchObject({ status: "never", lastSyncAt: null, entities: [] });
    expect(h.status).toBe("never");
  });

  it("all companies fresh gives overall ok", () => {
    const qq = open();
    fx.store.writeBatch({ company_guid: "g-delta", entity: "ledgers", records: [], max_alter_id: 0 });
    fx.raw("UPDATE sync_runs SET finished_at = '2026-12-19T09:59:00.000Z' WHERE company_id = ?", fx.ids.delta);
    expect(qq.syncHealth().status).toBe("ok");
  });

  it("older than the stale limit is stale; the limit can be set", () => {
    const qq = open(new Date("2026-12-19T10:30:00Z"));
    expect(co(qq.syncHealth(), fx.ids.acme).status).toBe("stale");
    expect(co(qq.syncHealth({ staleAfterMs: 60 * 60_000 }), fx.ids.acme).status).toBe("ok");
  });

  it("the header-only 'companies' run does not count as data freshness", () => {
    const qq = open();
    fx.store.writeBatch({ company_guid: "g-delta", entity: "companies", records: [{ guid: "g-delta", name: "Delta New" }] as never, max_alter_id: 1 });
    expect(co(qq.syncHealth(), fx.ids.delta)).toMatchObject({ status: "never", lastSyncAt: null });
  });

  it("an entity whose latest run failed makes the company failing, with the message", () => {
    const qq = open();
    fx.store.recordFailure("g-beta", "ledgers", "Tally did not answer");
    const b = co(qq.syncHealth(), fx.ids.beta);
    expect(b.status).toBe("failing");
    expect(b.lastError).toMatchObject({ entity: "ledgers", message: "Tally did not answer" });
    expect(b.lastError!.at).toMatch(/^\d{4}-/);
    expect(qq.syncHealth().status).toBe("failing");
    const e = b.entities.find((x) => x.entity === "ledgers")!;
    expect(e).toMatchObject({ lastRunStatus: "error", lastError: "Tally did not answer" });
  });

  it("a later good run clears the failure", () => {
    const qq = open();
    fx.store.recordFailure("g-beta", "ledgers", "boom");
    fx.store.writeBatch({ company_guid: "g-beta", entity: "ledgers", records: [], max_alter_id: 10 });
    const b = co(qq.syncHealth(), fx.ids.beta);
    expect(b.status).not.toBe("failing");
    expect(b.lastError).toBeNull();
  });

  it("a never-synced company with only failures is failing, not never", () => {
    const qq = open();
    fx.store.recordFailure("g-delta", "vouchers", "Tally is closed");
    expect(co(qq.syncHealth(), fx.ids.delta).status).toBe("failing");
  });

  it("per entity: checkpoint, last run, record count", () => {
    const h = open().syncHealth();
    const e = co(h, fx.ids.acme).entities.find((x) => x.entity === "ledgers")!;
    expect(e).toMatchObject({ lastAlterId: 10, lastRunStatus: "ok", lastRunRecords: 11, lastRunAt: "2026-12-19T09:55:00.000Z", lastError: null });
    expect(e.checkpointAt).toMatch(/^\d{4}-/);
    expect(co(h, fx.ids.acme).entities.map((x) => x.entity)).toEqual(["ledger_groups", "ledgers", "purchase_orders", "stock_items", "vouchers"]);
  });

  it("how many rows are stored", () => {
    const c = co(open().syncHealth(), fx.ids.acme);
    expect(c.counts).toMatchObject({ ledgers: 11, vouchers: 9, stockItems: 2, purchaseOrders: 5, ledgerGroups: 6 });
  });

  it("recent errors, newest first, across companies", () => {
    const qq = open();
    fx.store.recordFailure("g-beta", "ledgers", "first");
    fx.store.recordFailure("g-gamma", "vouchers", "second");
    const h = qq.syncHealth();
    expect(h.recentErrors.map((e) => e.message)).toEqual(["second", "first"]);
    expect(h.recentErrors[0]).toMatchObject({ companyId: fx.ids.gamma, entity: "vouchers" });
  });

  it("recent errors are capped", () => {
    const qq = open();
    for (let i = 0; i < 40; i++) fx.store.recordFailure("g-beta", "ledgers", `e${i}`);
    expect(qq.syncHealth().recentErrors).toHaveLength(20);
  });

  it("rejects a bad stale limit", () => {
    const qq = open();
    for (const v of [0, -1, 1.5, NaN, "5" as unknown as number, 8 * 86_400_000]) expect(() => qq.syncHealth({ staleAfterMs: v })).toThrow(QueryInputError);
  });
});
