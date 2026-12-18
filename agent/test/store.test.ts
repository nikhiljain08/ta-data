import { describe, expect, it } from "vitest";
import { SyncStore } from "../src/sync/store";

describe("SyncStore additions for the controller", () => {
  it("remembers that the initial sync of a company finished", () => {
    const s = new SyncStore(":memory:");
    expect(s.isInitialDone("Acme")).toBe(false);
    s.setInitialDone("Acme");
    expect(s.isInitialDone("Acme")).toBe(true);
    expect(s.isInitialDone("Other")).toBe(false);
  });
  it("forget makes a done window run again", () => {
    const s = new SyncStore(":memory:");
    const w = { company: "Acme", entity: "units" as const };
    s.markDone(w, 5);
    s.forget(w);
    expect(s.isDone(w)).toBe(false);
    expect(s.checkpoint("Acme", "units")).toBe(0);
  });
});
