import type { UpdateConfig } from "../../config/update-config";
import { parseVersion } from "../update-info";

export const COMPONENTS = ["runtime", "agent", "web"] as const;
export type ComponentId = (typeof COMPONENTS)[number];
export type Installed = Partial<Record<ComponentId, string | null>>;

export interface PlanItem {
  component: ComponentId;
  version: string;
  url: string;
  size: number;
  sha256: string;
  signature: string;
  keyId: string;
  provides: Record<string, number>;
  requires: Record<string, string>;
  notes: string;
}
export interface HeldBack {
  component: ComponentId;
  version: string;
  reason: string;
}
export interface CheckResult {
  plan: PlanItem[];
  heldBack: HeldBack[];
}

export type ComponentsFetch = (url: string, init: RequestInit) => Promise<Response>;
export const defaultFetch: ComponentsFetch = (u, i) => fetch(u, i);

const MAX_BODY = 256 * 1024;
const MAX_SIZE = 1024 ** 3;
const FAILED = "Could not check for component updates.";
const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/;
const CAP = /^[a-z][a-z0-9_]{0,31}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isComponent = (v: unknown): v is ComponentId => typeof v === "string" && (COMPONENTS as readonly string[]).includes(v);

function versionOf(v: unknown): string {
  if (typeof v !== "string") throw new Error("version");
  return parseVersion(v);
}

/** Everything in the answer is checked; the download link must be https on the same host as the check endpoint. */
export function validateAnswer(body: unknown, endpoint: string): CheckResult {
  if (!isObj(body) || body.ok !== true || !Array.isArray(body.plan) || !Array.isArray(body.heldBack)) throw new Error("shape");
  if (body.plan.length > COMPONENTS.length || body.heldBack.length > COMPONENTS.length) throw new Error("size");
  const host = new URL(endpoint).host;
  const plan = body.plan.map((raw): PlanItem => {
    if (!isObj(raw) || !isComponent(raw.component)) throw new Error("component");
    const url = new URL(String(raw.url));
    if (url.protocol !== "https:" || url.host !== host || url.username !== "" || url.password !== "") throw new Error("url");
    const size = raw.size;
    if (typeof size !== "number" || !Number.isInteger(size) || size <= 0 || size > MAX_SIZE) throw new Error("size");
    if (typeof raw.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(raw.sha256)) throw new Error("sha256");
    if (typeof raw.signature !== "string" || raw.signature.length === 0 || raw.signature.length > 512) throw new Error("signature");
    if (typeof raw.keyId !== "string" || !KEY_ID.test(raw.keyId)) throw new Error("keyId");
    const provides: Record<string, number> = {};
    for (const [k, v] of Object.entries(isObj(raw.provides) ? raw.provides : {})) {
      if (!CAP.test(k) || typeof v !== "number" || !Number.isFinite(v)) throw new Error("provides");
      provides[k] = v;
    }
    const requires: Record<string, string> = {};
    for (const [k, v] of Object.entries(isObj(raw.requires) ? raw.requires : {})) {
      if (!CAP.test(k) || typeof v !== "string" || v.length > 16) throw new Error("requires");
      requires[k] = v;
    }
    return { component: raw.component, version: versionOf(raw.version), url: url.toString(), size, sha256: raw.sha256, signature: raw.signature, keyId: raw.keyId, provides, requires, notes: typeof raw.notes === "string" ? raw.notes.slice(0, 2000) : "" };
  });
  const heldBack = body.heldBack.map((raw): HeldBack => {
    if (!isObj(raw) || !isComponent(raw.component) || typeof raw.reason !== "string") throw new Error("heldBack");
    return { component: raw.component, version: versionOf(raw.version), reason: raw.reason.slice(0, 200) };
  });
  return { plan, heldBack };
}

/**
 * One POST with only the component versions, the channel and the platform. No company data, no machine or user id,
 * no cookies. Errors become fixed text. Never talks to Tally.
 */
