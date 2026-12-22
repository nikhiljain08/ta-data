import { describe, expect, it } from "vitest";
import { activityAdvice, agentHeadline, entityLabel, progressLabel, progressPercent, syncedCounts } from "@/lib/agent-text";

describe("progressPercent", () => {
  it("rounds done over total", () => expect(progressPercent({ done: 1, total: 3 })).toBe(33));
  it("is 0 when total is 0", () => expect(progressPercent({ done: 0, total: 0 })).toBe(0));
  it("caps at 100", () => expect(progressPercent({ done: 9, total: 4 })).toBe(100));
});

describe("progressLabel", () => {
  it("names the entity", () => expect(progressLabel({ done: 10, total: 40, entity: "stock_item" })).toBe("Reading stock items · 10 of 40 · 25%"));
  it("works without an entity", () => expect(progressLabel({ done: 2, total: 4 })).toBe("2 of 4 · 50%"));
});

describe("entityLabel", () => {
  it("plain words", () => expect(entityLabel("voucher_type")).toBe("voucher types"));
  it("unknown passes through spaced", () => expect(entityLabel("foo_bar")).toBe("foo bar"));
});

describe("agentHeadline", () => {
  it("idle", () => expect(agentHeadline("idle")).toEqual({ tone: "ok", title: "Up to date", detail: expect.stringContaining("checks Tally") }));
  it("tally off", () => expect(agentHeadline("tally-not-found")).toMatchObject({ tone: "warn", title: "Tally is not open" }));
  it("busy", () => expect(agentHeadline("tally-busy")).toMatchObject({ tone: "warn", title: "Tally is busy" }));
  it("paused", () => expect(agentHeadline("paused")).toMatchObject({ tone: "info", title: "Paused" }));
  it("syncing", () => expect(agentHeadline("syncing")).toMatchObject({ tone: "ok", title: "Syncing now" }));
  it("choose", () => expect(agentHeadline("choose-companies")).toMatchObject({ title: "Choose companies" }));
});

describe("activityAdvice", () => {
  it("ok has none", () => expect(activityAdvice("ok")).toBeNull());
  it("timeout", () => expect(activityAdvice("timeout")).toMatchObject({ what: "Tally took too long to answer" }));
  it("unreachable points to Tally", () => expect(activityAdvice("unreachable")?.advice).toContain("Open TallyPrime"));
  it("unknown is generic", () => expect(activityAdvice("zzz")).not.toBeNull());
});

describe("syncedCounts", () => {
  it("sums per entity", () => {
    expect(syncedCounts([
      { entity_type: "ledger", records_synced: 5 }, { entity_type: "ledger", records_synced: 2 }, { entity_type: "voucher", records_synced: 9 },
    ])).toEqual([{ label: "ledgers", count: 7 }, { label: "vouchers", count: 9 }]);
  });
  it("empty", () => expect(syncedCounts([])).toEqual([]));
});
