import { describe, expect, it } from "vitest";
import { compareVersions, resolve, satisfies, type Row } from "../functions/check-update/plan";

const row = (component: string, version: string, extra: Partial<Row> = {}): Row => ({
  component, version, storage_path: `${component}/${version}.zip`, size_bytes: 1, sha256: "0".repeat(64), signature: "s", key_id: "k1",
  requires: {}, provides: {}, notes: "", ...extra,
});

describe("versions", () => {
  it("orders numbers and pre-releases", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0-beta.1", "1.0.0")).toBeLessThan(0);
    expect(compareVersions("2.0.0", "2.0.0")).toBe(0);
  });
  it("checks constraints", () => {
    expect(satisfies(3, ">=3")).toBe(true);
    expect(satisfies(2, ">=3")).toBe(false);
    expect(satisfies(undefined, ">=1")).toBe(false);
    expect(satisfies(3, "nonsense")).toBe(false);
  });
});

describe("resolve", () => {
  const catalog = [
    row("agent", "1.0.0", { provides: { agent_api: 2 } }),
    row("agent", "1.1.0", { provides: { agent_api: 3 } }),
    row("web", "1.0.0", { requires: { agent_api: ">=2" } }),
    row("web", "1.1.0", { requires: { agent_api: ">=3" } }),
    row("runtime", "1.0.0"),
  ];

  it("a fresh install gets everything in order", () => {
    const { plan } = resolve(catalog, {});
    expect(plan.map((r) => `${r.component}@${r.version}`)).toEqual(["runtime@1.0.0", "agent@1.1.0", "web@1.1.0"]);
  });

  it("upgrades only what is behind", () => {
    const { plan } = resolve(catalog, { runtime: "1.0.0", agent: "1.1.0", web: "1.0.0" });
    expect(plan.map((r) => r.component)).toEqual(["web"]);
  });

  it("pulls the agent in first when the new web needs it", () => {
    const { plan } = resolve(catalog, { runtime: "1.0.0", agent: "1.0.0", web: "1.0.0" });
    expect(plan.map((r) => `${r.component}@${r.version}`)).toEqual(["agent@1.1.0", "web@1.1.0"]);
  });

  it("holds a web release back when no agent provides what it needs", () => {
    const old = catalog.filter((r) => r.version !== "1.1.0" || r.component === "web");
    const { plan, heldBack } = resolve(old, { runtime: "1.0.0", agent: "1.0.0", web: "1.0.0" });
    expect(plan).toEqual([]);
    expect(heldBack).toEqual([{ component: "web", version: "1.1.0", reason: "1.1.0 needs agent_api >=3" }]);
  });

  it("steps down to a compatible older web release", () => {
    const cat = [row("agent", "1.0.0", { provides: { agent_api: 2 } }), row("web", "1.0.0", { requires: { agent_api: ">=2" } }), row("web", "1.1.0", { requires: { agent_api: ">=3" } })];
    const { plan, heldBack } = resolve(cat, {});
    expect(plan.map((r) => `${r.component}@${r.version}`)).toEqual(["agent@1.0.0", "web@1.0.0"]);
    expect(heldBack.map((h) => h.component)).toEqual(["web"]);
  });

  it("an empty catalog plans nothing", () => {
    expect(resolve([], {})).toEqual({ plan: [], heldBack: [] });
  });
});
