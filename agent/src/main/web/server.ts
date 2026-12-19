import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import type { AgentApi } from "../agent-api";
import { reply } from "../agent-api";
import type { DetailRequest, ListRequest, QueryApi, Scope } from "../query/types";

/**
 * The agent's website, served to this computer only (D61, D62): setup, sync control, status, backup and the dashboard.
 * Bound to 127.0.0.1; every request needs the session cookie. Data routes only read. The few control routes steer
 * the agent itself; none of them can reach Tally, and nothing in the agent ever writes to Tally (Rule 0).
 */
export interface WebServerOptions {
  queries: QueryApi;
  /** Setup and sync controls. */
  agent: AgentApi;
  /** Folder with the built dashboard (`dashboard.html` and `assets/`). */
  root: string;
  /** Secret behind the session cookie. Stable across restarts so the browser stays signed in. */
  secret: string;
  /** First port to try; the next ones are tried if it is busy. 0 = any free port (tests). */
  port?: number;
  portTries?: number;
  /** PIN sign-in. Without it only the one-time link signs in. */
  pin?: PinStore;
  /** Token the website app (a child process on a private port) sends to read the data API from this computer. */
  bearer?: string;
  /** The built website app. `/w/*` (pages, API routes, assets) is passed to it after the cookie check (D66). */
  app?: { port: () => number | null; secret: string };
}

export interface WebServer {
  port: number;
  /** A one-time link that signs the browser in. Valid for 60 seconds, works once. */
  loginUrl(): string;
  close(): Promise<void>;
}

class ActionInputError extends Error {}

import { isValidPin, type PinStore } from "./pin";

const COOKIE = "ts_session";
const CODE_TTL_MS = 60_000;
const BODY_MAX = 64 * 1024;
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const APP_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const DATA_ROUTES = new Set(["companies", "kpis", "list", "detail", "sync-health", "group-sums", "monthly"]);

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

function listFiles(dir: string, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) for (const [k, v] of listFiles(p, `${prefix}${name}/`)) out.set(k, v);
    else out.set(`${prefix}${name}`, p);
  }
  return out;
}

