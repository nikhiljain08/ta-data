import { describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { Controller, type AgentState, type ControllerDeps } from "../src/main/controller";
import { FakeClock } from "../src/sched/clock";
import { Governor } from "../src/sched/governor";
import { SyncStore } from "../src/sync/store";
import type { Batch } from "../src/sync/runner";
import { TallyTimeout, TallyUnreachable } from "../src/tally/errors";

const cfg = (o: Partial<AgentConfig> = {}): AgentConfig => ({ ...DEFAULTS, minGapMs: 0, backoffMs: [0, 0, 0, 0], sliceStart: 0, ...o });
const EMPTY = "<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>";
const company = (name: string, guid: string, from = "20240401") =>
  `<COMPANY NAME="${name}"><GUID>${guid}</GUID><STARTINGFROM>${from}</STARTINGFROM></COMPANY>`;
const wrap = (inner: string) => `<ENVELOPE><BODY><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const NOW = Date.UTC(2024, 5, 15, 12, 0, 0); // 15 June 2024, 12:00 UTC

interface Opts {
  cfg?: Partial<AgentConfig>;
  respond?: (xml: string, call: number) => string | Error;
  initialHours?: { fromHour: number; toHour: number };
  hourOf?: (ms: number) => number;
  holdUpload?: () => Promise<void>;
  failSink?: boolean;
  balances?: ControllerDeps["balances"];
  stockHistory?: ControllerDeps["stockHistory"];
}

function setup(o: Opts = {}) {
  const c = cfg(o.cfg);
  const clock = new FakeClock();
  clock.jump(NOW);
  const sent: string[] = [];
  const respond =
    o.respond ??
    ((xml: string) => (xml.includes("<TYPE>Company</TYPE>") ? wrap(company("Acme", "g-acme")) : xml.includes("<TYPE>Unit</TYPE>") ? wrap(`<UNIT NAME="Nos"><GUID>u1</GUID><ALTERID>7</ALTERID></UNIT>`) : EMPTY));
  const tally = {
    send: async (xml: string) => {
      sent.push(xml);
      const r = respond(xml, sent.length);
      if (r instanceof Error) throw r;
      return r;
    },
  };
  const governor = new Governor(c, clock);
  const store = new SyncStore(":memory:");
  const uploaded: Batch[] = [];
  const failures: { guid: string; entity: string; message: string }[] = [];
  const checked: { guid: string; entity: string }[] = [];
  let selection: string[] | null = null;
  const deps: ControllerDeps = {
    tally,
    governor,
    store,
    cfg: c,
    clock,
    onChecked: (guid, entity) => void checked.push({ guid, entity }),
    onFailure: (guid, entity, message) => void failures.push({ guid, entity, message }),
    sink: async (b) => {
      if (o.failSink) throw new Error("disk full");
      uploaded.push(b);
      await o.holdUpload?.();
    },
    selection: { load: () => selection, save: (g) => void (selection = g) },
    initialHours: o.initialHours,
    hourOf: o.hourOf,
    balances: o.balances,
    stockHistory: o.stockHistory,
  };
  const ctl = new Controller(deps);
  const states: AgentState[] = [];
  ctl.on("state", (s) => states.push(s as AgentState));
  return { ctl, clock, sent, store, uploaded, failures, checked, states, setSelection: (g: string[]) => void (selection = g), governor };
}

const requestsFor = (sent: string[], type: string) => sent.filter((x) => x.includes(`<TYPE>${type}</TYPE>`)).length;

describe("canRestart", () => {
  it("is true when idle and false while a batch is being written", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => void (release = r));
    const t = setup({ holdUpload: () => gate });
    expect(t.ctl.canRestart()).toBe(true);
    t.ctl.start();
    await t.clock.advance(1000);
    await t.ctl.chooseCompanies(["g-acme"]);
    await t.clock.advance(1000);
    expect(t.uploaded.length).toBeGreaterThan(0);
    expect(t.ctl.canRestart()).toBe(false);
    release();
    await t.clock.advance(1000);
    t.ctl.stop();
  });
});

describe("Controller states", () => {
  it("goes choose-companies, syncing, idle", async () => {
    const t = setup();
    t.ctl.start();
    await t.clock.advance(1000);
    expect(t.ctl.state).toBe("choose-companies");
    await t.ctl.chooseCompanies(["g-acme"]);
    await t.clock.advance(1000);
    expect(t.states).toEqual(["choose-companies", "syncing", "idle"]);
    expect(t.ctl.state).toBe("idle");
    // one window per entity (9), plus a Company check before and after choosing
    expect(t.sent.length).toBe(2 + 9);
    expect(t.store.isInitialDone("Acme")).toBe(true);
    // every window read to its end is reported, also the ones with nothing in them (no batch is written for those)
    expect(t.uploaded.some((b) => b.entity === "godowns")).toBe(false);
    expect(t.checked).toContainEqual({ guid: "g-acme", entity: "godowns" });
    expect(new Set(t.checked.map((x) => x.entity)).size).toBe(9);
    expect(t.uploaded.some((b) => b.entity === "units" && b.company_guid === "g-acme" && b.max_alter_id === 7)).toBe(true);
    t.ctl.stop();
  });

  it("a saved selection goes straight to syncing", async () => {
    const t = setup();
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1000);
    expect(t.states).toEqual(["syncing", "idle"]);
    t.ctl.stop();
  });
});

describe("Tally detection", () => {
  it("keeps tally-not-found and backs off instead of looping tightly", async () => {
    const t = setup({ cfg: { backoffMs: [30_000, 60_000, 120_000, 300_000] }, respond: () => new TallyUnreachable("refused") });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(0);
    expect(t.ctl.state).toBe("tally-not-found");
    const first = t.sent.length;
    expect(first).toBe(1);
    await t.clock.advance(10_000);
    expect(t.sent.length).toBe(first); // no retry before the backoff has passed
    await t.clock.advance(60_000);
    expect(t.sent.length).toBe(2);
    expect(t.ctl.state).toBe("tally-not-found");
    await t.clock.advance(60_000);
    expect(t.sent.length).toBeLessThanOrEqual(3);
    t.ctl.stop();
  });

  it("recovers when Tally appears", async () => {
    let up = false;
    const t = setup({
      cfg: { backoffMs: [5_000] },
      respond: (xml) => (!up ? new TallyUnreachable("refused") : xml.includes("<TYPE>Company</TYPE>") ? wrap(company("Acme", "g-acme")) : EMPTY),
    });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1000);
    expect(t.ctl.state).toBe("tally-not-found");
    up = true;
    await t.clock.advance(10_000);
    expect(t.ctl.state).toBe("idle");
    t.ctl.stop();
  });

  it("an open Tally with no company is tally-not-found", async () => {
    const t = setup({ respond: () => EMPTY });
    t.ctl.start();
    await t.clock.advance(1000);
    expect(t.ctl.state).toBe("tally-not-found");
    t.ctl.stop();
  });

  it("shows tally-busy after repeated timeouts", async () => {
    const t = setup({ cfg: { backoffMs: [1_000, 1_000, 1_000, 1_000] }, respond: () => new TallyTimeout("slow") });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(60_000);
    expect(t.ctl.state).toBe("tally-busy");
    expect(t.governor.state).toBe("busy");
    t.ctl.stop();
  });

  it("shows tally-busy when the governor gives up in the middle of a sync", async () => {
    let n = 0;
    const t = setup({
      cfg: { backoffMs: [1_000, 1_000, 1_000, 1_000] },
      respond: (xml) => {
        if (xml.includes("<TYPE>Company</TYPE>")) return wrap(company("Acme", "g-acme"));
        n++;
        return n <= 3 ? new TallyTimeout("slow") : EMPTY;
      },
    });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(5_000);
    expect(t.states).toContain("tally-busy");
    t.ctl.stop();
  });
});

describe("pause and resume", () => {
  it("pause stops the runner and resume continues it", async () => {
    const t = setup({ cfg: { minGapMs: 10_000 } });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(30_000);
    t.ctl.pause();
    expect(t.ctl.state).toBe("paused");
    await t.clock.advance(20_000);
    const n = t.sent.length;
    await t.clock.advance(300_000);
    expect(t.sent.length).toBe(n);
    t.ctl.resume();
    await t.clock.advance(300_000);
    expect(t.sent.length).toBeGreaterThan(n);
    t.ctl.stop();
  });
});

describe("initial-sync hours and steady poll", () => {
  const hours = { fromHour: 22, toHour: 6 };

  it("holds initial windows outside the allowed hours but still runs steady for finished companies", async () => {
    let hour = 12;
    const t = setup({ initialHours: hours, hourOf: () => hour, cfg: { steadyPollMs: 300_000 } });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(requestsFor(t.sent, "Unit")).toBe(0);
    expect(t.store.isInitialDone("Acme")).toBe(false);
    expect(t.ctl.state).toBe("idle");
    hour = 23;
    await t.clock.advance(300_000);
    expect(t.store.isInitialDone("Acme")).toBe(true);
    // now outside hours again: steady still runs
    hour = 12;
    const units = requestsFor(t.sent, "Unit");
    await t.clock.advance(300_000);
    expect(requestsFor(t.sent, "Unit")).toBeGreaterThan(units);
    t.ctl.stop();
  });

  it("polls every steadyPollMs after the initial sync is done", async () => {
    const t = setup({ cfg: { steadyPollMs: 300_000 } });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(t.store.isInitialDone("Acme")).toBe(true);
    const polls = () => requestsFor(t.sent, "Company");
    expect(polls()).toBe(1);
    await t.clock.advance(298_000);
    expect(polls()).toBe(1);
    await t.clock.advance(2_000);
    expect(polls()).toBe(2);
    await t.clock.advance(300_000);
    expect(polls()).toBe(3);
    // every steady round asks for the same undated windows again (the runner narrows them by AlterID)
    expect(t.sent.some((x) => x.includes("<SVFROMDATE>") && !x.includes("<TYPE>Data</TYPE>"))).toBe(false);
    t.ctl.stop();
  });

  it("syncNow runs a cycle without waiting for the poll", async () => {
    const t = setup({ cfg: { steadyPollMs: 300_000 } });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1_000);
    const n = requestsFor(t.sent, "Company");
    t.ctl.syncNow();
    await t.clock.advance(1_000);
    expect(requestsFor(t.sent, "Company")).toBe(n + 1);
    t.ctl.stop();
  });
});

describe("Rule 0", () => {
  it("every request the controller sends is an Export", async () => {
    const t = setup();
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(5_000);
    expect(t.sent.length).toBeGreaterThan(5);
    for (const x of t.sent) expect(x.split("<TALLYREQUEST>").length - 1).toBe(1), expect(x).toContain("<TALLYREQUEST>Export</TALLYREQUEST>");
    t.ctl.stop();
  });
});

describe("failed windows", () => {
  it("reports a window that failed before reaching the sink, by class name only", async () => {
    const t = setup({ respond: (xml) => (xml.includes("<TYPE>Company</TYPE>") ? wrap(company("Acme", "g-acme")) : new TallyTimeout("slow at C:\\secret")) });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(5_000);
    expect(t.failures.length).toBeGreaterThan(0);
    expect(t.failures[0]).toEqual({ guid: "g-acme", entity: expect.any(String), message: "TallyTimeout" });
    t.ctl.stop();
  });

  it("does not report it again when the sink failed (the store already recorded that)", async () => {
    const t = setup({ failSink: true });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(5_000);
    expect(t.failures).toEqual([]);
    t.ctl.stop();
  });
});

describe("balance refresh", () => {
  it("runs after the masters of a first sync and again only when vouchers changed", async () => {
    const applied: string[] = [];
    const t = setup({ balances: { groups: () => ["Sundry Debtors"], groupsOf: () => ["Sundry Debtors"], apply: (g, d) => void applied.push(`${g}:${d.stock?.size ?? -1}`) } });
    t.ctl.start();
    await t.clock.advance(1000);
    await t.ctl.chooseCompanies(["g-acme"]);
    await t.clock.advance(1000);
    expect(applied.length).toBeGreaterThanOrEqual(1);
    expect(t.sent.some((x) => x.includes("<ID>Group Summary</ID>"))).toBe(true);
    expect(t.sent.some((x) => x.includes("<ID>Stock Summary</ID>"))).toBe(true);
    t.ctl.stop();
  });

  it("one company's failed balances do not stop the next company's", async () => {
    const applied: string[] = [];
    const t = setup({
      respond: (xml) => (xml.includes("<TYPE>Company</TYPE>") ? wrap(company("Acme", "g-acme") + company("Beta", "g-beta")) : EMPTY),
      balances: { groups: () => [], groupsOf: () => [], apply: (g) => {
        if (g === "g-acme") throw new Error("cannot store");
        applied.push(g);
      } },
    });
    t.ctl.start();
    await t.clock.advance(1000);
    await t.ctl.chooseCompanies(["g-acme", "g-beta"]);
    await t.clock.advance(1000);
    expect(applied).toContain("g-beta");
    expect(t.checked).toContainEqual({ guid: "g-beta", entity: "balances" });
    expect(t.checked).not.toContainEqual({ guid: "g-acme", entity: "balances" });
    expect(t.failures).toContainEqual({ guid: "g-acme", entity: "balances", message: "Error" });
    t.ctl.stop();
  });

  it("reads the Stock Summary once more when it was never noted as read", async () => {
    let synced = false;
    const t = setup({ balances: { groups: () => [], groupsOf: () => [], stockSynced: () => synced, apply: () => {} } });
    t.store.setInitialDone("Acme");
    t.store.markRefreshed("Acme");
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.ctl.chooseCompanies(["g-acme"]);
    await t.clock.advance(1000);
    const n = t.sent.filter((x) => x.includes("<ID>Stock Summary</ID>")).length;
    expect(n).toBeGreaterThanOrEqual(1);
    t.ctl.stop();
  });
});

describe("stock history", () => {
  const dates = (sent: string[]): (string | undefined)[] => sent.filter((x) => x.includes("<ID>Stock Summary</ID>")).map((x) => /<SVTODATE>(\d+)</.exec(x)?.[1]);
  const run = async (o: { needed?: boolean; respond?: Opts["respond"]; cfg?: Partial<AgentConfig> } = {}) => {
    const saved = new Map<string, number>();
    const t = setup({ cfg: { steadyPollMs: 60_000, ...o.cfg }, respond: o.respond, stockHistory: { needed: () => o.needed ?? true, have: () => [...saved.keys()], save: (_g, d, s) => void saved.set(d, s.size) } });
    t.store.setInitialDone("Acme");
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1000);
    return { t, saved };
  };

  it("reads three past days per cycle, the opening stock first, and stops when all are there", async () => {
    const { t, saved } = await run();
    expect(dates(t.sent)).toEqual(["20240331", "20240531", "20240430"]);
    // Books from 1 April 2024 and today 15 June 2024: nothing more to read.
    await t.clock.advance(180_000);
    expect(saved.size).toBe(3);
    expect(dates(t.sent)).toHaveLength(3);
    t.ctl.stop();
  });
  it("asks nothing for a company without stock items", async () => {
    const { t } = await run({ needed: false });
    expect(dates(t.sent)).toEqual([]);
    t.ctl.stop();
  });
  it("a timeout stores nothing, is not repeated at once, and is not a balance failure", async () => {
    const { t, saved } = await run({ respond: (xml) => (xml.includes("<TYPE>Company</TYPE>") ? wrap(company("Acme", "g-acme")) : xml.includes("Stock Summary") ? new TallyTimeout("slow") : EMPTY) });
    await t.clock.advance(180_000);
    expect(saved.size).toBe(0);
    expect(new Set(dates(t.sent)).size).toBe(1);
    expect(t.failures).toEqual([]);
    t.ctl.stop();
  });
});
