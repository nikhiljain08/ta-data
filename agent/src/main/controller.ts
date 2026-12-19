import type { AgentConfig } from "../config/defaults";
import type { AgentSettings, Heartbeat } from "../cloud/heartbeat";
import { BatchQueue } from "../cloud/queue";
import type { TokenStore } from "../cloud/tokens";
import { log } from "../log";
import type { Clock } from "../sched/clock";
import { GovernorDisposedError, type Governor, type Mode } from "../sched/governor";
import { ENTITY_ORDER } from "../tally/entities";
import { TallyUnreachable } from "../tally/errors";
import type { TallyClient } from "../tally/client";
import { parseEntity } from "../tally/parse";
import { buildCollectionRequest } from "../tally/requests";
import { planInitial, type Window } from "../sync/planner";
import { Runner, type Batch } from "../sync/runner";
import type { SyncStore } from "../sync/store";

export type AgentState = "unpaired" | "tally-not-found" | "choose-companies" | "syncing" | "idle" | "paused" | "tally-busy";

export interface ControllerDeps {
  tally: Pick<TallyClient, "send">;
  governor: Governor;
  store: SyncStore;
  cfg: AgentConfig;
  clock: Clock;
  /** Cloud only (removed in A4). Leave out for the local-only agent: it then needs no pairing. */
  tokens?: TokenStore;
  /** Cloud only. Exchanges the pairing code and saves the token. Throws a message safe to show. */
  pair?: (code: string) => Promise<void>;
  /** Cloud only. Without it there is no heartbeat and no cloud pause or per-company switch. */
  heartbeat?: Pick<Heartbeat, "tick">;
  /** Where every batch goes (the local store). A window is marked done only after this resolved. */
  sink?: (b: Batch) => Promise<void>;
  /** Cloud only. Used when no `sink` is given; gets the live mode so the in-flight limit follows initial or steady. */
  makeUploader?: (mode: () => Mode) => { send(b: Batch): Promise<void> };
  /** Called with Tally's open companies each time they are read, before any batch of this cycle is sent. */
  onCompanies?: (companies: { guid: string; name: string; booksFrom: string }[]) => void;
  /** Which companies the user chose. Default: kept in memory only. */
  selection?: { load(): string[] | null; save(guids: string[]): void };
  /** Initial windows run only inside these local hours (wraps past midnight). Default: any time. */
  initialHours?: { fromHour: number; toHour: number } | null;
  heartbeatMs?: number;
  /** Local hour of a timestamp. Default: the machine's local time. */
  hourOf?: (ms: number) => number;
}

interface Found {
  guid: string;
  name: string;
  booksFrom: string;
}

const MIN_RETRY_MS = 1_000;

type Listener = (e: unknown) => void;

const pad = (n: number): string => String(n).padStart(2, "0");
const ymd = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
};

export class Controller {
  private _state: AgentState = "unpaired";
  private readonly listeners = new Map<string, Listener[]>();
  private readonly queue: BatchQueue;
  private readonly runner: Runner;
  private readonly uploader: { send(b: Batch): Promise<void> };
  private companies: Found[] = [];
  private selected: Set<string> | null;
  private cloudPaused = false;
  private userPaused = false;
  private cloudSync = new Map<string, boolean>();
  private running = false;
  private initialActive = 0;
  private stopped = false;
  private wakeFn: (() => void) | null = null;
  private pendingWake = false;
  private misses = 0;
  private uploading = 0;

  constructor(private readonly d: ControllerDeps) {
    this.selected = null;
    this.queue = new BatchQueue(d.cfg.queueMax);
    this.uploader = { send: this.pickSink(d) };
    this.runner = new Runner({
      tally: d.tally,
      governor: d.governor,
      store: d.store,
      cfg: d.cfg,
      // A window is marked done only after its batches were uploaded, so the sink waits for the upload.
      sink: (b) => this.enqueue(b),
      guidOf: (name) => this.companies.find((c) => c.name === name)?.guid ?? "",
    });
  }

  private pickSink(d: ControllerDeps): (b: Batch) => Promise<void> {
    if (d.sink !== undefined) return d.sink;
    if (d.makeUploader === undefined) throw new Error("Controller needs a sink");
    const up = d.makeUploader(() => (this.initialActive > 0 ? "initial" : "steady"));
    return (b) => up.send(b);
  }

  get state(): AgentState {
    return this._state;
  }

  /** What the window needs to draw its screens. Read-only copy; no Tally data beyond names. */
  snapshot(): { companies: { guid: string; name: string; booksFrom: string }[]; selected: string[] | null } {
    return { companies: this.companies.map((c) => ({ ...c })), selected: this.selected === null ? null : [...this.selected] };
  }

  /** False while a batch is being uploaded or waiting to be. A restart then would only repeat work. */
  canRestart(): boolean {
    return this.uploading === 0 && this.queue.size === 0;
  }

