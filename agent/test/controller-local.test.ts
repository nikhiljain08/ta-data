import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { Controller, type ControllerDeps } from "../src/main/controller";
import { openStore, type LocalStore } from "../src/main/store/local-store";
import { FakeClock } from "../src/sched/clock";
import { Governor } from "../src/sched/governor";
import { SyncStore } from "../src/sync/store";
import type { Batch } from "../src/sync/runner";

const cfg: AgentConfig = { ...DEFAULTS, minGapMs: 0, backoffMs: [0, 0, 0, 0] };
const wrap = (inner: string) => `<ENVELOPE><BODY><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const EMPTY = wrap("");
const NOW = Date.UTC(2024, 5, 15, 12, 0, 0);
const KEY = "ab".repeat(32);

const respond = (xml: string): string =>
  xml.includes("<TYPE>Company</TYPE>")
    ? wrap(`<COMPANY NAME="Acme"><GUID>g-acme</GUID><STARTINGFROM>20240401</STARTINGFROM></COMPANY>`)
    : xml.includes("<TYPE>Unit</TYPE>")
      ? wrap(`<UNIT NAME="Nos"><GUID>u1</GUID><ALTERID>7</ALTERID></UNIT>`)
      : EMPTY;

const stores: LocalStore[] = [];
afterEach(() => void stores.splice(0).forEach((s) => s.close()));

function setup(extra: Partial<ControllerDeps> = {}) {
  const clock = new FakeClock();
  clock.jump(NOW);
  const sent: string[] = [];
  const deps: ControllerDeps = {
    tally: { send: async (xml) => (sent.push(xml), respond(xml)) },
    governor: new Governor(cfg, clock),
    store: new SyncStore(":memory:"),
    cfg,
    clock,
    selection: { load: () => ["g-acme"], save: () => {} },
    ...extra,
  };
  return { ctl: new Controller(deps), clock, sent, deps };
}

describe("Controller without the cloud (local mode)", () => {
  it("needs a sink or an uploader", () => {
    expect(() => setup()).toThrow(/sink/);
  });

  it("syncs with no token, no pairing and no heartbeat, and hands every batch to the sink", async () => {
    const batches: Batch[] = [];
    const t = setup({ sink: async (b) => void batches.push(b) });
    const states: string[] = [];
    t.ctl.on("state", (s) => states.push(String(s)));
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(states).toEqual(["syncing", "idle"]);
    expect(batches.some((b) => b.entity === "units" && b.company_guid === "g-acme" && b.max_alter_id === 7)).toBe(true);
    t.ctl.stop();
  });

  it("connect has nothing to pair with and says so", async () => {
    const t = setup({ sink: async () => {} });
    await expect(t.ctl.connect("123456")).rejects.toThrow(/not used/);
  });

  it("reports the open companies to onCompanies before the first batch is sent", async () => {
    const events: string[] = [];
    const t = setup({
      sink: async (b) => void events.push(`batch:${b.entity}`),
      onCompanies: (cs) => void events.push(`companies:${cs.map((c) => `${c.guid}|${c.name}|${c.booksFrom}`).join(",")}`),
    });
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(events[0]).toBe("companies:g-acme|Acme|20240401");
    expect(events.filter((e) => e.startsWith("batch:")).length).toBeGreaterThan(0);
    t.ctl.stop();
  });

  it("a failing sink leaves the window undone so it is repeated, and the agent keeps running", async () => {
    let fail = true;
    const batches: Batch[] = [];
    const t = setup({
      cfg: { ...cfg, steadyPollMs: 300_000 },
      sink: async (b) => {
        if (fail) throw new Error("disk full");
        batches.push(b);
      },
    });
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(t.deps.store.isInitialDone("Acme")).toBe(false);
    expect(batches).toEqual([]);
    fail = false;
    await t.clock.advance(300_000);
    expect(t.deps.store.isInitialDone("Acme")).toBe(true);
    expect(batches.length).toBeGreaterThan(0);
    t.ctl.stop();
  });

  it("canRestart is false while a store write is in progress", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => void (release = r));
    const t = setup({ sink: () => gate });
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(t.ctl.canRestart()).toBe(false);
    release();
    await t.clock.advance(1_000);
    t.ctl.stop();
  });
});

describe("Controller into the real encrypted store", () => {
  it("writes companies, rows and the AlterID checkpoint, and a second cycle changes nothing", async () => {
    const store = openStore({ path: join(mkdtempSync(join(tmpdir(), "ctl-store-")), "tally.db"), keyHex: KEY });
    stores.push(store);
    const t = setup({
      cfg: { ...cfg, steadyPollMs: 300_000 },
      sink: async (b) => void store.writeBatch(b),
      onCompanies: (cs) => cs.forEach((c) => store.upsertCompany(c)),
    });
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(store.selectAll("SELECT guid, name, books_from FROM companies")).toEqual([{ guid: "g-acme", name: "Acme", books_from: "20240401" }]);
    expect(store.selectAll("SELECT name, guid, alter_id FROM units")).toEqual([{ name: "Nos", guid: "u1", alter_id: 7 }]);
    expect(store.checkpoint("g-acme", "units")).toBe(7);
    const runs = (store.selectAll("SELECT count(*) AS n FROM sync_runs WHERE status = 'ok'")[0] as { n: number }).n;
    expect(runs).toBeGreaterThan(0);
    await t.clock.advance(300_000);
    expect(store.selectAll("SELECT count(*) AS n FROM units")).toEqual([{ n: 1 }]);
    expect(store.checkpoint("g-acme", "units")).toBe(7);
    t.ctl.stop();
  });
});
