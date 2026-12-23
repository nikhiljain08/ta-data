import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentApi } from "../src/main/agent-api";
import type { QueryApi } from "../src/main/query/types";
import { PinStore } from "../src/main/web/pin";
import { cleanHost, deviceName, RemoteStore } from "../src/main/web/remote";
import { startWebServer, type WebServer } from "../src/main/web/server";

const HOST = "my-pc.tail12.ts.net";
const LOCAL_SECRET = "ab".repeat(32);
const calls: string[] = [];
const note = (n: string) => (): never => void calls.push(n) as never;
const agent = {
  state: () => ({ state: "idle", companies: [], selected: null, progress: {}, update: { version: "1" } }), activity: () => [], chooseCompanies: note("choose"), pause: note("pause"), resume: note("resume"),
  syncNow: note("sync"), updateCheck: note("ucheck"), updateInstall: note("uinstall"), updateDownload: note("udl"), componentsApply: note("capply"), backup: note("backup"), restore: note("restore"),
} as unknown as AgentApi;
const queries = { companies: () => [{ guid: "g" }] } as unknown as QueryApi;
const importer = { get: note("import"), post: note("import") } as never;

interface Res { status: number; headers: IncomingHttpHeaders; body: string }
let dir = "";
let s: WebServer;
let app: Server;
let seen: IncomingHttpHeaders = {};
let clock = 0;
let remote: RemoteStore;
let pin: PinStore;

const call = (method: string, path: string, headers: Record<string, string>, body?: string): Promise<Res> =>
  new Promise((resolve, reject) => {
    const r = request({ host: "127.0.0.1", port: s.port, method, path, headers }, (res) => {
      let b = "";
      res.on("data", (c: Buffer) => (b += c.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: b }));
    });
    r.on("error", reject);
    r.end(body);
  });
