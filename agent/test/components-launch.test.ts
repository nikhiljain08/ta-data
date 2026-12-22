import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlanItem } from "../src/main/components/check";
import { satisfies, usablePlan } from "../src/main/components/compat";
import { chooseAgent } from "../src/main/components/launch";
import { Layers } from "../src/main/components/layers";
import { ComponentStore } from "../src/main/components/store";
import type { NextApp } from "../src/main/web/next-app";
import { WebRunner, type WebCandidate } from "../src/main/web/web-runner";

let dir: string;
let store: ComponentStore;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ts-launch-")); store = new ComponentStore(join(dir, "components")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const have = (id: "agent" | "web", v: string): void => void mkdirSync(store.dir(id, v), { recursive: true });
const use = (id: "agent" | "web", v: string): void => { have(id, v); store.activate(id, v); };
const choose = (shipped = "1.0.0"): string | null => chooseAgent({ store, shipped, dataDir: dir, log: () => {} });
const data = (f: string, text?: string): string => { if (text !== undefined) writeFileSync(join(dir, f), text); return readFileSync(join(dir, f), "utf8"); };
/** Downloads and activates a new agent, as an upgrade does. */
const upgrade = (v: string): void => { const { current, previous } = store.state(); use("agent", v); store.beginTrial(v, { current, previous }); };

describe("chooseAgent", () => {
  it("nothing downloaded, an older download or a missing folder: the installer's own", () => {
    expect(choose()).toBeNull();
    use("agent", "1.1.0");
    expect(choose()).toBe("1.1.0");
    expect(choose("1.1.0")).toBeNull();
    expect(choose("2.0.0")).toBeNull();
    rmSync(store.dir("agent", "1.1.0"), { recursive: true });
    expect(choose()).toBeNull();
  });
  it("a damaged or tampered state file never leads outside the folder", () => {
    mkdirSync(join(dir, "components"), { recursive: true });
    writeFileSync(join(dir, "components/state.json"), JSON.stringify({ current: { agent: "../../evil" }, previous: {} }));
    expect(choose()).toBeNull();
    writeFileSync(join(dir, "components/state.json"), "{ half");
    expect(choose()).toBeNull();
  });
  it("a new agent gets two starts, then the version, its website and the data before it come back", () => {
    use("agent", "1.1.0");
    use("web", "1.1.0");
    data("tally.db", "old data");
    data("sync.db", "old position");
    const { current, previous } = store.state();
    use("agent", "1.2.0");
    use("web", "1.2.0");
    store.beginTrial("1.2.0", { current, previous });
    expect(choose()).toBe("1.2.0");
    data("tally.db", "changed");
    data("sync.db", "changed");
    data("tally.db-wal", "left over");
    expect(choose()).toBe("1.2.0");
    expect(choose()).toBe("1.1.0");
    expect([data("tally.db"), data("sync.db")]).toEqual(["old data", "old position"]);
    expect(existsSync(join(dir, "tally.db-wal"))).toBe(false);
    expect(store.state()).toMatchObject({ current: { agent: "1.1.0", web: "1.1.0" }, rejected: { agent: ["1.2.0"] } });
    expect(existsSync(join(dir, "before-update"))).toBe(false);
  });
  it("a version that worked is not on trial any more", () => {
    upgrade("1.2.0");
    choose();
    store.endTrial();
    for (let i = 0; i < 5; i++) expect(choose()).toBe("1.2.0");
  });
  it("the first upgrade ever goes back to the installer's own", () => {
    upgrade("1.2.0");
    store.failTrial();
    expect(choose()).toBeNull();
  });
  it("a newer installer during a trial keeps the data as it is", () => {
    data("tally.db", "old");
    upgrade("1.2.0");
    choose();
    data("tally.db", "new");
    expect(choose("1.3.0")).toBeNull();
    expect(data("tally.db")).toBe("new");
    expect(store.state().trial).toBeUndefined();
  });
  it("the data cannot be copied: the new version does not run", () => {
    upgrade("1.2.0");
    mkdirSync(join(dir, "tally.db")); // a folder cannot be copied as a file
    expect(choose()).toBeNull();
    expect(store.isRejected("agent", "1.2.0")).toBe(true);
  });
});

const item = (component: PlanItem["component"], version: string, over: Partial<PlanItem> = {}): PlanItem => ({ component, version, url: "https://h/x", size: 1, sha256: "", signature: "", keyId: "k", provides: {}, requires: {}, notes: "", ...over });