export async function checkComponents(cfg: UpdateConfig, installed: Installed, doFetch: ComponentsFetch = defaultFetch): Promise<CheckResult> {
  try {
    const versions: Record<string, string> = {};
    for (const c of COMPONENTS) {
      const v = installed[c];
      if (typeof v === "string") versions[c] = parseVersion(v);
    }
    const res = await doFetch(cfg.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ installed: versions, channel: cfg.channel, platform: cfg.platform }),
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    if (res.status !== 200) {
      void res.body?.cancel().catch(() => {});
      throw new Error("status");
    }
    const text = await res.text();
    if (text.length > MAX_BODY) throw new Error("too large");
    return validateAnswer(JSON.parse(text), cfg.endpoint);
  } catch {
    throw new Error(FAILED);
  }
}

export type ComponentsState =
  | { kind: "off" }
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "upToDate"; checkedAt: string }
  | { kind: "available"; checkedAt: string; plan: PlanItem[]; heldBack: HeldBack[] }
  | { kind: "applying"; step: string }
  | { kind: "applied"; items: { component: ComponentId; version: string }[] }
  | { kind: "error"; message: string };

export interface CheckerOptions {
  config: UpdateConfig;
  installed: () => Installed;
  setTimer: (fn: () => void, ms: number) => { stop: () => void };
  now?: () => Date;
  doFetch?: ComponentsFetch;
  /** Downloads, verifies and activates the plan. Reports its step through `progress`. */
  apply?: (plan: PlanItem[], progress: (step: string) => void) => Promise<PlanItem[]>;
  log?: (line: string) => void;
  /** What of the server's plan this computer can really use. */
  usable?: (plan: PlanItem[]) => CheckResult;
}

/** Checks once at start and then every `checkEveryHours`. The result only informs; nothing is downloaded until the user asks. */
export class ComponentChecker {
  private state: ComponentsState;
  private timer: { stop: () => void } | null = null;
  private busy = false;

  constructor(private readonly o: CheckerOptions) {
    this.state = o.config.enabled && o.config.endpoint !== "" ? { kind: "idle" } : { kind: "off" };
  }

  getState(): ComponentsState {
    return this.state;
  }

  start(): void {
    if (this.state.kind === "off" || this.timer !== null) return;
    void this.checkNow();
    this.timer = this.o.setTimer(() => void this.checkNow(), this.o.config.checkEveryHours * 3_600_000);
  }

  stop(): void {
    this.timer?.stop();
    this.timer = null;
  }

  /** Applies the plan found by the last check. On failure the state goes back to "available" with the reason in the log. */
  async apply(): Promise<void> {
    const s = this.state;
    if (s.kind !== "available" || this.busy || this.o.apply === undefined || s.plan.length === 0) return;
    this.busy = true;
    this.state = { kind: "applying", step: "Starting" };
    try {
      const done = await this.o.apply(s.plan, (step) => {
        this.state = { kind: "applying", step };
      });
      this.state = { kind: "applied", items: done.map((p) => ({ component: p.component, version: p.version })) };
    } catch (e) {
      this.o.log?.(`components: apply failed: ${e instanceof Error ? e.message : "unknown"}`);
      this.state = { kind: "error", message: e instanceof Error && e.message !== "" ? e.message : "The upgrade failed." };
    } finally {
      this.busy = false;
    }
  }

  async checkNow(): Promise<void> {
    if (this.state.kind === "off" || this.state.kind === "applying" || this.busy) return;
    this.busy = true;
    const before = this.state;
    this.state = { kind: "checking" };
    try {
      const answer = await checkComponents(this.o.config, this.o.installed(), this.o.doFetch);
      const mine = this.o.usable?.(answer.plan) ?? { plan: answer.plan, heldBack: [] };
      const r = { plan: mine.plan, heldBack: [...answer.heldBack, ...mine.heldBack] };
      for (const h of mine.heldBack) this.o.log?.(`components: ${h.component} ${h.version} held back: ${h.reason}`);
      const checkedAt = (this.o.now?.() ?? new Date()).toISOString();
      this.state = r.plan.length === 0 ? { kind: "upToDate", checkedAt } : { kind: "available", checkedAt, plan: r.plan, heldBack: r.heldBack };
    } catch (e) {
      this.state = { kind: "error", message: e instanceof Error ? e.message : FAILED };
      this.o.log?.(`components: ${this.state.message}`);
      if (before.kind === "available") this.state = before;
    } finally {
      this.busy = false;
    }
  }
}