/** What `tailscale serve` adds to a request. */
const ts = (more: Record<string, string> = {}): Record<string, string> => ({ Host: HOST, "X-Forwarded-For": "100.64.0.7", "X-Forwarded-Host": HOST, "X-Forwarded-Proto": "https", "Tailscale-User-Login": "owner@example.com", ...more });
const localHeaders = (): Record<string, string> => ({ Host: `127.0.0.1:${s.port}`, Cookie: `ts_session=${LOCAL_SECRET}`, Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" });
const local = (name: string, body: unknown = {}): Promise<Res> => call("POST", `/api/${name}`, localHeaders(), JSON.stringify(body));
const localState = async (): Promise<Record<string, unknown>> => (JSON.parse((await call("GET", "/api/state", localHeaders())).body) as { data: Record<string, unknown> }).data;
const login = (p: string, more: Record<string, string> = {}): Promise<Res> => call("POST", "/login", ts({ Origin: `https://${HOST}`, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Mozilla/5.0 (iPhone)", ...more }), `pin=${p}`);
const phone = async (): Promise<string> => String((await login("123456")).headers["set-cookie"]?.[0]).split(";")[0] as string;
const post = (name: string, cookie: string, more: Record<string, string> = {}): Promise<Res> => call("POST", `/api/${name}`, ts({ Cookie: cookie, Origin: `https://${HOST}`, "Content-Type": "application/json", ...more }), "{}");
const turnOn = (): Promise<Res> => local("remote-on", { host: HOST, pin: "123456" });

beforeEach(async () => {
  calls.length = 0;
  clock = Date.parse("2026-12-23T10:00:00Z");
  dir = mkdtempSync(join(tmpdir(), "remote-"));
  pin = new PinStore(join(dir, "web.pin"));
  pin.set("123456");
  remote = new RemoteStore(join(dir, "web.remote"), join(dir, "web.pin"), () => clock);
  app = createServer((q, r) => { seen = q.headers; r.end("page"); });
  await new Promise<void>((r) => app.listen(0, "127.0.0.1", () => r()));
  s = await startWebServer({ queries, agent, importer, secret: LOCAL_SECRET, port: 0, pin, remote, bearer: "tok", app: { port: () => (app.address() as { port: number }).port, secret: "p" } });
});
afterEach(async () => { await s.close(); app.close(); rmSync(dir, { recursive: true, force: true }); });

describe("remote access: who gets in", () => {
  it("is off until the owner turns it on, and nothing is answered while off", async () => {
    expect((await call("GET", "/", ts())).status).toBe(403);
    expect((await login("123456")).status).toBe(403);
    await turnOn();
    expect((await call("GET", "/w/", ts())).status).toBe(401);
    await local("remote-off");
    expect((await call("GET", "/", ts())).status).toBe(403);
  });
  it("a device that claims to be this computer is still a remote one", async () => {
    await turnOn();
    const me = `127.0.0.1:${s.port}`;
    // Even with the real local cookie, the tray link or the website's own token.
    for (const h of [ts({ Host: me }), ts({ Host: me, Cookie: `ts_session=${LOCAL_SECRET}` }), { Host: me, "X-Forwarded-For": "1.2.3.4", Cookie: `ts_session=${LOCAL_SECRET}` }]) {
      expect((await call("GET", "/w/", h)).status).toBe(403);
    }
    const u = new URL(s.loginUrl());
    expect((await call("GET", `/${u.search}`, ts())).status).toBe(401);
    expect((await call("GET", "/w/", ts({ Cookie: `ts_session=${LOCAL_SECRET}` }))).status).toBe(401);
    expect((await call("POST", "/api/companies", ts({ Authorization: "Bearer tok", "Content-Type": "application/json", Origin: `https://${HOST}` }), "{}")).status).toBe(401);
  });
  it("refuses the public internet, other tunnels, other names and plain http", async () => {
    await turnOn();
    const without = (k: string): Record<string, string> => Object.fromEntries(Object.entries(ts()).filter(([n]) => n !== k));
    for (const h of [ts({ "Tailscale-Funnel-Request": "?1" }), without("Tailscale-User-Login"), ts({ Host: "other.tail12.ts.net" }), ts({ Host: "evil.example" }), ts({ "X-Forwarded-Proto": "http" }), { Host: HOST }, { Host: HOST, "Cf-Connecting-Ip": "1.1.1.1" }]) {
      expect((await call("GET", "/", h)).status).toBe(403);
    }
  });
  it("the PIN signs one device in, with its own cookie that is useless on this computer", async () => {
    await turnOn();
    const r = await login("123456");
    expect(r.status).toBe(302);
    const c = String(r.headers["set-cookie"]?.[0]);
    expect(c).toMatch(/^__Host-ts_remote=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Strict; Path=\//);
    const cookie = c.split(";")[0] as string;
    expect((await call("GET", "/w/", ts({ Cookie: cookie }))).body).toBe("page");
    expect((await call("GET", "/w/", { Host: `127.0.0.1:${s.port}`, Cookie: cookie })).status).toBe(401);
    // A stolen cookie does not work for another Tailscale account.
    expect((await call("GET", "/w/", ts({ Cookie: cookie, "Tailscale-User-Login": "x@example.com" }))).status).toBe(401);
    expect(readFileSync(join(dir, "web.remote"), "utf8")).not.toContain(cookie.split("=")[1]);
  });
  it("sign-in needs the page's own origin", async () => {
    await turnOn();
    expect((await login("123456", { Origin: "https://evil.example" })).status).toBe(403);
    expect((await login("123456", { Origin: `http://${HOST}` })).status).toBe(403);
  });
  it("wrong PINs lock remote sign-in, and never the owner at this computer", async () => {
    await turnOn();
    expect((await login("000000")).body).toContain("4 tries left");
    for (let i = 0; i < 4; i++) await login("000000");
    const r = await login("123456");
    expect(r.status).toBe(401);
    expect(r.body).toContain("Too many tries. Wait 60 seconds");
    expect(pin.lockedFor()).toBe(0);
    clock += 61_000;
    expect((await login("123456")).status).toBe(302);
  });
});

describe("remote access: what a device may do", () => {
  it("reads and Sync now, and nothing else", async () => {
    await turnOn();
    const c = await phone();
    expect((await post("companies", c)).status).toBe(200);
    expect((await post("sync-now", c)).status).toBe(200);
    expect(calls).toEqual(["sync"]);
    calls.length = 0;
    for (const n of ["pause", "resume", "choose-companies", "set-pin", "clear-pin", "backup", "restore", "update-check", "update-install", "update-download", "components-apply", "remote-on", "remote-off", "remote-sign-out"]) {
      expect((await post(n, c)).status, n).toBe(403);
    }
    for (const m of ["GET", "POST"]) expect((await call(m, "/api/import/send", ts({ Cookie: c, Origin: `https://${HOST}` }))).status).toBe(403);
    expect(calls).toEqual([]);
    expect(remote.on).toBe(true);
  });
  it("another site cannot use the device's sign-in", async () => {
    await turnOn();
    expect((await post("sync-now", await phone(), { Origin: "https://evil.example" })).status).toBe(403);
    expect(calls).toEqual([]);
  });
  it("its state says it is remote and not who else is signed in", async () => {
    await turnOn();
    const d = (JSON.parse((await call("GET", "/api/state", ts({ Cookie: await phone() }))).body) as { data: Record<string, unknown> }).data;
    expect(d).toMatchObject({ remote: true, pinSet: true });
    expect(d).not.toHaveProperty("remoteAccess");
    expect(d).not.toHaveProperty("update");
  });
  it("the website app is not told about the tunnel or the account", async () => {
    await turnOn();
    await call("GET", "/w/x", ts({ Cookie: await phone() }));
    expect(Object.keys(seen).filter((k) => /forwarded|tailscale|cookie/.test(k))).toEqual([]);
    expect(seen["x-tallysync-proxy"]).toBe("p");
  });
});

describe("remote access: the owner's controls", () => {
  it("needs a PIN, a Tailscale name, the right PIN and 6 digits", async () => {
    const why = async (b: unknown): Promise<string> => (JSON.parse((await local("remote-on", b)).body) as { error: string }).error;
    expect(await why({ host: "evil.example", pin: "123456" })).toContain(".ts.net");
    expect(await why({ host: HOST, pin: "999999" })).toContain("not right");
    pin.set("1234");
    expect(await why({ host: HOST, pin: "1234" })).toContain("at least 6");
    pin.clear();
    expect(await why({ host: HOST, pin: "123456" })).toContain("Set a sign-in PIN first");
    expect(remote.on).toBe(false);
  });
  it("lists devices, signs out one, and all", async () => {
    await turnOn();
    const [a, b] = [await phone(), await phone()];
    const ra = (await localState())["remoteAccess"] as { devices: { id: string; name: string; login: string }[]; port: number };
    expect(ra.port).toBe(s.port);
    expect(ra.devices).toHaveLength(2);
    expect(ra.devices[0]).toMatchObject({ name: "iPhone", login: "owner@example.com" });
    expect(JSON.stringify(ra)).not.toContain("hash");
    await local("remote-sign-out", { id: ra.devices[0]?.id });
    expect([a, b].length).toBe(2);
    const alive = async (): Promise<number> => (await Promise.all([a, b].map((c) => call("GET", "/w/", ts({ Cookie: c }))))).filter((r) => r.status === 200).length;
    expect(await alive()).toBe(1);
    await local("remote-sign-out");
    expect(await alive()).toBe(0);
  });
  it("a new PIN and turning it off sign every device out; signing out on the phone ends its sign-in", async () => {
    await turnOn();
    const dead = async (c: string): Promise<boolean> => (await call("GET", "/w/", ts({ Cookie: c }))).status === 401;
    let c = await phone();
    await post("sign-out", c);
    expect(await dead(c)).toBe(true);
    c = await phone();
    expect((await local("set-pin", { pin: "4321", current: "123456" })).body).toContain("at least 6");
    expect((await local("clear-pin", { current: "123456" })).body).toContain("Turn off remote access first");
    expect(await dead(c)).toBe(false);
    await local("set-pin", { pin: "654321", current: "123456" });
    expect(await dead(c)).toBe(true);
    c = String((await login("654321")).headers["set-cookie"]?.[0]).split(";")[0] as string;
    await local("remote-off");
    await local("remote-on", { host: HOST, pin: "654321" });
    expect(await dead(c)).toBe(true);
  });
  it("lasts over a restart, for 30 days, and a broken file means off", async () => {
    await turnOn();
    const token = remote.add("iPhone", "o");
    const again = (): RemoteStore => new RemoteStore(join(dir, "web.remote"), join(dir, "web.pin"), () => clock);
    expect(again().find(token, "o")?.name).toBe("iPhone");
    clock += 31 * 86_400_000;
    expect(again().find(token, "o")).toBeNull();
    writeFileSync(join(dir, "web.remote"), '{"on":true,"host":"evil.example","devices":[]}');
    expect(again().on).toBe(false);
    writeFileSync(join(dir, "web.remote"), "{");
    expect(again().on).toBe(false);
  });
  it("cleans the name and tells devices apart", () => {
    expect(cleanHost(" https://My-PC.tail12.ts.net/ ")).toBe(HOST);
    for (const h of ["ts.net", "a.ts.net", "my-pc.tail12.ts.net.evil.com", "my-pc.tail12.ts.net:443", "a b.t.ts.net", 5, ""]) expect(cleanHost(h)).toBeNull();
    expect(deviceName("Mozilla/5.0 (Linux; Android 15) Mobile")).toBe("Android phone");
    expect(deviceName(undefined)).toBe("Device");
  });
});
