import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentApi } from "../src/main/agent-api";
import type { QueryApi } from "../src/main/query/types";
import { startWebServer, type WebServer } from "../src/main/web/server";

const SECRET = "cd".repeat(32);
const BEARER = "tok-123";
const PROXY = "proxy-secret";
const closers: (() => Promise<void> | void)[] = [];
afterEach(async () => void (await Promise.all(closers.splice(0).map((c) => c()))));

const queries = { companies: () => [{ id: 1, name: "Abc" }], kpis: () => ({}), list: () => ({}), detail: () => null, syncHealth: () => ({}) } as unknown as QueryApi;
const agent = { state: () => ({}), activity: () => [], pause: () => {} } as unknown as AgentApi;

async function setup(appUp = true): Promise<{ web: WebServer; seen: { headers: Record<string, string | string[] | undefined>; url: string }[] }> {
  const seen: { headers: Record<string, string | string[] | undefined>; url: string }[] = [];
  const upstream: Server = createServer((req, res) => {
    seen.push({ headers: req.headers, url: req.url ?? "" });
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": "default-src none" });
    res.end("<html>next</html>");
  });
  await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", () => r()));
  closers.push(() => new Promise<void>((r) => upstream.close(() => r())));
  const root = mkdtempSync(join(tmpdir(), "web-"));
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "dashboard.html"), "<html>dash</html>");
  const up = (upstream.address() as { port: number }).port;
  const web = await startWebServer({ queries, agent, root, secret: SECRET, port: 0, bearer: BEARER, app: { port: () => (appUp ? up : null), secret: PROXY } });
  closers.push(() => web.close());
  return { web, seen };
}

const call = (port: number, path: string, headers: Record<string, string> = {}, method = "GET", body?: string) =>
  new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    const r = request({ host: "127.0.0.1", port, path, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const c: Buffer[] = [];
      res.on("data", (x: Buffer) => c.push(x));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(c).toString() }));
    });
    r.on("error", reject);
    r.end(body);
  });
const cookieOf = async (w: WebServer): Promise<string> => {
  const u = new URL(w.loginUrl());
  const r = await call(w.port, `${u.pathname}${u.search}`);
  return (r.headers["set-cookie"] as string[])[0]!.split(";")[0]!;
};

describe("bearer token for the website app", () => {
  it("reads data routes from loopback without the cookie", async () => {
    const { web } = await setup();
    const r = await call(web.port, "/api/companies", { Authorization: `Bearer ${BEARER}`, "Content-Type": "application/json", Origin: `http://127.0.0.1:${web.port}` }, "POST", "{}");
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({ ok: true });
  });
  it("refuses a wrong token and every control route", async () => {
    const { web } = await setup();
    const h = { "Content-Type": "application/json", Origin: `http://127.0.0.1:${web.port}` };
    expect((await call(web.port, "/api/companies", { ...h, Authorization: "Bearer nope" }, "POST", "{}")).status).toBe(401);
    expect((await call(web.port, "/api/pause", { ...h, Authorization: `Bearer ${BEARER}` }, "POST", "{}")).status).toBe(403);
    expect((await call(web.port, "/api/set-pin", { ...h, Authorization: `Bearer ${BEARER}` }, "POST", "{}")).status).toBe(403);
  });
  it("does not open the app pages", async () => {
    const { web, seen } = await setup();
    expect((await call(web.port, "/o/local/c/all", { Authorization: `Bearer ${BEARER}` })).status).toBe(401);
    expect(seen).toHaveLength(0);
  });
});

describe("website app proxy", () => {
  it("refuses without the session cookie and never reaches the app", async () => {
    const { web, seen } = await setup();
    expect((await call(web.port, "/o/local/c/all")).status).toBe(401);
    expect((await call(web.port, "/_next/static/x.js")).status).toBe(401);
    expect(seen).toHaveLength(0);
  });
  it("passes /o/ and /_next/ to the app with the proxy secret, without the cookie, and sets its own CSP", async () => {
    const { web, seen } = await setup();
    const cookie = await cookieOf(web);
    const r = await call(web.port, "/o/local/c/all?x=1", { Cookie: cookie });
    expect(r.status).toBe(200);
    expect(r.body).toBe("<html>next</html>");
    expect(String(r.headers["content-security-policy"])).toContain("script-src 'self' 'unsafe-inline'");
    expect(seen[0]!.url).toBe("/o/local/c/all?x=1");
    expect(seen[0]!.headers["x-tallysync-proxy"]).toBe(PROXY);
    expect(seen[0]!.headers["cookie"]).toBeUndefined();
    expect(seen[0]!.headers["host"]).toBe(`127.0.0.1:${web.port}`);
  });
  it("only GET and HEAD go through; the agent page still comes from the front door", async () => {
    const { web } = await setup();
    const cookie = await cookieOf(web);
    expect((await call(web.port, "/o/local", { Cookie: cookie, Origin: `http://127.0.0.1:${web.port}` }, "POST", "x")).status).toBe(405);
    expect((await call(web.port, "/", { Cookie: cookie })).body).toBe("<html>dash</html>");
  });
  it("says so while the app is not up", async () => {
    const { web } = await setup(false);
    expect((await call(web.port, "/o/local", { Cookie: await cookieOf(web) })).status).toBe(503);
  });
});
