import { describe, expect, it } from "vitest";
import { createAgentApi, type ControllerLike } from "../src/main/agent-api";

function fake() {
  let fn: (e: unknown) => void = () => undefined;
  const c: ControllerLike = {
    state: "syncing",
    snapshot: () => ({ companies: [], selected: [] }),
    on: (_ev, f) => void (fn = f),
    chooseCompanies: async () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    syncNow: () => undefined,
  };
  return { c, emit: (e: unknown) => fn(e) };
}

describe("agent api progress", () => {
  it("reports the entity being read", () => {
    const { c, emit } = fake();
    const api = createAgentApi(c);
    emit({ guid: "g1", done: 3, total: 40, entity: "voucher" });
    expect(api.state().progress).toEqual({ g1: { done: 3, total: 40, entity: "voucher" } });
  });
  it("still works without an entity", () => {
    const { c, emit } = fake();
    const api = createAgentApi(c);
    emit({ guid: "g1", done: 1, total: 2 });
    expect(api.state().progress).toEqual({ g1: { done: 1, total: 2 } });
  });
});
