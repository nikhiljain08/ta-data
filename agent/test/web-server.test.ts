import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startWebServer, type WebServer } from "../src/main/web/server";
import { FAVICON_ICO_BASE64, FAVICON_SVG } from "../src/main/web/favicon";
import type { QueryApi } from "../src/main/query/types";
import { QueryInputError } from "../src/main/query/validate";
import type { AgentApi } from "../src/main/agent-api";

const SECRET = "ab".repeat(32);
const servers: WebServer[] = [];
afterEach(async () => void (await Promise.all(servers.splice(0).map((s) => s.close()))));

const queries: QueryApi = {
  companies: () => [{ id: 1, guid: "g", name: "Abc", currency: "INR", booksFrom: "20240401", lastSyncAt: null, hasData: false, stockSyncedAt: null }],
  kpis: () => {
    throw new QueryInputError("bad company");
  },
  list: () => {
    throw new Error("SELECT secret FROM ledgers exploded at C:\\Users\\x");
  },
  detail: () => null,
  syncHealth: () => ({ status: "never", companies: [] }) as never,
  groupSums: () => [],
  monthly: () => [],
  report: () => ({ kind: "trial-balance", rows: [], totals: [] }),
};

const calls: string[] = [];
const agent: AgentApi = {
  state: () => ({ state: "idle", companies: [], selected: null, progress: {} }),
  activity: () => [],
  componentsApply: () => undefined,
  chooseCompanies: async (g) => void calls.push(`choose:${g.join(",")}`),
  pause: () => void calls.push("pause"),
  resume: () => void calls.push("resume"),
  syncNow: () => void calls.push("sync"),
  updateCheck: () => void calls.push("ucheck"),
  updateInstall: () => "busy",
  updateDownload: () => void calls.push("udl"),
  backup: async (p) => ({ ok: true, message: `backup:${p}` }),
  restore: async () => ({ ok: false, error: "Wrong passphrase" }),
};

async function boot(): Promise<WebServer> {
  const s = await startWebServer({ queries, agent, secret: SECRET, port: 0 });
  servers.push(s);
  return s;
}

