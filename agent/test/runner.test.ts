import { describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { FakeClock } from "../src/sched/clock";
import { Governor } from "../src/sched/governor";
import { QUARANTINE_MS, Runner, type Batch } from "../src/sync/runner";
import type { Window } from "../src/sync/planner";
import { SyncStore } from "../src/sync/store";
import { TallyQuarantined, TallyTimeout } from "../src/tally/errors";

// No pauses, so the real Governor runs without advancing the fake clock.
const cfg = (o: Partial<AgentConfig> = {}): AgentConfig => ({ ...DEFAULTS, minGapMs: 0, backoffMs: [0, 0, 0, 0], sliceStart: 0, ...o });

const unitsXml = (ids: number[]): string =>
  `<ENVELOPE><BODY><DATA><COLLECTION>${ids
    .map((n) => `<UNIT NAME="u${n}"><GUID>g${n}</GUID><ALTERID>${n}</ALTERID></UNIT>`)
    .join("")}</COLLECTION></DATA></BODY></ENVELOPE>`;

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function setup(o: Partial<AgentConfig> & { now?: () => number } = {}, respond: (xml: string, call: number) => string | Error = () => unitsXml(range(1, 450))) {
  const { now, ...cfgOverrides } = o;
  const c = cfg(cfgOverrides);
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
  const skipped: string[][] = [];
  const runner = new Runner({ onSkipped: (_g, _e, keys) => void skipped.push(keys), tally, governor: new Governor(c, new FakeClock()), store, sink, cfg: c, guidOf: (n) => `guid-of-${n}`, now });
  return { runner, skipped, store, batches, sent, state, w };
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

  it("a timeout on an undated window is not retried (it may be a Tally crash) and leaves it not done", async () => {
    const t = setup({}, () => new TallyTimeout("slow"));
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyTimeout);
    expect(t.sent).toHaveLength(1);
    expect(t.store.isDone(t.w)).toBe(false);
  });

  it("the timed-out window is then left alone for 30 minutes without sending anything, and tried again after", async () => {
    let now = 1_000;
    const t = setup({ now: () => now }, () => new TallyTimeout("slow"));
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyTimeout);
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyQuarantined);
    expect(t.sent).toHaveLength(1);
    now += QUARANTINE_MS - 1;
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyQuarantined);
    expect(t.sent).toHaveLength(1);
    now += 2;
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyTimeout);
    expect(t.sent).toHaveLength(2);
  });

  it("does not catch other Tally errors", async () => {
    const t = setup({}, () => new Error("boom"));
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toThrow("boom");
    expect(t.sent).toHaveLength(1);
  });
});

