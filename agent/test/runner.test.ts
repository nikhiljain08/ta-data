import { describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { FakeClock } from "../src/sched/clock";
import { Governor } from "../src/sched/governor";
import { Runner, type Batch } from "../src/sync/runner";
import type { Window } from "../src/sync/planner";
import { SyncStore } from "../src/sync/store";
import { TallyTimeout } from "../src/tally/errors";

// No pauses, so the real Governor runs without advancing the fake clock.
const cfg = (o: Partial<AgentConfig> = {}): AgentConfig => ({ ...DEFAULTS, minGapMs: 0, backoffMs: [0, 0, 0, 0], ...o });

const unitsXml = (ids: number[]): string =>
  `<ENVELOPE><BODY><DATA><COLLECTION>${ids
    .map((n) => `<UNIT NAME="u${n}"><GUID>g${n}</GUID><ALTERID>${n}</ALTERID></UNIT>`)
    .join("")}</COLLECTION></DATA></BODY></ENVELOPE>`;

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function setup(o: Partial<AgentConfig> = {}, respond: (xml: string, call: number) => string | Error = () => unitsXml(range(1, 450))) {
  const c = cfg(o);
  const sent: string[] = [];
  const tally = {
    send: async (xml: string) => {
      sent.push(xml);
      const r = respond(xml, sent.length);
      if (r instanceof Error) throw r;
      return r;
    },
  };
  const store = new SyncStore(":memory:");
  const batches: Batch[] = [];
  const state = { failAt: Infinity, doneWhenSinkCalled: [] as boolean[] };
  const w: Window = { company: "Acme", entity: "units" };
  const sink = async (b: Batch) => {
    state.doneWhenSinkCalled.push(store.isDone(w));
    if (batches.length + 1 >= state.failAt) {
      state.failAt = Infinity;
      throw new Error("cloud down");
    }
    batches.push(b);
  };
  const runner = new Runner({ tally, governor: new Governor(c, new FakeClock()), store, sink, cfg: c, guidOf: (n) => `guid-of-${n}` });
  return { runner, store, batches, sent, state, w };
}

describe("Runner.runWindow", () => {
  it("batches by uploadBatch, max_alter_id only on the last, markDone after the last sink", async () => {
    const t = setup();
    await t.runner.runWindow(t.w, "initial");
    expect(t.batches.map((b) => b.records.length)).toEqual([200, 200, 50]);
    expect(t.batches.map((b) => b.max_alter_id)).toEqual([0, 0, 450]);
    expect(t.batches.every((b) => b.company_guid === "guid-of-Acme" && b.entity === "units")).toBe(true);
    expect(t.state.doneWhenSinkCalled.every((d) => !d)).toBe(true);
    expect(t.store.isDone(t.w)).toBe(true);
    expect(t.store.checkpoint("Acme", "units")).toBe(450);
  });

  it("uses the smaller steady batch in steady mode", async () => {
    const t = setup({}, () => unitsXml(range(1, 120)));
    await t.runner.runWindow(t.w, "steady");
    expect(t.batches.map((b) => b.records.length)).toEqual([50, 50, 20]);
  });

  it("does not mark done when the sink rejects midway, and redoes the whole window", async () => {
    const t = setup();
    t.state.failAt = 2;
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toThrow("cloud down");
    expect(t.store.isDone(t.w)).toBe(false);
    expect(t.store.checkpoint("Acme", "units")).toBe(0);
    t.batches.length = 0;
    await t.runner.runWindow(t.w, "initial");
    expect(t.sent).toHaveLength(2);
    expect(t.batches.map((b) => b.records.length)).toEqual([200, 200, 50]);
    expect(t.store.isDone(t.w)).toBe(true);
  });

  it("skips windows that are already done", async () => {
    const t = setup();
    await t.runner.runWindow(t.w, "initial");
    await t.runner.runWindow(t.w, "initial");
    expect(t.sent).toHaveLength(1);
  });

  it("sends an empty window as zero batches and marks it done", async () => {
    const t = setup({}, () => unitsXml([]));
    await t.runner.runWindow(t.w, "initial");
    expect(t.batches).toEqual([]);
    expect(t.store.isDone(t.w)).toBe(true);
  });

  it("on a timeout splits a dated window in halves, and batches continue across halves", async () => {
    const w: Window = { company: "Acme", entity: "units", from: "20240401", to: "20240430" };
    const t = setup({}, (xml, call) => {
      if (call === 1) return new TallyTimeout("slow");
      return xml.includes("<SVFROMDATE>20240401</SVFROMDATE>") ? unitsXml(range(1, 3)) : unitsXml(range(4, 5));
    });
    await t.runner.runWindow(w, "initial");
    expect(t.sent).toHaveLength(3);
    expect(t.sent[1]).toContain("<SVFROMDATE>20240401</SVFROMDATE><SVTODATE>20240415</SVTODATE>");
    expect(t.sent[2]).toContain("<SVFROMDATE>20240416</SVFROMDATE><SVTODATE>20240430</SVTODATE>");
    expect(t.batches.flatMap((b) => b.records)).toHaveLength(5);
    expect(t.batches.map((b) => b.max_alter_id)).toEqual([5]);
    expect(t.store.isDone(w)).toBe(true);
  });

  it("gives up after repeated timeouts on an undated window and leaves it not done", async () => {
    const t = setup({}, () => new TallyTimeout("slow"));
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyTimeout);
    expect(t.sent).toHaveLength(3);
    expect(t.store.isDone(t.w)).toBe(false);
  });

  it("does not catch other Tally errors", async () => {
    const t = setup({}, () => new Error("boom"));
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toThrow("boom");
    expect(t.sent).toHaveLength(1);
  });
});