export async function startWebServer(o: WebServerOptions): Promise<WebServer> {
  if (!existsSync(join(o.root, "dashboard.html"))) throw new Error("the dashboard files are missing");
  // Only files found now can be served, so no request path ever reaches the disk.
  const files = listFiles(o.root);
  const codes = new Map<string, number>();
  let port = 0;

  const hostOk = (req: IncomingMessage): boolean => {
    const h = req.headers.host;
    return h === `127.0.0.1:${port}` || h === `localhost:${port}`;
  };
  const cookieOk = (req: IncomingMessage): boolean => {
    const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie ?? "");
    return m !== null && same(m[1] as string, o.secret);
  };
  const send = (res: ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}): void => {
    res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type, ...extra });
    res.end(body);
  };
  const text = (res: ServerResponse, status: number, msg: string): void => send(res, status, "text/plain; charset=utf-8", msg);

  const page = (body: string): string => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>TallySync</title><link rel=stylesheet href="/${css}"><body><main class="main" style="max-width:26rem;margin:4rem auto">${body}</main></body>`;
  const css = [...files.keys()].find((k) => k.endsWith(".css")) ?? "";
  const loginHtml = (note = ""): string =>
    page(`<h1>TallySync</h1><p>Enter your PIN to open the dashboard.</p>${note === "" ? "" : `<p role="alert" class="error">${note}</p>`}<form method="post" action="/login"><label class="field">PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="current-password" minlength="4" maxlength="12" autofocus required></label><div class="actions"><button class="primary" type="submit">Open</button></div></form><p class="hint">Forgot it? Use Open dashboard from the TallySync tray icon, then set a new PIN under Agent.</p>`);
  const FORM_CSP = SECURITY_HEADERS["Content-Security-Policy"].replace("form-action 'none'", "form-action 'self'");
  const signedOut = (res: ServerResponse): void => {
    if (o.pin?.has() === true) return send(res, 401, "text/html; charset=utf-8", loginHtml(), { "Content-Security-Policy": FORM_CSP });
    send(res, 401, "text/html; charset=utf-8", page("<h1>Open the dashboard from TallySync</h1><p>Use <b>Open dashboard</b> from the TallySync tray icon. This page only opens from there.</p>"));
  };
  const session = (): Record<string, string> => ({ "Set-Cookie": `${COOKIE}=${o.secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000` });

  const readBody = (req: IncomingMessage): Promise<string | null> =>
    new Promise((resolve) => {
      let size = 0;
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => {
        size += c.length;
        // Keep reading (and dropping) so the 413 reaches the client; the request timeout bounds this.
        if (size > BODY_MAX) resolve(null);
        else chunks.push(c);
      });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", () => resolve(null));
    });

  const bearerOk = (req: IncomingMessage): boolean => {
    const a = req.headers.authorization;
    const ra = req.socket.remoteAddress;
    return o.bearer !== undefined && a !== undefined && (ra === "127.0.0.1" || ra === "::ffff:127.0.0.1") && same(a, `Bearer ${o.bearer}`);
  };
  const proxyToApp = (req: IncomingMessage, res: ServerResponse): void => {
    const target = o.app?.port() ?? null;
    if (o.app === undefined || target === null) return text(res, 503, "The dashboard is starting. Reload in a few seconds.");
    const { cookie: _c, authorization: _a, ...fwd } = req.headers;
    const up = httpRequest({ host: "127.0.0.1", port: target, method: req.method, path: req.url, headers: { ...fwd, "x-tallysync-proxy": o.app.secret } }, (r) => {
      res.writeHead(r.statusCode ?? 502, { ...r.headers, "Content-Security-Policy": APP_CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin" });
      r.pipe(res);
    });
    up.setTimeout(30_000, () => up.destroy());
    up.on("error", () => (res.headersSent ? res.end() : text(res, 502, "The dashboard is not reachable. Restart TallySync.")));
    req.pipe(up);
  };

  const api = async (name: string, req: IncomingMessage, res: ServerResponse, dataOnly = false): Promise<void> => {
    if (dataOnly && !DATA_ROUTES.has(name)) return text(res, 403, "Forbidden");
    if (name === "state" && req.method === "GET") return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: { ...o.agent.state(), pinSet: o.pin?.has() ?? null } }));
    if (name === "sign-out" && req.method === "POST") {
      if (req.headers.origin !== `http://${req.headers.host}`) return text(res, 403, "Forbidden");
      return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: null }), { "Set-Cookie": `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    }
    if (name === "activity" && req.method === "GET") return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: o.agent.activity() }));
    if (req.method !== "POST") return text(res, 405, "Method not allowed");
    if (!(req.headers["content-type"] ?? "").startsWith("application/json")) return text(res, 415, "Send JSON");
    // Same-origin only: a page on another site can neither send this header value nor read the answer.
    if (req.headers.origin !== `http://${req.headers.host}`) return text(res, 403, "Forbidden");
    const raw = await readBody(req);
    if (raw === null) return send(res, 413, "text/plain; charset=utf-8", "Too large", { Connection: "close" });
    let body: unknown;
    try {
      body = raw === "" ? undefined : JSON.parse(raw);
    } catch {
      return text(res, 400, "Bad JSON");
    }
    const q = o.queries;
    const a = o.agent;
    const guids = (v: unknown): string[] => {
      const g = (v as { guids?: unknown } | undefined)?.guids;
      if (!Array.isArray(g) || g.length > 1000 || !g.every((x) => typeof x === "string" && x.length <= 200)) throw new ActionInputError("Choose companies from the list.");
      return g as string[];
    };
    const pass = (v: unknown): string => {
      const p = (v as { passphrase?: unknown } | undefined)?.passphrase;
      if (typeof p !== "string") throw new ActionInputError("Enter a passphrase.");
      return p;
    };
    const actions: Record<string, (b: unknown) => unknown> = {
      "choose-companies": (b) => a.chooseCompanies(guids(b)),
      pause: () => a.pause(),
      resume: () => a.resume(),
      "sync-now": () => a.syncNow(),
      // "Check again" only wakes the loop; the controller then sends the same read-only company list request.
      retry: () => a.syncNow(),
      "update-check": () => a.updateCheck(),
      "update-install": () => a.updateInstall(),
      "update-download": () => a.updateDownload(),
      "components-apply": () => a.componentsApply(),
      "set-pin": (b) => {
        const x = b as { pin?: unknown; current?: unknown } | undefined;
        if (o.pin === undefined) throw new ActionInputError("PIN sign-in is not available.");
        if (!isValidPin(x?.pin)) throw new ActionInputError("A PIN is 4 to 12 digits.");
        if (o.pin.has() && !o.pin.verify(x?.current)) throw new ActionInputError(o.pin.lockedFor() > 0 ? `Too many tries. Wait ${o.pin.lockedFor()} seconds.` : "The current PIN is not right.");
        o.pin.set(x.pin);
        return null;
      },
      backup: (b) => a.backup(pass(b)),
      restore: (b) => a.restore(pass(b)),
    };
    const run: Record<string, () => unknown> = {
      companies: () => q.companies(),
      kpis: () => q.kpis(body as { company: Scope }),
      list: () => q.list(body as ListRequest),
      detail: () => q.detail(body as DetailRequest),
      "sync-health": () => q.syncHealth(body as { staleAfterMs?: number } | undefined),
      "group-sums": () => q.groupSums(body as { company: Scope }),
      monthly: () => q.monthly(body as { company: Scope }),
    };
    const fn = Object.hasOwn(run, name) ? run[name] : undefined;
    if (fn !== undefined) return send(res, 200, "application/json; charset=utf-8", JSON.stringify(reply(fn)));
    const act = Object.hasOwn(actions, name) ? actions[name] : undefined;
    if (act === undefined) return text(res, 404, "Not found");
    let out: unknown;
    try {
      out = await act(body);
    } catch (e) {
      return send(res, 400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof ActionInputError ? e.message : "Could not do that." }));
    }
    send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: out ?? null }));
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    // DNS rebinding: a page on another name that points at this port is refused here.
    if (!hostOk(req)) return text(res, 403, "Forbidden");
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const code = url.searchParams.get("c");
    if (req.method === "GET" && url.pathname === "/" && code !== null) {
      const exp = codes.get(code);
      codes.delete(code);
      if (exp === undefined || exp < Date.now()) return signedOut(res);
      return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/", ...session() });
    }
    if (req.method === "POST" && url.pathname === "/login" && o.pin !== undefined) {
      if (req.headers.origin !== `http://${req.headers.host}`) return text(res, 403, "Forbidden");
      const raw = await readBody(req);
      if (raw === null) return text(res, 413, "Too large");
      const pin = new URLSearchParams(raw).get("pin") ?? "";
      if (o.pin.verify(pin)) return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/", ...session() });
      const wait = o.pin.lockedFor();
      return send(res, 401, "text/html; charset=utf-8", loginHtml(wait > 0 ? `Too many tries. Wait ${wait} seconds.` : "That PIN is not right."), { "Content-Security-Policy": FORM_CSP });
    }
    if (url.pathname.startsWith("/api/") && !cookieOk(req) && bearerOk(req)) return api(url.pathname.slice(5), req, res, true);
    if (!cookieOk(req)) return signedOut(res);
    if (url.pathname.startsWith("/api/")) return api(url.pathname.slice(5), req, res);
    if (o.app !== undefined && (url.pathname === "/w" || url.pathname.startsWith("/w/"))) {
      if (req.method !== "GET" && req.method !== "HEAD") return text(res, 405, "Method not allowed");
      return proxyToApp(req, res);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return text(res, 405, "Method not allowed");
    const key = url.pathname === "/" ? "dashboard.html" : url.pathname.slice(1);
    const file = key === "index.html" ? undefined : files.get(key);
    if (file === undefined) return text(res, 404, "Not found");
    send(res, 200, MIME[extname(file)] ?? "application/octet-stream", readFileSync(file));
  };

  const server: Server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) text(res, 500, "Error");
      else res.end();
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;

  const first = o.port ?? 47650;
  const tries = first === 0 ? 1 : (o.portTries ?? 20);
  let bound = false;
  for (let i = 0; i < tries && !bound; i++) {
    bound = await new Promise<boolean>((resolve) => {
      server.once("error", () => resolve(false));
      server.listen(first === 0 ? 0 : first + i, "127.0.0.1", () => resolve(true));
    });
  }
  if (!bound) throw new Error("the dashboard could not start: no free local port");
  server.removeAllListeners("error");
  port = (server.address() as { port: number }).port;

  return {
    port,
    loginUrl: () => {
      const c = randomBytes(24).toString("hex");
      for (const [k, exp] of codes) if (exp < Date.now()) codes.delete(k);
      codes.set(c, Date.now() + CODE_TTL_MS);
      return `http://127.0.0.1:${port}/?c=${c}`;
    },
    close: () => new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}
