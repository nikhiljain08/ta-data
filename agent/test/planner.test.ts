import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { planInitial, windowKey, type Window } from "../src/sync/planner";
import { SyncStore } from "../src/sync/store";
import { ENTITY_ORDER } from "../src/tally/entities";

describe("planInitial", () => {
  const plan = planInitial("Acme", "20240315", "20240710");
  const dated = plan.filter((w) => w.from !== undefined);
  const masters = plan.filter((w) => w.from === undefined);

  it("puts masters first, in ENTITY_ORDER, with no dates", () => {
    expect(plan.slice(0, masters.length)).toEqual(masters);
    expect(masters.map((w) => w.entity)).toEqual(ENTITY_ORDER.filter((e) => e !== "vouchers" && e !== "purchase_orders"));
    expect(masters.every((w) => w.company === "Acme" && w.to === undefined)).toBe(true);
  });

  it("covers every month once per dated entity, oldest first, clamped to the ends", () => {
    const v = dated.filter((w) => w.entity === "vouchers");
    expect(v.map((w) => [w.from, w.to])).toEqual([
      ["20240315", "20240331"],
      ["20240401", "20240430"],
      ["20240501", "20240531"],
      ["20240601", "20240630"],
      ["20240701", "20240710"],
    ]);
    expect(dated.filter((w) => w.entity === "purchase_orders")).toHaveLength(5);
    expect(dated).toHaveLength(10);
  });

  it("has unique windows and handles leap February", () => {
    const keys = plan.map(windowKey);
    expect(new Set(keys).size).toBe(keys.length);
    const feb = planInitial("A", "20240201", "20240229").filter((w) => w.entity === "vouchers");
    expect(feb.map((w) => [w.from, w.to])).toEqual([["20240201", "20240229"]]);
  });

  it("returns only masters when books start after today", () => {
    expect(planInitial("A", "20250101", "20240101").every((w) => w.from === undefined)).toBe(true);
  });
});

describe("SyncStore", () => {
  const w: Window = { company: "Acme", entity: "vouchers", from: "20240401", to: "20240430" };

  it("tracks done windows and the highest alter id per company and entity", () => {
    const s = new SyncStore(":memory:");
    expect(s.isDone(w)).toBe(false);
    expect(s.checkpoint("Acme", "vouchers")).toBe(0);
    s.markDone(w, 10);
    s.markDone({ ...w, from: "20240501", to: "20240531" }, 7);
    s.markDone({ ...w, entity: "ledgers" }, 99);
    expect(s.isDone(w)).toBe(true);
    expect(s.checkpoint("Acme", "vouchers")).toBe(10);
    expect(s.checkpoint("Other", "vouchers")).toBe(0);
    s.close();
  });

  it("survives a restart", () => {
    const dir = mkdtempSync(join(tmpdir(), "store-"));
    try {
      const path = join(dir, "sync.db");
      const a = new SyncStore(path);
      a.markDone(w, 5);
      a.close();
      const b = new SyncStore(path);
      expect(b.isDone(w)).toBe(true);
      expect(b.checkpoint("Acme", "vouchers")).toBe(5);
      b.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
