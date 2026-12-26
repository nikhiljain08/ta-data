import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AgentApi } from "../agent-api";
import { reply } from "../agent-api";
import { MAX_UPLOAD, type ImportApi } from "../../import/api";
import type { DetailRequest, ListRequest, QueryApi, ReportRequest, Scope } from "../query/types";

/**
 * The agent's website, served to this computer only (D61, D62): setup, sync control, status, backup and the dashboard.
 * Bound to 127.0.0.1; every request needs the session cookie. Data routes only read. The few control routes steer
 * the agent itself. The owner's other devices can look through Tailscale when remote access is on (D72, remote.ts).
 * Only `/api/import/*` can write to Tally, after a preview and a typed confirmation (Rule 0, D81, D83).
 */
export interface WebServerOptions {
  queries: QueryApi;
  /** Excel import. Signed-in browser on this computer only: the bearer token cannot reach it. */
  importer?: ImportApi;
  /** Setup and sync controls. */
  agent: AgentApi;
  /** Secret behind the session cookie. Stable across restarts so the browser stays signed in. */
  secret: string;
  /** First port to try; the next ones are tried if it is busy. 0 = any free port (tests). */
  port?: number;
  portTries?: number;
  /** PIN sign-in. Without it only the one-time link signs in. */
  pin?: PinStore;
  /** Remote access through Tailscale. Without it nothing that came through a proxy is answered. */
  remote?: RemoteStore;
  /** Token the website app (a child process on a private port) sends to read the data API from this computer. */
  bearer?: string;
  /** The built website app. `/w/*` (pages, API routes, assets) is passed to it after the cookie check (D66). */
  app?: { port: () => number | null; secret: string };
  /** The mock agent only (scripts/mock-agent.ts): lets `next dev` run behind this server (eval, hot-reload socket). Never set by the real agent. */
  devApp?: boolean;
}

export interface WebServer {
  port: number;
  /** A one-time link that signs the browser in. Valid for 60 seconds, works once. */
  loginUrl(): string;
  close(): Promise<void>;
}

class ActionInputError extends Error {}

import { FAVICON_ICO_BASE64, FAVICON_SVG } from "./favicon";
import { isValidPin, type PinStore } from "./pin";
import { cameThroughProxy, cleanHost, deviceName, REMOTE_COOKIE, REMOTE_PIN_MIN, tailscaleLogin, type RemoteDevice, type RemoteStore } from "./remote";

/** Who is asking. Decided once per request; everything a remote device may do hangs on it. */
type Visitor = { remote: false } | { remote: true; login: string; device: RemoteDevice | null };
/** The only controls a remote device has. Everything else that is not reading is for this computer. */
const REMOTE_ACTIONS = new Set(["sync-now", "retry"]);

