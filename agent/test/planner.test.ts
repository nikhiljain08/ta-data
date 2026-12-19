import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { planInitial, windowKey, type Window } from "../src/sync/planner";
import { SyncStore } from "../src/sync/store";
import { ENTITY_ORDER } from "../src/tally/entities";

describe("planInitial", () => {
  const plan = planInitial("Acme", "20240315", "20240710");

  it("has one undated window per entity, in ENTITY_ORDER (Tally ignores request dates)", () => {
    expect(plan.map((w) => w.entity)).toEqual([...ENTITY_ORDER]);
    expect(plan.every((w) => w.company === "Acme" && w.from === undefined && w.to === undefined)).toBe(true);
  });

  it("has unique windows and ledgers carry the books range for balances", () => {
    const keys = plan.map(windowKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(plan.find((w) => w.entity === "ledgers")).toMatchObject({ booksFrom: "20240315", asOf: "20240710" });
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
