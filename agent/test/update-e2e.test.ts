import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ComponentStore } from "../src/main/components/store";
// @ts-expect-error plain JavaScript without types
import { describePackage, newKeyPair, packDir } from "../../release-service/scripts/publish-lib.mjs";

// The whole way with the real build: check, download, verify, switch the website without a restart, restart into a new agent, and go back.
const AGENT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILT = join(AGENT, "dist");
const pkg = JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8")) as { version: string };

const keys = newKeyPair() as { privateKeyPem: string; publicKeyBase64: string };
let root: string, userData: string, dist: string;
let running: ChildProcess | null = null;
interface Item { component: string; version: string; url: string; keyId: string; provides: object; requires: object; notes: string }

function pack(component: "agent" | "web", version: string, dir: string, extra: object = {}): Item {
  const { bytes } = packDir(dir) as { bytes: Buffer };
  mkdirSync(join(root, "packages"), { recursive: true });
  writeFileSync(join(root, "packages", `${component}-${version}.tgz`), bytes);
  return { ...(describePackage(bytes, { component, version, platform: "win-x64", privateKeyPem: keys.privateKeyPem }) as object), component, version, url: `https://releases.test/${component}-${version}.tgz`, keyId: "k1", provides: {}, requires: {}, notes: "", ...extra };
}
const offer = (...plan: Item[]): void => writeFileSync(join(root, "answer.json"), JSON.stringify({ ok: true, plan, heldBack: [] }));

interface Run { call: (name: string, body?: unknown) => Promise<any>; page: (path: string) => Promise<number>; ended: Promise<{ exit?: number; events?: string[] }>; log: () => string }