const COOKIE = "ts_session";
const FAVICON_ICO = Buffer.from(FAVICON_ICO_BASE64, "base64");
const CODE_TTL_MS = 60_000;
const BODY_MAX = 64 * 1024;
const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const DEV_APP_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const APP_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const DATA_ROUTES = new Set(["companies", "kpis", "list", "detail", "sync-health", "group-sums", "monthly", "report"]);

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function startWebServer(o: WebServerOptions): Promise<WebServer> {
  const codes = new Map<string, number>();
  let port = 0;

  const hostOk = (req: IncomingMessage): boolean => {
    const h = req.headers.host;
    return h === `127.0.0.1:${port}` || h === `localhost:${port}`;
  };
  const cookie = (req: IncomingMessage, name: string): string | undefined => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie ?? "")?.[1];
  /** null = refuse without a word more. */
  const visitor = (req: IncomingMessage): Visitor | null => {
    if (!cameThroughProxy(req.headers)) return hostOk(req) ? { remote: false } : null;
    const login = tailscaleLogin(req.headers);
    if (login === null || o.remote?.hostOk(req.headers.host) !== true) return null;
    return { remote: true, login, device: o.remote.find(cookie(req, REMOTE_COOKIE), login) };
  };
  const originOk = (req: IncomingMessage, v: Visitor): boolean => req.headers.origin === `${v.remote ? "https" : "http"}://${req.headers.host}`;
  const cookieOk = (req: IncomingMessage): boolean => {
    const c = cookie(req, COOKIE);
    return c !== undefined && same(c, o.secret);
  };
  const send = (res: ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}): void => {
    res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type, ...extra });
    res.end(body);
  };
  const text = (res: ServerResponse, status: number, msg: string): void => send(res, status, "text/plain; charset=utf-8", msg);

  // The look of the website (D89): white page, one tinted panel, pill controls, ink button. Plain CSS: this page is drawn before the website runs.
  const PAGE_CSS = ":root{color-scheme:light dark;--bg:#fff;--fg:#12162b;--card:#f4f5fb;--surface:#fff;--line:#d5d9e8;--muted:#5c627a;--ink:#12162b;--ink-fg:#fff;--iris:#4b43db;--danger:#a81d2e;--danger-bg:#fbe1e4}@media (prefers-color-scheme:dark){:root{--bg:#0c0f1d;--fg:#f1f2fa;--card:#161a2e;--surface:#222741;--line:#323960;--muted:#a9afc7;--ink:#f1f2fa;--ink-fg:#12162b;--iris:#a6a1ff;--danger:#ffb3bc;--danger-bg:#4a1c25}}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.5rem;font:15px/1.5 'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif;background:var(--bg);color:var(--fg)}main{width:100%;max-width:24rem;background:var(--card);border-radius:1.75rem;padding:2rem}.mark{display:flex;align-items:center;gap:.6rem;font-weight:800;font-size:1.05rem;letter-spacing:-.01em;margin-bottom:1.5rem}.mark svg{width:2rem;height:2rem}h1{font-size:1.6rem;line-height:1.2;font-weight:800;letter-spacing:-.02em;margin:0 0 .35rem}p{margin:0 0 1rem}.lead{color:var(--muted)}label{display:grid;gap:.4rem;margin:1.25rem 0 1rem;font-size:.85rem;font-weight:600}input{font:inherit;font-size:1.1rem;letter-spacing:.3em;width:100%;height:3rem;padding:0 1.1rem;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:inherit;outline:none}input:focus-visible{border-color:var(--iris);box-shadow:0 0 0 3px color-mix(in srgb,var(--iris) 25%,transparent)}button{font:inherit;font-weight:700;width:100%;height:3rem;border:0;border-radius:999px;background:var(--ink);color:var(--ink-fg);cursor:pointer}button:hover{opacity:.88}button:focus-visible{outline:3px solid var(--iris);outline-offset:2px}.error{background:var(--danger-bg);color:var(--danger);border-radius:1rem;padding:.6rem .9rem;font-size:.9rem;font-weight:600}.hint{color:var(--muted);font-size:.85rem;margin:1.25rem 0 0}b{font-weight:700}";
  const MARK = '<div class="mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6v12"/><path d="M17.196 9 6.804 15"/><path d="m6.804 9 10.392 6"/></svg>TallySync</div>';
  const page = (body: string): string => `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>TallySync</title><link rel=icon href="/favicon.svg" type="image/svg+xml"><link rel=icon href="/favicon.ico" sizes="16x16 32x32 48x48"><style>${PAGE_CSS}</style><body><main>${MARK}${body}</main></body></html>`;
  const loginHtml = (note = "", remote = false): string =>
    page(`<h1>Welcome back</h1><p class="lead">Enter your PIN to open the dashboard.</p>${note === "" ? "" : `<p role="alert" class="error">${note}</p>`}<form method="post" action="/login"><label>PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="current-password" minlength="4" maxlength="12" autofocus required></label><button type="submit">Open</button></form><p class="hint">${remote ? "This is the PIN of TallySync on your computer. Forgot it? Change it there." : "Forgot it? Use <b>Open dashboard</b> from the TallySync tray icon, then set a new PIN in Settings."}</p>`);
  // A form post sends "Origin: null" under Referrer-Policy no-referrer, so the sign-in page needs same-origin to pass the Origin check below.
  const FORM_HEADERS = { "Content-Security-Policy": SECURITY_HEADERS["Content-Security-Policy"].replace("form-action 'none'", "form-action 'self'"), "Referrer-Policy": "same-origin" };
  const signedOut = (res: ServerResponse, v: Visitor): void => {
    if (v.remote) return send(res, 401, "text/html; charset=utf-8", loginHtml("", true), FORM_HEADERS);
    if (o.pin?.has() === true) return send(res, 401, "text/html; charset=utf-8", loginHtml(), FORM_HEADERS);
    send(res, 401, "text/html; charset=utf-8", page("<h1>This link has expired</h1><p>Links from TallySync work once and only for one minute. Right-click the <b>TallySync</b> tray icon (near the clock, check the ^ arrow) and choose <b>Open dashboard</b> to get a fresh one.</p><p class=\"hint\">Start TallySync again if the icon is not there.</p>"));
  };
  const session = (): Record<string, string> => ({ "Set-Cookie": `${COOKIE}=${o.secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000` });

  const readBytes = (req: IncomingMessage, max: number): Promise<Buffer | null> =>
    new Promise((resolve) => {
      let size = 0;
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => {
        size += c.length;
        // Keep reading (and dropping) so the 413 reaches the client; the request timeout bounds this.
        if (size > max) resolve(null);
        else chunks.push(c);
      });
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", () => resolve(null));
    });

  const readBody = async (req: IncomingMessage): Promise<string | null> => (await readBytes(req, BODY_MAX))?.toString("utf8") ?? null;

  const remoteLogin = async (req: IncomingMessage, res: ServerResponse, remote: RemoteStore, login: string): Promise<void> => {
    const raw = await readBody(req);
    if (raw === null) return text(res, 413, "Too large");
    // Checked again: remote access can be turned off while the body was on its way.
    if (!remote.on) return text(res, 403, "Forbidden");
    if (remote.pin.verify(new URLSearchParams(raw).get("pin") ?? "")) {
      const token = remote.add(deviceName(req.headers["user-agent"]), login);
      return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/w/", "Set-Cookie": `${REMOTE_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000` });
    }
    const wait = remote.pin.lockedFor();
    const left = remote.pin.triesLeft();
    send(res, 401, "text/html; charset=utf-8", loginHtml(wait > 0 ? `Too many tries. Wait ${wait} seconds.` : `That PIN is not right. ${left} ${left === 1 ? "try" : "tries"} left.`, true), FORM_HEADERS);
  };

  const importApi = async (action: string, url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (o.importer === undefined) return text(res, 404, "Not found");
    let out;
    if (req.method === "GET") out = await o.importer.get(action);
    else if (req.method !== "POST") return text(res, 405, "Method not allowed");
    else {
      if (req.headers.origin !== `http://${req.headers.host}`) return text(res, 403, "Forbidden");
      out = await o.importer.post(action, url.searchParams, await readBytes(req, MAX_UPLOAD));
    }
    if ("file" in out) return send(res, 200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", out.file.data, { "Content-Disposition": `attachment; filename="${out.file.name}"` });
    send(res, out.status, "application/json; charset=utf-8", JSON.stringify(out.json));
  };

  const bearerOk = (req: IncomingMessage): boolean => {
    const a = req.headers.authorization;
    const ra = req.socket.remoteAddress;
    return o.bearer !== undefined && a !== undefined && (ra === "127.0.0.1" || ra === "::ffff:127.0.0.1") && same(a, `Bearer ${o.bearer}`);
  };
  /** A page someone opened gets a page in the site's look; a script asking for data keeps the plain text. */
  const notReady = (req: IncomingMessage, res: ServerResponse, status: number, body: string, reload = false): void => {
    if (!(req.headers.accept ?? "").includes("text/html")) return text(res, status, body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    send(res, status, "text/html; charset=utf-8", page(body).replace("<title>", reload ? '<meta http-equiv="refresh" content="3"><title>' : "<title>"));
  };
  const proxyToApp = (req: IncomingMessage, res: ServerResponse): void => {
    const target = o.app?.port() ?? null;
    if (o.app === undefined || target === null) return notReady(req, res, 503, "<h1>Starting up</h1><p class=\"lead\">The dashboard is starting. This page reloads by itself in a few seconds.</p>", true);
    const { cookie: _c, authorization: _a, ...rest } = req.headers;
    // The website app needs to know nothing about the tunnel or who is behind it.
    const fwd = Object.fromEntries(Object.entries(rest).filter(([k]) => !/^(?:x-forwarded-|x-real-ip$|forwarded$|via$|tailscale-)/.test(k)));
    const up = httpRequest({ host: "127.0.0.1", port: target, method: req.method, path: req.url, headers: { ...fwd, "x-tallysync-proxy": o.app.secret } }, (r) => {
      res.writeHead(r.statusCode ?? 502, { ...r.headers, "Content-Security-Policy": o.devApp === true ? DEV_APP_CSP : APP_CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin" });
      r.pipe(res);
    });
    up.setTimeout(30_000, () => up.destroy());
    up.on("error", () => (res.headersSent ? res.end() : notReady(req, res, 502, "<h1>The dashboard is not reachable</h1><p class=\"lead\">Right-click the <b>TallySync</b> tray icon (near the clock) and choose <b>Quit</b>, then start TallySync again.</p>")));
    req.pipe(up);
  };

  const api = async (name: string, req: IncomingMessage, res: ServerResponse, v: Visitor, dataOnly = false): Promise<void> => {
    if (dataOnly && !DATA_ROUTES.has(name)) return text(res, 403, "Forbidden");
    if (v.remote && name === "state" && req.method === "GET") {
      const { update: _u, ...s } = o.agent.state();
      return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: { ...s, pinSet: true, remote: true } }));
    }
    if (v.remote && name === "sign-out" && req.method === "POST") {
      if (!originOk(req, v)) return text(res, 403, "Forbidden");
      if (v.device !== null) o.remote?.signOut(v.device.id);
      return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: null }), { "Set-Cookie": `${REMOTE_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0` });
    }
    if (v.remote && name !== "activity" && !DATA_ROUTES.has(name) && !REMOTE_ACTIONS.has(name)) return send(res, 403, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: "This can only be done on the computer where TallySync runs." }));
    if (name === "state" && req.method === "GET") return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: { ...o.agent.state(), pinSet: o.pin?.has() ?? null, ...(o.remote === undefined || o.pin === undefined ? {} : { remoteAccess: o.remote.info(port) }) } }));
    if (name === "sign-out" && req.method === "POST") {
      if (req.headers.origin !== `http://${req.headers.host}`) return text(res, 403, "Forbidden");
      return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: null }), { "Set-Cookie": `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    }
    if (name === "activity" && req.method === "GET") return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, data: o.agent.activity() }));
    if (req.method !== "POST") return text(res, 405, "Method not allowed");
    if (!(req.headers["content-type"] ?? "").startsWith("application/json")) return text(res, 415, "Send JSON");
    // Same-origin only: a page on another site can neither send this header value nor read the answer.
    if (!originOk(req, v)) return text(res, 403, "Forbidden");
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
        if (o.remote?.on === true && x.pin.length < REMOTE_PIN_MIN) throw new ActionInputError(`Remote access needs a PIN of at least ${REMOTE_PIN_MIN} digits.`);
        // A new PIN is also how the owner shuts out someone who knew the old one.
        o.remote?.signOut();
        o.pin.set(x.pin);
        return null;
      },
      "clear-pin": (b) => {
        const x = b as { current?: unknown } | undefined;
        if (o.pin === undefined) throw new ActionInputError("PIN sign-in is not available.");
        if (o.remote?.on === true) throw new ActionInputError("Turn off remote access first. It needs the PIN.");
        if (o.pin.has() && !o.pin.verify(x?.current)) throw new ActionInputError(o.pin.lockedFor() > 0 ? `Too many tries. Wait ${o.pin.lockedFor()} seconds.` : "The current PIN is not right.");
        o.pin.clear();
        return null;
      },
      "remote-on": (b) => {
        const x = b as { host?: unknown; pin?: unknown } | undefined;
        if (o.remote === undefined || o.pin === undefined) throw new ActionInputError("Remote access is not available.");
        if (!o.pin.has()) throw new ActionInputError("Set a sign-in PIN first.");
        const host = cleanHost(x?.host);
        if (host === null) throw new ActionInputError("Enter this computer's Tailscale name. It ends in .ts.net.");
        // Asked for so that a browser left open is not enough, and because only now is its length known.
        if (!o.pin.verify(x?.pin)) throw new ActionInputError(o.pin.lockedFor() > 0 ? `Too many tries. Wait ${o.pin.lockedFor()} seconds.` : "The PIN is not right.");
        if ((x?.pin as string).length < REMOTE_PIN_MIN) throw new ActionInputError(`Your PIN is too short for remote access. Change it to at least ${REMOTE_PIN_MIN} digits first.`);
        o.remote.turnOn(host);
        return null;
      },
      "remote-off": () => (o.remote?.turnOff(), null),
      "remote-sign-out": (b) => {
        const id = (b as { id?: unknown } | undefined)?.id;
        if (id !== undefined && typeof id !== "string") throw new ActionInputError("Choose a device from the list.");
        o.remote?.signOut(id);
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
      report: () => q.report(body as ReportRequest),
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
    const v = visitor(req);
    if (v === null) return text(res, 403, "Forbidden");
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const code = url.searchParams.get("c");
    // The icon is the same for everyone and says nothing, so it is served before the sign-in (the PIN page shows it too).
    if ((req.method === "GET" || req.method === "HEAD") && (url.pathname === "/favicon.svg" || url.pathname === "/favicon.ico")) {
      const svg = url.pathname === "/favicon.svg";
      return send(res, 200, svg ? "image/svg+xml" : "image/x-icon", svg ? FAVICON_SVG : FAVICON_ICO, { "Cache-Control": "public, max-age=86400" });
    }
    if (v.remote) {
      if (req.method === "POST" && url.pathname === "/login" && o.remote !== undefined) return originOk(req, v) ? remoteLogin(req, res, o.remote, v.login) : text(res, 403, "Forbidden");
      if (v.device === null) return signedOut(res, v);
      // The import writes to Tally: only at this computer (D83).
      if (url.pathname.startsWith("/api/import/")) return text(res, 403, "Forbidden");
      return pages(url, req, res, v);
    }
    if (req.method === "GET" && url.pathname === "/" && code !== null) {
      const exp = codes.get(code);
      codes.delete(code);
      if (exp === undefined || exp < Date.now()) return signedOut(res, v);
      return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/w/", ...session() });
    }
    if (req.method === "POST" && url.pathname === "/login" && o.pin !== undefined) {
      if (req.headers.origin !== `http://${req.headers.host}`) return text(res, 403, "Forbidden");
      const raw = await readBody(req);
      if (raw === null) return text(res, 413, "Too large");
      const pin = new URLSearchParams(raw).get("pin") ?? "";
      if (o.pin.verify(pin)) return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/w/", ...session() });
      const wait = o.pin.lockedFor();
      return send(res, 401, "text/html; charset=utf-8", loginHtml(wait > 0 ? `Too many tries. Wait ${wait} seconds.` : "That PIN is not right."), FORM_HEADERS);
    }
    if (url.pathname.startsWith("/api/") && !cookieOk(req) && bearerOk(req)) return api(url.pathname.slice(5), req, res, v, true);
    if (!cookieOk(req)) return signedOut(res, v);
    if (url.pathname.startsWith("/api/import/")) return importApi(url.pathname.slice(12), url, req, res);
    return pages(url, req, res, v);
  };

  /** Everything behind the sign-in that both kinds of visitor can reach. */
  const pages = async (url: URL, req: IncomingMessage, res: ServerResponse, v: Visitor): Promise<void> => {
    if (url.pathname.startsWith("/api/")) return api(url.pathname.slice(5), req, res, v);
    if (o.app !== undefined && (url.pathname === "/w" || url.pathname.startsWith("/w/"))) {
      if (req.method !== "GET" && req.method !== "HEAD") return text(res, 405, "Method not allowed");
      return proxyToApp(req, res);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return text(res, 405, "Method not allowed");
    if (url.pathname === "/") return send(res, 302, "text/plain; charset=utf-8", "", { Location: "/w/" });
    return text(res, 404, "Not found");
  };

  const server: Server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) text(res, 500, "Error");
      else res.end();
    });
  });
  if (o.devApp === true && o.app !== undefined) {
    const app = o.app;
    server.on("upgrade", (req, socket, head) => {
      const target = app.port();
      if (cameThroughProxy(req.headers) || !hostOk(req) || !cookieOk(req) || target === null) return void socket.destroy();
      const up = httpRequest({ host: "127.0.0.1", port: target, method: req.method, path: req.url, headers: { ...req.headers, "x-tallysync-proxy": app.secret } });
      up.on("upgrade", (r, upSocket, upHead) => {
        const lines = Object.entries(r.headers).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v ?? ""}`);
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join("\r\n")}\r\n\r\n`);
        if (upHead.length > 0) socket.write(upHead);
        // A browser that navigates away resets the HMR socket; without these handlers that error is uncaught and ends the process.
        socket.on("error", () => upSocket.destroy());
        upSocket.on("error", () => socket.destroy());
        upSocket.pipe(socket).pipe(upSocket);
      });
      up.on("error", () => socket.destroy());
      up.end();
      if (head.length > 0) socket.unshift(head);
    });
  }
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