  on(ev: "state" | "progress", fn: Listener): void {
    this.listeners.set(ev, [...(this.listeners.get(ev) ?? []), fn]);
  }

  start(): void {
    const saved = this.d.selection?.load() ?? null;
    this.selected = saved === null ? null : new Set(saved);
    // One worker per allowed upload; the uploader itself enforces the limit of the current mode.
    for (let i = 0; i < this.d.cfg.maxUploadsInFlightSteady; i++) void this.worker();
    void this.mainLoop();
    void this.heartbeatLoop();
  }

  stop(): void {
    this.stopped = true;
    this.d.governor.dispose();
    this.wake();
  }

  async connect(code: string): Promise<void> {
    if (this.d.pair === undefined) throw new Error("pairing is not used by the local-only agent");
    await this.d.pair(code);
    this.wake();
  }

  async chooseCompanies(guids: string[]): Promise<void> {
    this.selected = new Set(guids);
    this.d.selection?.save(guids);
    this.wake();
  }

  pause(): void {
    this.userPaused = true;
    this.applyPause();
  }

  resume(): void {
    this.userPaused = false;
    this.applyPause();
  }

  syncNow(): void {
    this.wake();
  }

  // ---- loops ----

  private async mainLoop(): Promise<void> {
    while (!this.stopped) {
      try {
        if (!this.paired) {
          this.setState("unpaired");
          await this.sleepOrWake(Infinity);
          continue;
        }
        if (this.paused) {
          this.setState("paused");
          await this.sleepOrWake(Infinity);
          continue;
        }
        if (!(await this.detect())) {
          const steps = this.d.cfg.backoffMs;
          // Never below 1 s, so a zero backoff in a config cannot turn this into a tight loop.
          await this.sleepOrWake(Math.max(MIN_RETRY_MS, steps[Math.min(this.misses++, steps.length - 1)] ?? this.d.cfg.steadyPollMs));
          continue;
        }
        this.misses = 0;
        if (this.selected === null) {
          this.setState("choose-companies");
          await this.sleepOrWake(Infinity);
          continue;
        }
        // A wake that arrived before this point (pairing, choosing) is satisfied by this very cycle.
        this.pendingWake = false;
        await this.cycle();
        await this.sleepOrWake(this.d.cfg.steadyPollMs);
      } catch (e) {
        if (!this.stopped) log.error("controller loop error", { error: e instanceof Error ? e.name : "unknown" });
        await this.sleepOrWake(this.d.cfg.steadyPollMs);
      }
    }
  }

  private async heartbeatLoop(): Promise<void> {
    while (!this.stopped) {
      if (this.d.heartbeat !== undefined && this.paired) await this.beat();
      await this.d.clock.sleep(this.d.heartbeatMs ?? 60_000);
    }
  }

  private async beat(): Promise<void> {
    const hb = this.d.heartbeat;
    if (hb === undefined) return;
    let s: AgentSettings;
    try {
      s = await hb.tick(this.companies.map((c) => ({ guid: c.guid, name: c.name })));
    } catch (e) {
      if (e instanceof Error && e.message === "token rejected") this.unpair();
      else log.warn("heartbeat failed");
      return;
    }
    // Rule 0: only these two settings are ever taken from the cloud.
    this.cloudPaused = s.paused;
    this.cloudSync = new Map(s.companies.map((c) => [c.guid, c.sync]));
    this.applyPause();
  }

  private async worker(): Promise<void> {
    for (;;) {
      const item = (await this.queue.pull()) as Batch & { ack?: { ok: () => void; fail: (e: unknown) => void } };
      const { ack, ...batch } = item;
      this.uploading++;
      try {
        await this.uploader.send(batch as Batch);
        ack?.ok();
      } catch (e) {
        ack?.fail(e);
      } finally {
        this.uploading--;
      }
    }
  }

