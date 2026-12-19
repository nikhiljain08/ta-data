import { describe, expect, it } from "vitest";
import { loadUpdateConfig, UPDATE_DEFAULTS, ConfigError } from "../src/config/update-config";
import { checkComponents, ComponentChecker, validateAnswer } from "../src/main/components/check";

const EP = "https://proj.supabase.co/functions/v1/check-update";
const cfg = { ...UPDATE_DEFAULTS, endpoint: EP };
const item = (over: Record<string, unknown> = {}) => ({
  component: "web", version: "1.2.0", url: "https://proj.supabase.co/storage/v1/object/public/releases/web/1.2.0.zip",
  size: 1000, sha256: "a".repeat(64), signature: "sig", keyId: "k1", provides: {}, requires: { agent_api: ">=3" }, notes: "", ...over,
});
const answer = (plan: unknown[] = [item()], heldBack: unknown[] = []) => ({ ok: true, plan, heldBack });
const reply = (body: unknown, status = 200) => async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

describe("update config", () => {
  it("uses defaults, then file, then environment", () => {
    expect(loadUpdateConfig(null, {}).config).toEqual(UPDATE_DEFAULTS);
    const r = loadUpdateConfig('{"update":{"channel":"beta","checkEveryHours":6}}', { TALLYSYNC_UPDATE_CHANNEL: "canary" });
    expect(r.config.channel).toBe("canary");
    expect(r.config.checkEveryHours).toBe(6);
    expect(r.sources.channel).toBe("env");
    expect(r.sources.checkEveryHours).toBe("file");
    expect(r.sources.endpoint).toBe("default");
  });
  it("rejects bad values with the setting named", () => {
    expect(() => loadUpdateConfig(null, { TALLYSYNC_UPDATE_ENDPOINT: "http://x.example/a" })).toThrow(/update\.endpoint \(environment\)/);
    expect(() => loadUpdateConfig('{"update":{"checkEveryHours":0}}', {})).toThrow(ConfigError);
    expect(() => loadUpdateConfig('{"update":{"channel":"../x"}}', {})).toThrow(/channel/);
    expect(() => loadUpdateConfig("not json", {})).toThrow(/valid JSON/);
    expect(() => loadUpdateConfig(null, { TALLYSYNC_UPDATE_ENABLED: "maybe" })).toThrow(/enabled/);
  });
  it("an empty endpoint turns the check off", () => {
    expect(loadUpdateConfig(null, { TALLYSYNC_UPDATE_ENDPOINT: "" }).config.endpoint).toBe(UPDATE_DEFAULTS.endpoint);
    expect(loadUpdateConfig('{"update":{"endpoint":""}}', {}).config.endpoint).toBe("");
  });
});

describe("validateAnswer", () => {
  it("accepts a good answer", () => {
    const r = validateAnswer(answer([item()], [{ component: "agent", version: "2.0.0", reason: "x" }]), EP);
    expect(r.plan[0]?.version).toBe("1.2.0");
    expect(r.heldBack).toHaveLength(1);
  });
  it.each([
    ["another host", item({ url: "https://evil.example/web.zip" })],
    ["plain http", item({ url: "http://proj.supabase.co/web.zip" })],
    ["credentials in url", item({ url: "https://u:p@proj.supabase.co/web.zip" })],
    ["bad hash", item({ sha256: "zz" })],
    ["no signature", item({ signature: "" })],
    ["huge size", item({ size: 2 ** 31 })],
    ["unknown component", item({ component: "bios" })],
    ["bad version", item({ version: "latest" })],
    ["bad capability name", item({ provides: { "../x": 1 } })],
  ])("rejects %s", (_n, bad) => {
    expect(() => validateAnswer(answer([bad]), EP)).toThrow();
  });
  it("rejects a wrong shape", () => {
    expect(() => validateAnswer({ ok: false }, EP)).toThrow();
    expect(() => validateAnswer(null, EP)).toThrow();
    expect(() => validateAnswer(answer(new Array(4).fill(item())), EP)).toThrow();
  });
});

describe("checkComponents", () => {
  it("sends only versions, channel and platform", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    await checkComponents(cfg, { runtime: "1.0.0", agent: "v1.0.1", web: null }, async (url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify(answer([])));
    });
    expect(seen!.url).toBe(EP);
    expect(seen!.init.method).toBe("POST");
    expect(seen!.init.credentials).toBe("omit");
    expect(JSON.parse(String(seen!.init.body))).toEqual({ installed: { runtime: "1.0.0", agent: "1.0.1" }, channel: "stable", platform: "win-x64" });
  });
  it("turns every failure into fixed text", async () => {
    for (const f of [reply("", 500), reply("not json"), reply({ ok: true }), async () => { throw new Error("secret https://x"); }]) {
      await expect(checkComponents(cfg, {}, f)).rejects.toThrow("Could not check for component updates.");
    }
  });
  it("refuses an oversized answer", async () => {
    await expect(checkComponents(cfg, {}, reply("x".repeat(300_000)))).rejects.toThrow("Could not");
  });
});

describe("ComponentChecker", () => {
  const timers: (() => void)[] = [];
  const mk = (doFetch: () => Promise<Response>, config = cfg) =>
    new ComponentChecker({ config, installed: () => ({ agent: "1.0.0" }), setTimer: (fn) => (timers.push(fn), { stop: () => {} }), doFetch, now: () => new Date("2026-01-01T00:00:00Z") });

  it("is off with an empty endpoint or when disabled", async () => {
    expect(mk(reply(answer([])), { ...cfg, endpoint: "" }).getState().kind).toBe("off");
    const c = mk(reply(answer([])), { ...cfg, enabled: false });
    c.start();
    await c.checkNow();
    expect(c.getState().kind).toBe("off");
  });
  it("reports available, then up to date", async () => {
    const c = mk(reply(answer([item()])));
    await c.checkNow();
    expect(c.getState()).toMatchObject({ kind: "available", plan: [{ component: "web" }] });
    const d = mk(reply(answer([], [{ component: "web", version: "9.0.0", reason: "needs agent_api >=9" }])));
    await d.checkNow();
    expect(d.getState().kind).toBe("upToDate");
  });
  it("keeps the last known upgrade when a later check fails", async () => {
    let ok = true;
    const c = mk(async () => (ok ? new Response(JSON.stringify(answer([item()]))) : new Response("", { status: 500 })));
    await c.checkNow();
    ok = false;
    await c.checkNow();
    expect(c.getState().kind).toBe("available");
  });
  it("shows an error when nothing was known yet", async () => {
    const c = mk(reply("", 500));
    await c.checkNow();
    expect(c.getState()).toEqual({ kind: "error", message: "Could not check for component updates." });
  });
  it("checks at start and again on the timer", async () => {
    let n = 0;
    timers.length = 0;
    const c = mk(async () => (n++, new Response(JSON.stringify(answer([])))));
    c.start();
    await new Promise((r) => setTimeout(r, 10));
    expect(n).toBe(1);
    timers[0]!();
    await new Promise((r) => setTimeout(r, 10));
    expect(n).toBe(2);
  });
  it("never runs two checks at once", async () => {
    let n = 0;
    const c = mk(async () => (n++, await new Promise((r) => setTimeout(r, 20)), new Response(JSON.stringify(answer([])))));
    await Promise.all([c.checkNow(), c.checkNow(), c.checkNow()]);
    expect(n).toBe(1);
  });
});