interface Res {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}
function call(port: number, o: { method?: string; path?: string; headers?: Record<string, string>; body?: string; host?: string }): Promise<Res> {
  return new Promise((resolve, reject) => {
    const r = request({ host: "127.0.0.1", port, method: o.method ?? "GET", path: o.path ?? "/", headers: { Host: o.host ?? `127.0.0.1:${port}`, ...o.headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    r.on("error", reject);
    r.end(o.body);
  });
}
const post = (port: number, name: string, cookie: string | null, body = "{}", extra: Record<string, string> = {}) =>
  call(port, { method: "POST", path: `/api/${name}`, headers: { "Content-Type": "application/json", ...(cookie === null ? {} : { Cookie: cookie }), ...extra }, body });
// The browser always sends Origin on a POST; the helper adds it unless a test says otherwise.
const postO = (port: number, name: string, cookie: string | null, body = "{}") => post(port, name, cookie, body, { Origin: `http://127.0.0.1:${port}` });

async function signIn(s: WebServer): Promise<string> {
  const url = new URL(s.loginUrl());
  const r = await call(s.port, { path: `${url.pathname}${url.search}` });
  expect(r.status).toBe(302);
  return (r.headers["set-cookie"] as string[])[0]!.split(";")[0]!;
}

describe("sign-in", () => {
  it("binds to 127.0.0.1", async () => {
    const s = await boot();
    expect(s.loginUrl()).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?c=[0-9a-f]{48}$/);
  });
  it("a login link signs in once, sets an HttpOnly SameSite=Strict cookie, and then is dead", async () => {
    const s = await boot();
    const u = new URL(s.loginUrl());
    const first = await call(s.port, { path: `${u.pathname}${u.search}` });
    expect(first.status).toBe(302);
    const cookie = String((first.headers["set-cookie"] as string[])[0]);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect((await call(s.port, { path: `${u.pathname}${u.search}` })).status).toBe(401);
  });
  it("a login link expires after 60 seconds", async () => {
    const s = await boot();
    const u = new URL(s.loginUrl());
    const real = Date.now;
    Date.now = () => real() + 61_000;
    try {
      expect((await call(s.port, { path: `${u.pathname}${u.search}` })).status).toBe(401);
    } finally {
      Date.now = real;
    }
  });
  it("a made-up code and a made-up cookie are refused", async () => {
    const s = await boot();
    expect((await call(s.port, { path: "/?c=nope" })).status).toBe(401);
    expect((await call(s.port, { headers: { Cookie: "ts_session=wrong" } })).status).toBe(401);
    expect((await post(s.port, "companies", "ts_session=wrong")).status).toBe(401);
  });
});

describe("favicon", () => {
  it("is served before the sign-in, and only to this computer's own names", async () => {
    const s = await boot();
    const svg = await call(s.port, { path: "/favicon.svg" });
    expect(svg.status).toBe(200);
    expect(svg.headers["content-type"]).toBe("image/svg+xml");
    expect(svg.body).toContain("<svg");
    const ico = await call(s.port, { path: "/favicon.ico" });
    expect(ico.status).toBe(200);
    expect(ico.headers["content-type"]).toBe("image/x-icon");
    expect((await call(s.port, { path: "/favicon.ico", host: "evil.example:80" })).status).toBe(403);
    expect((await call(s.port, { method: "POST", path: "/favicon.ico" })).status).toBe(401);
  });
  it("is the same as the website's, made by web/scripts/make-favicon.mjs", () => {
    const web = join(__dirname, "../../web/src/app");
    expect(FAVICON_SVG).toBe(readFileSync(join(web, "icon.svg"), "utf8").trim());
    expect(Buffer.from(FAVICON_ICO_BASE64, "base64").equals(readFileSync(join(web, "favicon.ico")))).toBe(true);
  });
});

describe("pages", () => {
  it("sends a signed-in visitor from / to the website app, and serves no files of its own", async () => {
    const s = await boot();
    const c = await signIn(s);
    const r = await call(s.port, { headers: { Cookie: c } });
    expect(r.status).toBe(302);
    expect(r.headers["location"]).toBe("/w/");
    for (const p of ["/index.html", "/dashboard.html", "/assets/app.js", "/../package.json", "/%2e%2e/package.json", "/..%5c..%5cwindows"]) {
      expect((await call(s.port, { path: p, headers: { Cookie: c } })).status).toBe(404);
    }
  });
  it("sends security headers", async () => {
    const s = await boot();
    const c = await signIn(s);
    const r = await call(s.port, { headers: { Cookie: c } });
    expect(r.headers["content-security-policy"]).toMatch(/default-src 'self'/);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("data API", () => {
  it("answers each read with the same reply shape the window used", async () => {
    const s = await boot();
    const c = await signIn(s);
    const ok = JSON.parse((await postO(s.port, "companies", c)).body);
    expect(ok.ok).toBe(true);
    expect(ok.data[0].name).toBe("Abc");
    expect(JSON.parse((await postO(s.port, "kpis", c, JSON.stringify({ company: "x" }))).body)).toEqual({ ok: false, error: "bad company" });
    expect(JSON.parse((await postO(s.port, "detail", c, "{}")).body)).toEqual({ ok: true, data: null });
    expect(JSON.parse((await postO(s.port, "report", c, JSON.stringify({ kind: "trial-balance", company: "all" }))).body)).toEqual({ ok: true, data: { kind: "trial-balance", rows: [], totals: [] } });
  });
  it("an unexpected failure gives a generic message, not SQL or a path", async () => {
    const s = await boot();
    const c = await signIn(s);
    const r = await postO(s.port, "list", c);
    expect(JSON.parse(r.body)).toEqual({ ok: false, error: "Could not read the data." });
    expect(r.body).not.toMatch(/SELECT|Users/);
  });
  it("controls: state is a GET, and each control steers only the agent", async () => {
    const s = await boot();
    const c = await signIn(s);
    calls.length = 0;
    const st = await call(s.port, { path: "/api/state", headers: { Cookie: c } });
    expect(JSON.parse(st.body).data.state).toBe("idle");
    const o = { Origin: `http://127.0.0.1:${s.port}` };
    for (const n of ["pause", "resume", "sync-now", "retry", "update-check", "update-download"]) expect((await post(s.port, n, c, "{}", o)).status).toBe(200);
    expect(calls).toEqual(["pause", "resume", "sync", "sync", "ucheck", "udl"]);
    expect(JSON.parse((await post(s.port, "update-install", c, "{}", o)).body)).toEqual({ ok: true, data: "busy" });
    expect(JSON.parse((await post(s.port, "choose-companies", c, JSON.stringify({ guids: ["a", "b"] }), o)).body).ok).toBe(true);
    expect(calls).toContain("choose:a,b");
    expect(JSON.parse((await post(s.port, "backup", c, JSON.stringify({ passphrase: "correct horse" }), o)).body).data.message).toBe("backup:correct horse");
    expect(JSON.parse((await post(s.port, "restore", c, JSON.stringify({ passphrase: "x" }), o)).body).data.ok).toBe(false);
  });
  it("controls: bad input is refused, and a control without Origin or cookie does nothing", async () => {
    const s = await boot();
    const c = await signIn(s);
    calls.length = 0;
    const o = { Origin: `http://127.0.0.1:${s.port}` };
    expect((await post(s.port, "choose-companies", c, JSON.stringify({ guids: [1] }), o)).status).toBe(400);
    expect((await post(s.port, "choose-companies", c, "{}", o)).status).toBe(400);
    expect((await post(s.port, "backup", c, "{}", o)).status).toBe(400);
    expect((await post(s.port, "pause", c)).status).toBe(403);
    expect((await post(s.port, "pause", c, "{}", { Origin: "http://evil.example" })).status).toBe(403);
    expect((await post(s.port, "pause", null, "{}", o)).status).toBe(401);
    expect(calls).toEqual([]);
  });
  it("has no route that writes: only POST on the known names", async () => {
    const s = await boot();
    const c = await signIn(s);
    expect((await post(s.port, "tally-import", c, "{}", { Origin: `http://127.0.0.1:${s.port}` })).status).toBe(404);
    expect((await postO(s.port, "__proto__", c)).status).toBe(404);
    expect((await postO(s.port, "constructor", c)).status).toBe(404);
    for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
      expect((await call(s.port, { method, path: "/api/companies", headers: { Cookie: c, "Content-Type": "application/json" } })).status).toBe(405);
    }
  });
  it("needs JSON, a small body, valid JSON and a matching Origin", async () => {
    const s = await boot();
    const c = await signIn(s);
    expect((await call(s.port, { method: "POST", path: "/api/companies", headers: { Cookie: c, "Content-Type": "text/plain" }, body: "{}" })).status).toBe(415);
    expect((await post(s.port, "companies", c, "x".repeat(70000), { Origin: `http://127.0.0.1:${s.port}` })).status).toBe(413);
    expect((await postO(s.port, "companies", c, "{nope")).status).toBe(400);
    expect((await post(s.port, "companies", c, "{}", { Origin: "http://evil.example" })).status).toBe(403);
    expect((await post(s.port, "companies", c, "{}", { Origin: `http://127.0.0.1:${s.port}` })).status).toBe(200);
  });
});

describe("DNS rebinding", () => {
  it("refuses any Host that is not this address, even with a valid cookie", async () => {
    const s = await boot();
    const c = await signIn(s);
    for (const host of ["evil.example", `evil.example:${s.port}`, "127.0.0.1", `127.0.0.1:${s.port + 1}`]) {
      expect((await call(s.port, { host, headers: { Cookie: c } })).status).toBe(403);
      expect((await post(s.port, "companies", c, "{}", { Host: host, Origin: `http://${host}` })).status).toBe(403);
    }
    expect((await call(s.port, { host: `localhost:${s.port}`, headers: { Cookie: c } })).status).toBe(302);
  });
});

describe("start-up", () => {
  it("tries the next port when the first is busy", async () => {
    const a = await boot();
    const b = await startWebServer({ queries, agent, secret: SECRET, port: a.port, portTries: 5 });
    servers.push(b);
    expect(b.port).not.toBe(a.port);
  });
});

describe("sign-in page", () => {
  it("lets the form post carry its Origin, so the PIN check is not refused", async () => {
    const { PinStore } = await import("../src/main/web/pin");
    const dir = mkdtempSync(join(tmpdir(), "pin-"));
    const pin = new PinStore(join(dir, "web.pin"));
    pin.set("4321");
    const s = await startWebServer({ queries, agent, secret: SECRET, port: 0, pin });
    servers.push(s);
    const page = await call(s.port, {});
    expect(page.status).toBe(401);
    expect(page.headers["referrer-policy"]).toBe("same-origin");
    const ok = await call(s.port, { method: "POST", path: "/login", headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "pin=4321" });
    expect(ok.status).toBe(302);
    const bad = await call(s.port, { method: "POST", path: "/login", headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "pin=0000" });
    expect(bad.status).toBe(401);
    expect(bad.headers["referrer-policy"]).toBe("same-origin");
  });
});

describe("clear-pin", () => {
  it("needs the current PIN, then removes it", async () => {
    const { PinStore } = await import("../src/main/web/pin");
    const pin = new PinStore(join(mkdtempSync(join(tmpdir(), "pin-")), "web.pin"));
    pin.set("4321");
    const s = await startWebServer({ queries, agent, secret: SECRET, port: 0, pin });
    servers.push(s);
    const cookie = await signIn(s);
    const bad = await postO(s.port, "clear-pin", cookie, JSON.stringify({ current: "0000" }));
    expect(JSON.parse(bad.body)).toMatchObject({ ok: false });
    expect(pin.has()).toBe(true);
    const ok = await postO(s.port, "clear-pin", cookie, JSON.stringify({ current: "4321" }));
    expect(JSON.parse(ok.body)).toMatchObject({ ok: true });
    expect(pin.has()).toBe(false);
  });
});
