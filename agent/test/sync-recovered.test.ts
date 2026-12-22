import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openReader } from "../src/main/query";
import type { QueryApi } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: QueryApi & { close(): void };
beforeEach(() => {
  fx = seed();
  q = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
});
afterEach(() => {
  q.close();
  fx.close();
});
const acme = () => q.syncHealth().companies.find((c) => c.name === "Acme Ltd")!;
const okRuns = () => (fx.store.selectAll("SELECT count(*) AS n FROM sync_runs WHERE company_id = ? AND status = 'ok'", fx.ids.acme)[0] as { n: number }).n;

describe("a poll that found nothing new", () => {
  it("clears an earlier failure of that entity", () => {
    fx.store.recordFailure("g-acme", "ledgers", "TallyUnreachable");
    expect(acme().status).toBe("failing");
    fx.store.recordChecked("g-acme", "ledgers");
    expect(acme().status).not.toBe("failing");
    expect(acme().lastError).toBeNull();
  });
  it("does not clear the failure of another entity", () => {
    fx.store.recordFailure("g-acme", "vouchers", "TallyTimeout");
    fx.store.recordChecked("g-acme", "ledgers");
    expect(acme()).toMatchObject({ status: "failing", lastError: { entity: "vouchers" } });
  });
  it("moves the last-synced time on, without adding a row each time", () => {
    fx.raw("UPDATE sync_runs SET finished_at = '2020-01-01T00:00:00.000Z'");
    fx.raw("UPDATE sync_checkpoints SET updated_at = '2020-01-01T00:00:00.000Z'");
    expect(q.companies().find((c) => c.name === "Acme Ltd")?.lastSyncAt).toBe("2020-01-01T00:00:00.000Z");
    const before = okRuns();
    for (let i = 0; i < 5; i++) fx.store.recordChecked("g-acme", "ledgers");
    expect(okRuns()).toBe(before);
    for (const at of [q.companies().find((c) => c.name === "Acme Ltd")?.lastSyncAt, acme().lastSyncAt, q.kpis({ company: fx.ids.acme }).companies[0]?.lastSyncAt])
      expect(Date.parse(at ?? "")).toBeGreaterThan(Date.parse("2026-01-01"));
  });
  it("a company never synced stays never synced", () => {
    fx.store.recordChecked("g-delta", "ledgers");
    expect(q.companies().find((c) => c.name === "Delta New")).toMatchObject({ hasData: false, lastSyncAt: null });
  });
  it("an unknown company is ignored", () => expect(() => fx.store.recordChecked("nope", "ledgers")).not.toThrow());
});

describe("how fresh the figures are said to be", () => {
  it("while vouchers fail, a good read of something else does not make them look new", () => {
    fx.raw("UPDATE sync_checkpoints SET updated_at = '2026-12-01T00:00:00.000Z'");
    fx.store.recordFailure("g-acme", "vouchers", "TallyTimeout");
    fx.store.recordChecked("g-acme", "ledger_groups");
    expect(acme()).toMatchObject({ status: "failing", lastSyncAt: "2026-12-01T00:00:00.000Z" });
    fx.store.recordChecked("g-acme", "vouchers");
    expect(Date.parse(acme().lastSyncAt ?? "")).toBeGreaterThan(Date.parse("2026-12-02"));
  });
  it("balances are their own part: a clean ledgers read does not clear their failure, a good refresh does", () => {
    fx.store.recordFailure("g-acme", "balances", "TallyTimeout");
    fx.store.recordChecked("g-acme", "ledgers");
    expect(acme()).toMatchObject({ status: "failing", lastError: { entity: "balances" } });
    fx.store.recordChecked("g-acme", "balances");
    expect(acme().status).not.toBe("failing");
  });
});

describe("records that could not be read", () => {
  it("are counted once each, and go when the record is read well", () => {
    fx.store.recordSkipped("g-acme", "units", ["Nos", "Kg", ""]);
    fx.store.recordSkipped("g-acme", "units", ["Nos"]);
    expect(acme().skipped).toEqual([{ entity: "units", count: 3 }]);
    fx.store.writeBatch({ company_guid: "g-acme", entity: "units", records: [{ name: "Nos", guid: "u9", alter_id: 9 }], max_alter_id: 9 });
    expect(acme().skipped).toEqual([{ entity: "units", count: 2 }]);
  });
  it("a company with none says so", () => expect(acme().skipped).toEqual([]));
});