describe("usablePlan", () => {
  const plan = (items: PlanItem[], rejected: string[] = []) => {
    const r = usablePlan(items, { installed: { runtime: "1.0.0", agent: "1.0.0", web: "1.0.0" }, runtimeApi: 1, agentApi: 1, rejected: (id, v) => rejected.includes(`${id} ${v}`) });
    return { plan: r.plan.map((p) => `${p.component} ${p.version}`), held: r.heldBack.map((h) => h.component) };
  };
  it("never goes back to an older or the same version", () => expect(plan([item("web", "0.9.0"), item("agent", "1.0.0")])).toEqual({ plan: [], held: [] }));
  it("a website that needs a newer agent comes only together with it", () => {
    const web = item("web", "2.0.0", { requires: { agent_api: ">=2" } });
    expect(plan([web])).toEqual({ plan: [], held: ["web"] });
    expect(plan([web, item("agent", "2.0.0", { provides: { agent_api: 2 } })])).toEqual({ plan: ["agent 2.0.0", "web 2.0.0"], held: [] });
  });
  it("the runtime waits for the installer, and so does what needs it", () => {
    expect(plan([item("runtime", "2.0.0", { provides: { runtime_api: 2 } }), item("agent", "2.0.0", { requires: { runtime_api: ">=2" } })])).toEqual({ plan: [], held: ["runtime", "agent"] });
  });
  it("skips what failed here before, and what it needs is unknown", () => {
    expect(plan([item("web", "2.0.0")], ["web 2.0.0"])).toEqual({ plan: [], held: ["web"] });
    expect(plan([item("web", "2.0.0", { requires: { moon: ">=1" } })])).toEqual({ plan: [], held: ["web"] });
    expect(satisfies(3, "about 3")).toBe(false);
  });
});

describe("Layers", () => {
  const log: string[] = [];
  const mk = (works: (c: WebCandidate) => boolean, agentVersion = "1.0.0", canRestart = () => true) => {
    log.length = 0;
    const web = new WebRunner(async (c): Promise<NextApp> => {
      log.push(`start ${c.version}`);
      if (!works(c)) throw new Error("no");
      return { port: () => 1, stop: () => void log.push(`stop ${c.version}`) };
    }, () => {});
    const layers = new Layers({ store, web, agentVersion, shippedWeb: { version: "1.0.0", dir: "shipped" }, dataDir: dir, canRestart, restart: async () => void log.push("restart"), wait: async () => void log.push("wait") });
    return { web, layers };
  };
  it("starts the newest website; one that fails is dropped for the one before it", async () => {
    use("web", "1.1.0");
    use("web", "1.2.0");
    const { web, layers } = mk((c) => c.version !== "1.2.0");
    await layers.start();
    expect(web.version()).toBe("1.1.0");
    expect(store.state()).toMatchObject({ current: { web: "1.1.0" }, rejected: { web: ["1.2.0"] } });
  });
  it("the installer's website is never rejected", async () => {
    const { layers } = mk(() => false);
    await layers.start();
    expect(store.state().rejected).toBeUndefined();
    expect(log).toEqual(["start 1.0.0"]);
  });
  it("switching stops the old one only after the new one runs", async () => {
    have("web", "1.1.0");
    const { layers } = mk(() => true);
    await layers.start();
    await layers.afterActivate([item("web", "1.1.0")], { current: {}, previous: {} });
    expect(log).toEqual(["start 1.0.0", "start 1.1.0", "stop 1.0.0"]);
  });
  it("a new agent is confirmed once a website runs, and goes back by itself when none does", async () => {
    upgrade("1.2.0");
    await mk(() => true, "1.2.0").layers.start();
    expect(store.state().trial).toBeUndefined();
    upgrade("1.3.0");
    await mk(() => false, "1.3.0").layers.start();
    expect(log.at(-1)).toBe("restart");
    expect(choose()).toBe("1.2.0");
  });
  it("restarts for an agent only between two writes, and not at all for a website", async () => {
    let busy = 2;
    const { layers } = mk(() => true, "1.0.0", () => busy-- <= 0);
    await layers.finish([item("web", "2.0.0")]);
    expect(log).toEqual([]);
    await layers.finish([item("agent", "2.0.0")]);
    expect(log).toEqual(["wait", "wait", "wait", "restart"]);
  });
});
