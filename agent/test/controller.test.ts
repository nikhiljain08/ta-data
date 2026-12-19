import { describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { Controller, type AgentState, type ControllerDeps } from "../src/main/controller";
import { MemoryTokenStore } from "../src/cloud/tokens";
import type { AgentSettings } from "../src/cloud/heartbeat";
import { FakeClock } from "../src/sched/clock";
import { Governor, type Mode } from "../src/sched/governor";
import { SyncStore } from "../src/sync/store";
import type { Batch } from "../src/sync/runner";
import { TallyTimeout, TallyUnreachable } from "../src/tally/errors";

const cfg = (o: Partial<AgentConfig> = {}): AgentConfig => ({ ...DEFAULTS, minGapMs: 0, backoffMs: [0, 0, 0, 0], ...o });
const EMPTY = "<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>";
const company = (name: string, guid: string, from = "20240401") =>
  `<COMPANY NAME="${name}"><GUID>${guid}</GUID><STARTINGFROM>${from}</STARTINGFROM></COMPANY>`;
const wrap = (inner: string) => `<ENVELOPE><BODY><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const NOW = Date.UTC(2024, 5, 15, 12, 0, 0); // 15 June 2024, 12:00 UTC

interface Opts {
  cfg?: Partial<AgentConfig>;
  respond?: (xml: string, call: number) => string | Error;
  settings?: () => AgentSettings;
  initialHours?: { fromHour: number; toHour: number };
  paired?: boolean;
  hourOf?: (ms: number) => number;
  holdUpload?: () => Promise<void>;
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
  const tokens = new MemoryTokenStore();
  if (o.paired !== false) tokens.set("tok-1234");
  const uploaded: Batch[] = [];
  const modes: Mode[] = [];
  let modeFn: () => Mode = () => "steady";
  let beats = 0;
  let selection: string[] | null = null;
  const pairs: string[] = [];
  const deps: ControllerDeps = {
    tally,
    governor,
    store,
    cfg: c,
    clock,
    tokens,
    pair: async (code) => {
      pairs.push(code);
      if (code === "bad") throw new Error("The code is invalid");
      tokens.set("tok-new1");
    },
    heartbeat: { tick: async () => { beats++; return (o.settings ?? (() => ({ paused: false, companies: [] })))(); } },
    makeUploader: (mode) => {
      modeFn = mode;
      return { send: async (b) => { modes.push(mode()); uploaded.push(b); await o.holdUpload?.(); } };
    },
    selection: { load: () => selection, save: (g) => void (selection = g) },
    initialHours: o.initialHours,
    heartbeatMs: 60_000,
    hourOf: o.hourOf,
  };
  const ctl = new Controller(deps);
  const states: AgentState[] = [];
  ctl.on("state", (s) => states.push(s as AgentState));
  return { ctl, clock, sent, store, tokens, uploaded, modes, states, pairs, beats: () => beats, mode: () => modeFn(), setSelection: (g: string[]) => void (selection = g), governor };
}

const requestsFor = (sent: string[], type: string) => sent.filter((x) => x.includes(`<TYPE>${type}</TYPE>`)).length;

describe("canRestart", () => {
  it("is true when idle and false while a batch is mid-upload", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => void (release = r));
    const t = setup({ paired: true, holdUpload: () => gate });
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
  it("starts unpaired when there is no token and does not talk to Tally", async () => {
    const t = setup({ paired: false });
    t.ctl.start();
    await t.clock.advance(1000);
    expect(t.ctl.state).toBe("unpaired");
    expect(t.sent).toEqual([]);
    t.ctl.stop();
  });

  it("a rejected code keeps it unpaired and rethrows", async () => {
    const t = setup({ paired: false });
    t.ctl.start();
    await expect(t.ctl.connect("bad")).rejects.toThrow("invalid");
    expect(t.ctl.state).toBe("unpaired");
    t.ctl.stop();
  });

  it("goes unpaired, choose-companies, syncing, idle", async () => {
    const t = setup({ paired: false });
    t.ctl.start();
    await t.ctl.connect("good");
    await t.clock.advance(1000);
    expect(t.ctl.state).toBe("choose-companies");
    expect(t.pairs).toEqual(["good"]);
    await t.ctl.chooseCompanies(["g-acme"]);
    await t.clock.advance(1000);
    expect(t.states).toEqual(["choose-companies", "syncing", "idle"]);
    expect(t.ctl.state).toBe("idle");
    // 7 master windows + 3 months x 2 dated entities, plus a Company check before and after choosing
    expect(t.sent.length).toBe(2 + 13);
    expect(t.store.isInitialDone("Acme")).toBe(true);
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

  it("uses one upload in flight (initial mode) during the initial sync, steady afterwards", async () => {
    const t = setup();
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(1000);
    expect(t.modes.length).toBeGreaterThan(0);
    expect(new Set(t.modes)).toEqual(new Set(["initial"]));
    expect(t.mode()).toBe("steady");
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

describe("pause and settings from the cloud", () => {
  it("a heartbeat with paused:true stops the runner within one tick", async () => {
    let paused = false;
    const t = setup({
      cfg: { minGapMs: 10_000 }, // each Tally request is spaced out, so the sync lasts many ticks
      settings: () => ({ paused, companies: [] }),
    });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(60_000);
    const before = t.sent.length;
    expect(before).toBeGreaterThan(2);
    expect(t.ctl.state).toBe("syncing");
    paused = true;
    await t.clock.advance(60_000); // one heartbeat tick
    expect(t.ctl.state).toBe("paused");
    const stopped = t.sent.length;
    await t.clock.advance(600_000);
    expect(t.sent.length).toBe(stopped);
    paused = false;
    await t.clock.advance(60_000);
    await t.clock.advance(600_000);
    expect(t.sent.length).toBeGreaterThan(stopped);
    t.ctl.stop();
  });

  it("local pause and resume work the same way", async () => {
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

  it("a company the cloud turns off is not synced; other fields are ignored", async () => {
    const t = setup({
      settings: () => ({ paused: false, companies: [{ guid: "g-acme", sync: false }], extra: "rm -rf" }) as AgentSettings,
    });
    t.setSelection(["g-acme"]);
    t.ctl.start();
    await t.clock.advance(5_000);
    expect(requestsFor(t.sent, "Unit")).toBe(0);
    expect(t.ctl.state).toBe("idle");
    t.ctl.stop();
  });

  it("a rejected token returns to unpaired", async () => {
    const t = setup();
    t.setSelection(["g-acme"]);
    const bad = { tick: async () => { throw new Error("token rejected"); } };
    (t.ctl as unknown as { d: { heartbeat: unknown } }).d.heartbeat = bad;
    t.ctl.start();
    await t.clock.advance(1_000);
    expect(t.ctl.state).toBe("unpaired");
    expect(t.tokens.get()).toBeNull();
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
    // steady requests only: masters and the current month, no old windows
    expect(t.sent.some((x) => x.includes("<SVFROMDATE>20240401"))).toBe(true);
    const lastRound = t.sent.slice(-8);
    expect(lastRound.every((x) => !x.includes("<SVFROMDATE>20240401</SVFROMDATE><SVTODATE>20240430"))).toBe(true);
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