describe("ledger balances come from Tally's Group Summary reports", () => {
  const ledgersXml = `<ENVELOPE><BODY><DATA><COLLECTION>
    <LEDGER NAME="Test Customer A"><GUID>a</GUID><ALTERID>1</ALTERID><PARENT>Sundry Debtors</PARENT></LEDGER>
    <LEDGER NAME="Test Customer B"><GUID>b</GUID><ALTERID>2</ALTERID><PARENT>Sundry Debtors</PARENT></LEDGER>
    <LEDGER NAME="Test Bank"><GUID>c</GUID><ALTERID>3</ALTERID><PARENT>Bank Accounts</PARENT></LEDGER>
  </COLLECTION></DATA></BODY></ENVELOPE>`;
  const row = (n: string, dr: string, cr: string) => `<DSPACCNAME><DSPDISPNAME>${n}</DSPDISPNAME></DSPACCNAME><DSPACCINFO><DSPCLDRAMT><DSPCLDRAMTA>${dr}</DSPCLDRAMTA></DSPCLDRAMT><DSPCLCRAMT><DSPCLCRAMTA>${cr}</DSPCLCRAMTA></DSPCLCRAMT></DSPACCINFO>`;
  const respond = (xml: string): string | Error => {
    if (xml.includes("<TYPE>Ledger</TYPE>")) return ledgersXml;
    const d = /<SVTODATE>(\d+)</.exec(xml)?.[1];
    const g = /<GROUPNAME>(.*?)</.exec(xml)?.[1];
    if (g === "Sundry Debtors") return `<ENVELOPE>${d === "20260331" ? row("Test Customer A", "-100.00", "") : row("Test Customer B", "-5000.00", "")}</ENVELOPE>`;
    if (g === "Bank Accounts") return `<ENVELOPE>${row("Test Bank", "", "7000.50")}</ENVELOPE>`;
    return new Error("unexpected request");
  };
  const win: Window = { company: "Acme", entity: "ledgers", booksFrom: "20260401", asOf: "20261219" };

  it("fills opening and closing from the reports; a ledger Tally leaves out has 0", async () => {
    const t = setup({}, respond);
    await t.runner.runWindow(win, "initial");
    const recs = t.batches.flatMap((b) => b.records);
    const by = Object.fromEntries(recs.map((r) => [r["name"], r]));
    expect(by["Test Customer A"]?.["closing_balance"]).toBe(0);
    expect(by["Test Customer A"]?.["opening_balance"]).toBe(-100);
    expect(by["Test Customer B"]?.["closing_balance"]).toBe(-5000);
    expect(by["Test Customer B"]?.["opening_balance"]).toBe(0);
    expect(by["Test Bank"]?.["closing_balance"]).toBe(7000.5);
  });
  it("sends one closing and one opening request per ledger group, all export-only, and never asks the Ledger collection for a balance", async () => {
    const t = setup({}, respond);
    await t.runner.runWindow(win, "initial");
    expect(t.sent).toHaveLength(1 + 2 * 2);
    expect(t.sent[0]).not.toMatch(/OpeningBalance|ClosingBalance/);
    const reports = t.sent.slice(1);
    expect(reports.every((x) => x.includes("<ID>Group Summary</ID>") && x.includes("<TALLYREQUEST>Export</TALLYREQUEST>"))).toBe(true);
    expect(reports.some((x) => x.includes("<SVFROMDATE>20260331</SVFROMDATE><SVTODATE>20260331</SVTODATE>"))).toBe(true);
    expect(reports.some((x) => x.includes("<SVFROMDATE>20260401</SVFROMDATE><SVTODATE>20261219</SVTODATE>"))).toBe(true);
  });
  it("a report that times out is not retried and not resent for 30 minutes", async () => {
    let now = 5;
    const t = setup({ now: () => now }, (xml) => (xml.includes("Group Summary") ? new TallyTimeout("slow") : ledgersXml));
    await expect(t.runner.runWindow(win, "initial")).rejects.toBeInstanceOf(TallyTimeout);
    const afterFirst = t.sent.length;
    await expect(t.runner.runWindow(win, "initial")).rejects.toBeInstanceOf(TallyQuarantined);
    expect(t.sent.length).toBe(afterFirst + 1);
    expect(t.store.isDone(win)).toBe(false);
    now += QUARANTINE_MS + 1;
  });
  it("a dated window gives up after three timeouts in one window", async () => {
    const t = setup({}, () => new TallyTimeout("slow"));
    const dw: Window = { company: "Acme", entity: "vouchers", from: "20260401", to: "20260430" };
    await expect(t.runner.runWindow(dw, "initial")).rejects.toBeInstanceOf(TallyTimeout);
    expect(t.sent).toHaveLength(3);
  });
});

describe("stock summary signal for the real-zero flag", () => {
  const stockRow = "<DSPACCNAME><DSPDISPNAME>Pipe</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>4.00 PCS</DSPCLQTY><DSPCLRATE></DSPCLRATE><DSPCLAMTA>-1000.00</DSPCLAMTA></DSPSTKCL></DSPSTKINFO>";
  it("a parsed Stock Summary reply gives a map (even an empty one); a skipped stock gives null", async () => {
    const full = setup({}, () => `<ENVELOPE>${stockRow}</ENVELOPE>`);
    expect((await full.runner.refreshBalances("Acme", "20240401", "20260101", [], true, "steady")).stock?.get("Pipe")?.value).toBe("1000");
    const empty = setup({}, () => "<ENVELOPE></ENVELOPE>");
    expect((await empty.runner.refreshBalances("Acme", "20240401", "20260101", [], true, "steady")).stock).toEqual(new Map());
    const skipped = setup({}, () => "<ENVELOPE></ENVELOPE>");
    expect((await skipped.runner.refreshBalances("Acme", "20240401", "20260101", [], false, "steady")).stock).toBeNull();
    expect(skipped.sent).toHaveLength(0);
  });
  it("a failed Stock Summary request throws, so no result reaches the store and nothing is flagged", async () => {
    const t = setup({}, () => new TallyTimeout("slow"));
    await expect(t.runner.refreshBalances("Acme", "20240401", "20260101", [], true, "steady")).rejects.toBeInstanceOf(TallyTimeout);
  });
});