/** Starts the app and signs in with the one-time link that the tray icon would open. */
async function start(): Promise<Run> {
  const p = spawn(process.execPath, [join(AGENT, "test/fixtures/fake-electron.cjs"), join(dist, "main/launcher.js")], {
    env: { ...process.env, USER_DATA: userData, APP_VERSION: pkg.version, ANSWER: join(root, "answer.json"), PACKAGES: join(root, "packages"), TALLYSYNC_UPDATE_DEV: "1", TALLYSYNC_UPDATE_ENDPOINT: "https://releases.test/check", TALLYSYNC_TRUST_KEYS: JSON.stringify([{ id: "k1", key: keys.publicKeyBase64 }]) },
  });
  running = p;
  let out = "";
  let end: (v: { exit?: number; events?: string[] }) => void;
  const ended = new Promise<{ exit?: number; events?: string[] }>((r) => { end = r; });
  let opened: (u: string) => void;
  const link = new Promise<string>((r) => { opened = r; });
  const read = (b: Buffer): void => {
    out += b.toString();
    for (const l of b.toString().split("\n")) {
      if (!l.startsWith("@@")) continue;
      const m = JSON.parse(l.slice(2)) as { open?: string; exit?: number };
      if (m.open !== undefined) opened(m.open);
      if (m.exit !== undefined) end(m);
    }
  };
  p.stdout.on("data", read);
  p.stderr.on("data", (b: Buffer) => { out += b.toString(); });
  p.on("exit", () => end({}));
  const url = await Promise.race([link, ended.then(() => null)]);
  if (url === null) return { call: async () => null, page: async () => 0, ended, log: () => out };
  const origin = new URL(url).origin;
  const cookie = ((await fetch(url, { redirect: "manual" })).headers.get("set-cookie") ?? "").split(";")[0]!;
  const get = ["state", "activity"];
  return {
    call: async (name, body) => ((await (await fetch(`${origin}/api/${name}`, get.includes(name) ? { headers: { cookie } } : { method: "POST", headers: { cookie, origin, "content-type": "application/json" }, body: JSON.stringify(body ?? {}) })).json()) as { data: unknown }).data,
    page: async (path) => (await fetch(`${origin}${path}`, { headers: { cookie } })).status,
    ended,
    log: () => out,
  };
}
async function until<T>(what: string, fn: () => Promise<T | null | false>, log: () => string): Promise<T> {
  const end = Date.now() + 40_000;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}\n${log()}`);
    await new Promise((r) => setTimeout(r, 150));
  }
}
const update = async (r: Run): Promise<any> => (await r.call("state")).update;
const kind = (r: Run, k: string): Promise<any> => until(`components ${k}`, async () => { const u = await update(r); return u.components.kind === k && u; }, r.log);
const stop = async (r: Run): Promise<void> => { running?.kill(); await r.ended; running = null; };
const store = (): ComponentStore => new ComponentStore(join(userData, "components"));

beforeAll(() => {
  if (!existsSync(join(BUILT, "web-app/server.js"))) throw new Error("Run `npm run build` first: this test starts the built website.");
  root = mkdtempSync(join(tmpdir(), "ts-update-"));
  userData = join(root, "data");
  // Its own build beside the real node_modules: build.test.ts rebuilds dist/ at the same time.
  dist = join(AGENT, ".mock", "e2e-dist");
  rmSync(dist, { recursive: true, force: true });
  execFileSync(process.execPath, [join(AGENT, "scripts/build-main.mjs"), dist], { cwd: AGENT });
  cpSync(join(BUILT, "web-app"), join(dist, "web-app"), { recursive: true });
  mkdirSync(userData);
}, 60_000);
afterAll(() => {
  running?.kill();
  rmSync(root, { recursive: true, force: true });
  rmSync(dist, { recursive: true, force: true });
});

describe("layered update, end to end", () => {
  it("a website is switched while the agent keeps running, and is still used after a restart", async () => {
    offer(pack("web", "9.0.0", join(dist, "web-app"), { requires: { agent_api: ">=1" } }));
    let r = await start();
    const before = await kind(r, "available");
    expect(before.layers).toMatchObject({ runtime: pkg.version, agent: pkg.version });
    await r.call("components-apply");
    const u = await kind(r, "applied");
    expect(u.layers.web).toBe("9.0.0");
    expect(await r.page("/w/reports")).toBe(200);
    await stop(r);
    offer();
    r = await start();
    expect((await until("website", async () => { const x = await update(r); return x.layers.web !== null && x; }, r.log)).layers.web).toBe("9.0.0");
    await stop(r);
  }, 120_000);

  it("a website that does not start is undone, the old one never stops, and it is not offered again", async () => {
    const bad = join(root, "bad-web");
    mkdirSync(bad, { recursive: true });
    writeFileSync(join(bad, "server.js"), "process.exit(1)");
    offer(pack("web", "9.1.0", bad));
    const r = await start();
    await kind(r, "available");
    await r.call("components-apply");
    const u = await kind(r, "error");
    expect(u.components.message).toMatch(/undone/);
    expect(u.layers.web).toBe("9.0.0");
    expect(await r.page("/w/reports")).toBe(200);
    await r.call("update-check");
    await kind(r, "upToDate");
    await stop(r);
  }, 120_000);

  it("a broken agent is undone by the launcher: old version, old data", async () => {
    const bad = join(root, "bad-agent");
    mkdirSync(bad, { recursive: true });
    // It harms the data first, like a new version that changes the database and then fails.
    writeFileSync(join(bad, "index.js"), `require("node:fs").writeFileSync(require("node:path").join(process.env.USER_DATA, "tally.db"), "ruined"); throw new Error("broken");`);
    writeFileSync(join(bad, "package.json"), `{"type":"commonjs"}`);
    offer(pack("agent", "9.0.0", bad));
    let r = await start();
    await kind(r, "available");
    await r.call("components-apply");
    expect(await r.ended).toMatchObject({ exit: 0, events: ["relaunch"] });
    r = await start();
    expect(await r.ended).toMatchObject({ exit: 1, events: ["relaunch"] });
    expect(readFileSync(join(userData, "tally.db"), "utf8")).toBe("ruined");
    offer();
    r = await start();
    expect((await kind(r, "upToDate")).layers.agent).toBe(pkg.version);
    expect(store().isRejected("agent", "9.0.0")).toBe(true);
    expect(store().state().trial).toBeUndefined();
    expect(existsSync(join(userData, "before-update"))).toBe(false);
    await stop(r);
  }, 120_000);

  it("a good agent takes over after a restart and stays", async () => {
    const good = join(root, "good-agent");
    cpSync(join(dist, "agent-layer"), good, { recursive: true });
    const code = readFileSync(join(good, "index.js"), "utf8");
    writeFileSync(join(good, "index.js"), code.replace(`"${pkg.version}"`, `"9.0.1"`));
    offer(pack("agent", "9.0.1", good, { provides: { agent_api: 1 } }));
    let r = await start();
    await kind(r, "available");
    await r.call("components-apply");
    expect(await r.ended).toMatchObject({ events: ["relaunch"] });
    r = await start();
    const u = await kind(r, "upToDate");
    expect(u.layers).toEqual({ runtime: pkg.version, agent: "9.0.1", web: "9.0.0" });
    expect(store().state().trial).toBeUndefined();
    expect(existsSync(join(userData, "before-update"))).toBe(false);
    await stop(r);
  }, 120_000);
});