  private enqueue(b: Batch): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      void this.queue.push({ ...b, ack: { ok: resolve, fail: reject } } as Batch);
    });
  }

  // ---- steps ----

  private async detect(): Promise<boolean> {
    try {
      const xml = buildCollectionRequest("companies", {});
      const text = await this.d.governor.run(() => this.d.tally.send(xml), "steady");
      const found: Found[] = [];
      const bytes = Buffer.from(text, "utf8");
      for await (const r of parseEntity("companies", (async function* () { yield bytes; })())) {
        if (typeof r["name"] !== "string" || typeof r["guid"] !== "string") continue;
        const from = typeof r["books_from"] === "string" ? r["books_from"].replaceAll("-", "") : "";
        found.push({ name: r["name"], guid: r["guid"], booksFrom: /^\d{8}$/.test(from) ? from : `${Number(ymd(this.d.clock.now()).slice(0, 4)) - 1}0401` });
      }
      this.companies = found;
      this.d.onCompanies?.(found.map((c) => ({ guid: c.guid, name: c.name, booksFrom: c.booksFrom })));
      if (found.length === 0) {
        this.setState("tally-not-found");
        return false;
      }
      return true;
    } catch (e) {
      this.classify(e, "tally-not-found");
      return false;
    }
  }

  private async cycle(): Promise<void> {
    const sel = this.selected ?? new Set<string>();
    const enabled = this.companies.filter((c) => sel.has(c.guid) && this.cloudSync.get(c.guid) !== false);
    if (enabled.length === 0) {
      this.setState("idle");
      return;
    }
    this.running = true;
    if (!this.paused) this.setState("syncing");
    try {
      const today = ymd(this.d.clock.now());
      const finished = enabled.filter((c) => this.d.store.isInitialDone(c.name));
      const fresh = enabled.filter((c) => !this.d.store.isInitialDone(c.name));
      // Tally reads stay serial in the governor; companies run side by side only so their uploads can overlap.
      await Promise.all(finished.map((c) => this.runWindows(c, this.steadyPlan(c, today), "steady")));
      if (this.initialAllowed()) {
        for (const c of fresh) {
          this.initialActive++;
          try {
            await this.runWindows(c, planInitial(c.name, c.booksFrom, today), "initial");
          } finally {
            this.initialActive--;
          }
          this.d.store.setInitialDone(c.name);
        }
      }
      if (!this.paused) this.setState("idle");
    } catch (e) {
      this.classify(e, "idle");
    } finally {
      this.running = false;
    }
  }

  private async runWindows(c: Found, plan: Window[], mode: Mode): Promise<void> {
    let done = 0;
    for (const w of plan) {
      if (this.stopped) return;
      if (mode === "steady") this.d.store.forget(w);
      await this.runner.runWindow(w, mode);
      this.emit("progress", { company: c.name, guid: c.guid, mode, done: ++done, total: plan.length, entity: w.entity });
      if (this.state === "tally-busy") this.setState("syncing");
    }
  }

  /** Placeholder until trial item 6 picks the incremental method: all masters again, vouchers from the start of this month. */
  private steadyPlan(c: Found, today: string): Window[] {
    const monthStart = `${today.slice(0, 6)}01`;
    const from = monthStart < c.booksFrom ? c.booksFrom : monthStart;
    return ENTITY_ORDER.map((entity) => (entity === "vouchers" || entity === "purchase_orders" ? { company: c.name, entity, from, to: today } : { company: c.name, entity }));
  }

  private initialAllowed(): boolean {
    const h = this.d.initialHours;
    if (!h) return true;
    const hour = (this.d.hourOf ?? ((ms: number) => new Date(ms).getHours()))(this.d.clock.now());
    return h.fromHour <= h.toHour ? hour >= h.fromHour && hour < h.toHour : hour >= h.fromHour || hour < h.toHour;
  }

  private classify(e: unknown, fallback: AgentState): void {
    if (e instanceof GovernorDisposedError) return;
    if (e instanceof Error && e.message === "token rejected") return this.unpair();
    if (e instanceof TallyUnreachable) return this.setState("tally-not-found");
    if (this.d.governor.state === "busy") return this.setState("tally-busy");
    log.warn("sync problem", { error: e instanceof Error ? e.name : "unknown" });
    this.setState(fallback);
  }

  private unpair(): void {
    this.d.tokens?.clear();
    this.setState("unpaired");
    this.wake();
  }

  // ---- state ----

  /** No token store means the local-only agent: there is nothing to pair. */
  private get paired(): boolean {
    return this.d.tokens === undefined || this.d.tokens.get() !== null;
  }

  private get paused(): boolean {
    return this.cloudPaused || this.userPaused;
  }

  private applyPause(): void {
    if (this.paused) {
      // Queued Tally requests wait; the one in flight finishes. This is what stops the runner.
      this.d.governor.pause();
      if (this._state !== "unpaired") this.setState("paused");
    } else {
      this.d.governor.resume();
      if (this._state === "paused") {
        this.setState(this.running ? "syncing" : "idle");
        this.wake();
      }
    }
  }

  private setState(s: AgentState): void {
    if (this.stopped || s === this._state) return;
    if (this.paused && s !== "paused" && s !== "unpaired") return;
    // A cycle that was running when the token was rejected must not overwrite "unpaired".
    if (s !== "unpaired" && !this.paired) return;
    this._state = s;
    this.emit("state", s);
  }

  private emit(ev: string, e: unknown): void {
    for (const fn of this.listeners.get(ev) ?? []) fn(e);
  }

  private sleepOrWake(ms: number): Promise<void> {
    if (this.pendingWake) {
      this.pendingWake = false;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.wakeFn = resolve;
      if (Number.isFinite(ms)) void this.d.clock.sleep(ms).then(() => resolve());
    });
  }

  private wake(): void {
    const f = this.wakeFn;
    this.wakeFn = null;
    if (f) f();
    else this.pendingWake = true;
  }
}