describe("cool-off after a very slow answer", () => {
  it("pauses balance refresh for coolOffWaitMs, then allows it again", async () => {
    let clock = 0;
    let slow = true;
    const t = setup({ now: () => clock, coolOffMs: 15_000, coolOffWaitMs: 600_000 }, () => {
      if (slow) clock += 20_000;
      return "<ENVELOPE></ENVELOPE>";
    });
    await expect(t.runner.refreshBalances("Acme", "20240401", "20260101", ["Sundry Debtors"], true, "steady")).rejects.toBeInstanceOf(TallyQuarantined);
    const sent = t.sent.length;
    await expect(t.runner.refreshBalances("Acme", "20240401", "20260101", ["Sundry Debtors"], true, "steady")).rejects.toBeInstanceOf(TallyQuarantined);
    expect(t.sent.length).toBe(sent);
    slow = false;
    clock += 600_001;
    const r = await t.runner.refreshBalances("Acme", "20240401", "20260101", ["Sundry Debtors"], true, "steady");
    expect(r.stock?.size).toBe(0);
    expect(t.sent.length).toBeGreaterThan(sent);
  });

  it("keeps a slow slice's records, then pauses the window", async () => {
    let clock = 0;
    const t = setup({ now: () => clock, sliceStart: 5, coolOffMs: 15_000, coolOffWaitMs: 600_000 }, (xml) => {
      if (xml.includes("<FETCH>AlterID</FETCH>")) return unitsXml(range(1, 10));
      clock += 20_000;
      return unitsXml(range(1, 5));
    });
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyQuarantined);
    const sent = t.sent.length;
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyQuarantined);
    expect(t.sent.length).toBe(sent);
  });

  it("a stop partway keeps what was stored and the next try starts after it, not from the start", async () => {
    let clock = 0;
    let slow = true;
    const t = setup({ now: () => clock, sliceStart: 5, uploadBatch: 5, coolOffMs: 15_000, coolOffWaitMs: 600_000 }, (xml) => {
      const m = /\$AlterID >= (\d+) And \$AlterID &lt;= (\d+)/.exec(xml);
      if (xml.includes("<FETCH>AlterID</FETCH>")) return unitsXml(range(Number(/>= (\d+)/.exec(xml)?.[1] ?? 1), 20));
      const from = Number(m?.[1]);
      const to = Number(m?.[2]);
      if (from > 5 && slow) clock += 20_000;
      return unitsXml(range(from, to));
    });
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toBeInstanceOf(TallyQuarantined);
    expect(t.store.checkpoint("Acme", "units")).toBeGreaterThanOrEqual(5);
    const stored = t.batches.flatMap((b) => b.records.length).reduce((a, b) => a + b, 0);
    expect(stored).toBeGreaterThanOrEqual(5);
    slow = false;
    clock += 600_001;
    const resumedAt = t.store.checkpoint("Acme", "units");
    t.sent.length = 0;
    await t.runner.runWindow(t.w, "initial");
    expect(t.sent[0]).toContain(`>= ${resumedAt + 1}`);
    expect(t.store.checkpoint("Acme", "units")).toBe(20);
  });
});

describe("records that cannot be read", () => {
  const xml = `<ENVELOPE><BODY><DATA><COLLECTION><UNIT NAME="good"><GUID>g1</GUID><ALTERID>1</ALTERID></UNIT><UNIT NAME="bad"><GUID>g2</GUID><ALTERID>two</ALTERID></UNIT></COLLECTION></DATA></BODY></ENVELOPE>`;
  it("are told by key, and the rest is stored", async () => {
    const t = setup({}, () => xml);
    await t.runner.runWindow(t.w, "initial");
    expect(t.batches.flatMap((b) => b.records.map((r) => r["name"]))).toEqual(["good"]);
    expect(t.skipped).toEqual([["bad"]]);
  });
  it("are told also when storing the window fails", async () => {
    const t = setup({}, () => xml);
    t.state.failAt = 1;
    await expect(t.runner.runWindow(t.w, "initial")).rejects.toThrow("cloud down");
    expect(t.skipped).toEqual([["bad"]]);
  });
  it("a clean window tells nothing", async () => {
    const t = setup();
    await t.runner.runWindow(t.w, "initial");
    expect(t.skipped).toEqual([]);
  });
});
