/**
 * A stand-in for the real agent, for designing and testing the website without Windows, Tally or real data.
 * It runs the REAL front door (cookie, PIN page, /w proxy) and the REAL read-only query layer, over a generated
 * sample database, and fakes only the agent's own state (Tally off, syncing, paused ...). See web/MOCK.md.
 *
 *   cd agent && npm run mock
 *   open http://127.0.0.1:47651/open        a fresh sign-in link (redirects to the site)
 *   http://127.0.0.1:47651/scenario/syncing  change what the agent says
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { buildMockStore } from "../mock-data";
import { openReader } from "../src/main/query";
import { startWebServer } from "../src/main/web/server";
import { PinStore } from "../src/main/web/pin";
import { RemoteStore } from "../src/main/web/remote";
import type { AgentApi, StatePayload } from "../src/main/agent-api";
import type { AgentState } from "../src/main/controller";

const FRONT_PORT = Number(process.env["MOCK_PORT"] ?? 47650);
const CONTROL_PORT = Number(process.env["MOCK_CONTROL_PORT"] ?? 47651);
const NEXT_PORT = Number(process.env["MOCK_NEXT_PORT"] ?? 3000);
const WEB_DIR = process.env["MOCK_WEB_DIR"] ?? join(process.cwd(), "..", "web");

type R = Batch["records"][number];

// ---- sample data: invented books, see agent/mock-data/index.ts ----------------------------------------------------

const now = new Date();
const KEY = "ab".repeat(32);
const tmp = mkdtempSync(join(tmpdir(), "mock-agent-"));
const size = process.env["MOCK_SIZE"] === "lite" ? "lite" : "full";
console.time("mock data loaded");
const built = buildMockStore(join(tmp, "tally.db"), KEY, now, size);
console.timeEnd("mock data loaded");
const rnd = ((): (() => number) => { let x = 7; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32); })();
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)] as T;

// ---- the agent's own state, faked ------------------------------------------------------------------------------

type Scenario = "ok" | "never" | "choose" | "syncing" | "tally-off" | "tally-busy" | "paused";
const SCENARIOS: Scenario[] = ["ok", "never", "choose", "syncing", "tally-off", "tally-busy", "paused"];

const queries = openReader({ path: join(tmp, "tally.db"), keyHex: KEY, now: () => now });
const pinPath = join(tmp, "web.pin");
const pin = new PinStore(pinPath);
const companies = queries.companies().map((c) => ({ guid: c.guid, name: c.name, booksFrom: c.booksFrom }));

let scenario: Scenario = "ok";
let progress: Record<string, { done: number; total: number; entity?: string }> = {};
let ticker: NodeJS.Timeout | null = null;

function setScenario(name: Scenario): void {
  scenario = name;
  if (ticker) clearInterval(ticker);
  ticker = null;
  progress = {};
  if (name === "syncing") {
    const first = companies[0];
    if (first) progress[first.guid] = { done: 0, total: 40, entity: "ledger" };
    ticker = setInterval(() => {
      const p = first ? progress[first.guid] : undefined;
      if (!first || !p) return;
      p.done = Math.min(p.total, p.done + 1);
      p.entity = ["ledger", "stock_item", "voucher"][Math.floor((p.done / p.total) * 3)] ?? "voucher";
      if (p.done >= p.total) setScenario("ok");
    }, 1500);
  }
}

const stateOf = (): AgentState =>
  scenario === "syncing" ? "syncing" : scenario === "tally-off" ? "tally-not-found" : scenario === "choose" || scenario === "never" ? "choose-companies" : scenario === "tally-busy" ? "tally-busy" : scenario === "paused" ? "paused" : "idle";

const agent: AgentApi = {
  state: (): StatePayload => ({
    state: stateOf(),
    companies,
    selected: scenario === "never" || scenario === "choose" ? null : companies.map((c) => c.guid),
    progress: { ...progress },
    update: { state: { kind: "upToDate" }, version: "0.1.0-mock", mode: "manual", components: { kind: "upToDate", checkedAt: new Date().toISOString() }, layers: { runtime: "0.1.0", agent: "0.1.0", web: "0.1.0" } },
    pinSet: pin.has(),
  }),
  activity: () =>
    Array.from({ length: 12 }, (_, i) => ({
      at: new Date(Date.now() - i * 45_000).toISOString(),
      id: pick(["TSVouchers", "TSLedgers", "Group Summary", "TSStockItems"]),
      detail: `alter ${1000 + i * 10}..${1010 + i * 10}`,
      ms: Math.round(200 + rnd() * (i === 3 ? 6000 : 1200)),
      outcome: i === 3 ? ("timeout" as const) : ("ok" as const),
      bytesOut: 800,
      bytesIn: Math.round(2000 + rnd() * 90000),
    })),
  chooseCompanies: async () => setScenario("syncing"),
  pause: () => setScenario("paused"),
  resume: () => setScenario("ok"),
  syncNow: () => setScenario("syncing"),
  updateCheck: () => undefined,
  updateInstall: () => "not-ready",
  updateDownload: () => undefined,
  componentsApply: () => undefined,
  backup: async () => ({ ok: true, message: "Mock backup done (nothing was written)." }),
  restore: async () => ({ ok: false, error: "Restore is not available in the mock." }),
};

// ---- servers ---------------------------------------------------------------------------------------------------

const proxySecret = randomBytes(24).toString("hex");
const bearer = randomBytes(24).toString("hex");
const front = await startWebServer({
  queries, agent, secret: randomBytes(32).toString("hex"), port: FRONT_PORT, portTries: 1, pin, remote: new RemoteStore(join(tmp, "web.remote"), pinPath), bearer,
  app: { port: () => NEXT_PORT, secret: proxySecret }, devApp: true,
});

let next: ChildProcess | null = spawn("npm", ["run", process.env["MOCK_PROD"] === "1" ? "start" : "dev", "--", "-p", String(NEXT_PORT), "-H", "127.0.0.1"], {
  cwd: WEB_DIR, stdio: "inherit", shell: true,
  env: { ...process.env, AGENT_API_URL: `http://127.0.0.1:${front.port}`, AGENT_API_TOKEN: bearer, TALLYSYNC_PROXY_SECRET: proxySecret, NEXT_TELEMETRY_DISABLED: "1" },
});

const help = (): string =>
  [
    "TallySync mock agent (sample data, nothing real)",
    `  open the site     http://127.0.0.1:${CONTROL_PORT}/open`,
    `  scenarios         ${SCENARIOS.map((n) => `/scenario/${n}`).join("  ")}`,
    "  PIN               /pin/set (PIN 1234)   /pin/clear",
    `  now: scenario=${scenario} pin=${pin.has() ? "set" : "none"}`,
  ].join("\n");

const control = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${CONTROL_PORT}`);
  const [, kind, arg] = url.pathname.split("/");
  if (kind === "open") {
    res.writeHead(302, { Location: front.loginUrl() }).end();
  } else if (kind === "scenario" && SCENARIOS.includes(arg as Scenario)) {
    setScenario(arg as Scenario);
    res.writeHead(200, { "Content-Type": "text/plain" }).end(`scenario: ${arg}\n\n${help()}\n`);
  } else if (kind === "pin" && (arg === "set" || arg === "clear")) {
    if (arg === "set") pin.set("1234");
    else rmSync(pinPath, { force: true });
    res.writeHead(200, { "Content-Type": "text/plain" }).end(`pin ${arg}\n\n${help()}\n`);
  } else {
    res.writeHead(200, { "Content-Type": "text/plain" }).end(`${help()}\n`);
  }
});
control.listen(CONTROL_PORT, "127.0.0.1");

console.log(`${help()}\n\nsite (after Next is ready): http://127.0.0.1:${front.port}/w/ , sign in through the /open link above`);

const stop = (): void => {
  if (ticker) clearInterval(ticker);
  next?.kill();
  next = null;
  control.close();
  void front.close().then(() => {
    queries.close();
    built.close();
    process.exit(0);
  });
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
