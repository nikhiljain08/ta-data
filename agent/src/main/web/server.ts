import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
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
}

export interface WebServer {
  port: number;
  /** A one-time link that signs the browser in. Valid for 60 seconds, works once. */
  loginUrl(): string;
  close(): Promise<void>;
}

class ActionInputError extends Error {}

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

  const signedOut = (res: ServerResponse): void =>
    send(res, 401, "text/html; charset=utf-8", "<!doctype html><meta charset=utf-8><title>TallySync</title><body style=\"font-family:sans-serif;max-width:32rem;margin:4rem auto\"><h1>Open the dashboard from TallySync</h1><p>Use <b>Open dashboard</b> in the TallySync window or the tray icon. This page only opens from there.</p></body>");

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

  const api = async (name: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (name === "state" && req.method === "GET") return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: o.agent.state() }));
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
      backup: (b) => a.backup(pass(b)),
      restore: (b) => a.restore(pass(b)),
    };
    const run: Record<string, () => unknown> = {
      companies: () => q.companies(),
      kpis: () => q.kpis(body as { company: Scope }),
      list: () => q.list(body as ListRequest),
      detail: () => q.detail(body as DetailRequest),
      "sync-health": () => q.syncHealth(body as { staleAfterMs?: number } | undefined),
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
      return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/", "Set-Cookie": `${COOKIE}=${o.secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000` });
    }
    if (!cookieOk(req)) return signedOut(res);
    if (url.pathname.startsWith("/api/")) return api(url.pathname.slice(5), req, res);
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
