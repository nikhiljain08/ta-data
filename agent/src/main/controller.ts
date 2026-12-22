import type { AgentConfig } from "../config/defaults";
import { log } from "../log";
import type { Clock } from "../sched/clock";
import { GovernorDisposedError, type Governor, type Mode } from "../sched/governor";
import { ENTITY_ORDER, type EntityName } from "../tally/entities";
import { TallyQuarantined, TallyTimeout, TallyUnreachable } from "../tally/errors";
import type { TallyClient } from "../tally/client";
import { parseEntity } from "../tally/parse";
import { buildCollectionRequest } from "../tally/requests";
import { planInitial, type Window } from "../sync/planner";
import { stockDates } from "../sync/stock-dates";
import type { StockClosing } from "../tally/balances";
import { Runner, type Batch, type BalanceRefresh, type SyncPart } from "../sync/runner";
import type { SyncStore } from "../sync/store";

export type AgentState = "tally-not-found" | "choose-companies" | "syncing" | "idle" | "paused" | "tally-busy";

export interface ControllerDeps {
  tally: Pick<TallyClient, "send">;
  governor: Governor;
  store: SyncStore;
  cfg: AgentConfig;
  clock: Clock;
  /** Where every batch goes (the local store). A window is marked done only after this resolved. */
  sink: (b: Batch) => Promise<void>;
  /** A window failed before its batches were stored (Tally down, timeout). Not called when the sink itself failed: the store records that. */
  onFailure?: (companyGuid: string, entity: SyncPart, message: string) => void;
  /** A window was read to its end, with or without new records, or balances were read and stored. */
  onChecked?: (companyGuid: string, entity: SyncPart) => void;
  /** Records that came but could not be read. */
  onSkipped?: (companyGuid: string, entity: EntityName, keys: string[]) => void;
  /** Called with Tally's open companies each time they are read, before any batch of this cycle is sent. */
  onCompanies?: (companies: { guid: string; name: string; booksFrom: string }[]) => void;
  /** Which companies the user chose. Default: kept in memory only. */
  selection?: { load(): string[] | null; save(guids: string[]): void };
  /** Reads the ledger groups the store knows and writes refreshed balances back (closing columns only). */
  balances?: { groups(companyGuid: string): string[]; groupsOf(companyGuid: string, ledgerNames: string[]): string[]; apply(companyGuid: string, data: BalanceRefresh): void; stockSynced?(companyGuid: string): boolean };
  /** Stock value at past month ends, for opening and closing stock in profit and loss (D85). */
  stockHistory?: { needed(companyGuid: string): boolean; have(companyGuid: string): string[]; save(companyGuid: string, date: string, stock: ReadonlyMap<string, StockClosing>): void };
  /** Initial windows run only inside these local hours (wraps past midnight). Default: any time. */
  initialHours?: { fromHour: number; toHour: number } | null;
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

/** Groups read between saves in the first refresh. A stop loses at most this many. */
const REFRESH_CHUNK = 10;
/** Past stock values read per company and cycle; two years of books are complete in about nine cycles. */
const STOCK_DATES_PER_CYCLE = 3;

export class Controller {
  private _state: AgentState = "idle";
  private readonly listeners = new Map<string, Listener[]>();
  private readonly runner: Runner;
  private companies: Found[] = [];
  private selected: Set<string> | null;
  private userPaused = false;
  private running = false;
  private stopped = false;
  private wakeFn: (() => void) | null = null;
  private pendingWake = false;
  private misses = 0;
  private writing = 0;
  private readonly sinkErrors = new WeakSet<object>();

  constructor(private readonly d: ControllerDeps) {
    this.selected = null;
    this.runner = new Runner({
      tally: d.tally,
      governor: d.governor,
      store: d.store,
      cfg: d.cfg,
      // A window is marked done only after its batches were stored, so the sink waits for the write.
      sink: (b) => this.write(b),
      onSkipped: (guid, entity, keys) => {
        log.warn("records could not be read", { entity, count: keys.length });
        d.onSkipped?.(guid, entity, keys);
      },
      guidOf: (name) => this.companies.find((c) => c.name === name)?.guid ?? "",
    });
  }

  get state(): AgentState {
    return this._state;
  }

  /** What the window needs to draw its screens. Read-only copy; no Tally data beyond names. */
  snapshot(): { companies: { guid: string; name: string; booksFrom: string }[]; selected: string[] | null } {
    return { companies: this.companies.map((c) => ({ ...c })), selected: this.selected === null ? null : [...this.selected] };
  }

  /** False while a batch is being written. A restart then would only repeat work. */
  canRestart(): boolean {
    return this.writing === 0;
  }

  on(ev: "state" | "progress", fn: Listener): void {
    this.listeners.set(ev, [...(this.listeners.get(ev) ?? []), fn]);
  }

  start(): void {
    const saved = this.d.selection?.load() ?? null;
    this.selected = saved === null ? null : new Set(saved);
    void this.mainLoop();
  }

  stop(): void {
    this.stopped = true;
    this.d.governor.dispose();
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
        // A wake that arrived before this point (choosing a company) is satisfied by this very cycle.
        this.pendingWake = false;
        await this.cycle();
        await this.sleepOrWake(this.d.cfg.steadyPollMs);
      } catch (e) {
        if (!this.stopped) log.error("controller loop error", { error: e instanceof Error ? e.name : "unknown" });
        await this.sleepOrWake(this.d.cfg.steadyPollMs);
      }
    }
  }

  /** Remembers which ledgers and whether stock these vouchers touched. Names stay on this computer in sync.db. */
  private noteVouchers(b: Batch): void {
    const company = this.companies.find((x) => x.guid === b.company_guid)?.name;
    if (company === undefined) return;
    const names = new Set<string>();
    let stock = false;
    for (const r of b.records) {
      if (typeof r["party_ledger"] === "string" && r["party_ledger"] !== "") names.add(r["party_ledger"]);
      const le = r["ledger_entries"];
      if (Array.isArray(le)) for (const e of le) if (typeof e === "object" && e !== null && typeof (e as Record<string, unknown>)["ledger_name"] === "string") names.add((e as Record<string, string>)["ledger_name"] as string);
      const ie = r["inventory_entries"];
      if (Array.isArray(ie) && ie.length > 0) stock = true;
    }
    this.d.store.markDirty(company, [...names], stock);
  }

  private async write(b: Batch): Promise<void> {
    this.writing++;
    try {
      await this.d.sink(b);
      if (b.entity === "vouchers") this.noteVouchers(b);
    } catch (e) {
      if (typeof e === "object" && e !== null) this.sinkErrors.add(e);
      throw e;
    } finally {
      this.writing--;
    }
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
    const enabled = this.companies.filter((c) => sel.has(c.guid));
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
      // Tally reads stay serial in the governor.
      // One company's problem must not keep the others from being read. But when Tally itself is gone or does not answer, asking on for
      // the next company would only add load (D65), so that ends the cycle.
      let first: unknown;
      const attempt = async (work: () => Promise<void>): Promise<boolean> => {
        try {
          await work();
          return true;
        } catch (e) {
          if (e instanceof TallyUnreachable || e instanceof TallyTimeout || e instanceof GovernorDisposedError) throw e;
          first ??= e;
          return false;
        }
      };
      const read = await Promise.allSettled(finished.map((c) => attempt(() => this.runWindows(c, this.steadyPlan(c, today), "steady"))));
      const down = read.find((r) => r.status === "rejected");
      if (down !== undefined) throw down.reason;
      for (const c of finished) await attempt(() => this.refreshBalances(c, today));
      for (const c of finished) await attempt(() => this.readStockHistory(c, today));
      if (this.initialAllowed()) {
        for (const c of fresh) {
          await attempt(async () => {
            await this.runWindows(c, planInitial(c.name, c.booksFrom, today), "initial");
            if (this.stopped) return;
            this.d.store.setInitialDone(c.name);
            await this.refreshBalances(c, today);
            await this.readStockHistory(c, today);
          });
        }
      }
      if (first !== undefined) throw first;
      if (!this.paused) this.setState("idle");
    } catch (e) {
      this.classify(e, "idle");
    } finally {
      this.running = false;
    }
  }

  /**
   * The first time: every group and the stock. After that only what vouchers touched, found from the ledgers and
   * stock named in the vouchers we stored. Nothing touched means no request at all.
   */
  private async refreshBalances(c: Found, today: string): Promise<void> {
    const b = this.d.balances;
    if (b === undefined || this.stopped) return;
    const first = !this.d.store.isRefreshed(c.name);
    const dirty = this.d.store.dirty(c.name);
    // Refreshed by a version that did not note it: read the Stock Summary once, or a true zero stock stays "Not available yet".
    if (!first && b.stockSynced?.(c.guid) === false) dirty.stock = true;
    if (!first && dirty.ledgers.length === 0 && !dirty.stock) return;
    try {
      if (first) {
        const STOCK = "\u0000stock";
        const done = this.d.store.refreshParts(c.name);
        const todo = b.groups(c.guid).filter((g) => !done.has(g));
        log.warn("balance refresh", { company: c.name, groups: todo.length, resumed: done.size, stock: !done.has(STOCK) });
        if (!done.has(STOCK)) {
          const data = await this.runner.refreshBalances(c.name, c.booksFrom, today, [], true, "steady");
          b.apply(c.guid, data);
          this.d.store.markRefreshParts(c.name, [STOCK]);
        }
        for (let i = 0; i < todo.length && !this.stopped; i += REFRESH_CHUNK) {
          const part = todo.slice(i, i + REFRESH_CHUNK);
          const data = await this.runner.refreshBalances(c.name, c.booksFrom, today, part, false, "steady");
          b.apply(c.guid, data);
          this.d.store.markRefreshParts(c.name, part);
        }
        if (this.stopped) return;
        this.d.store.markRefreshed(c.name);
        this.d.store.clearRefreshParts(c.name);
        this.d.store.clearDirty(c.name, dirty);
        this.d.onChecked?.(c.guid, "balances");
        return;
      }
      const groups = b.groupsOf(c.guid, dirty.ledgers);
      log.warn("balance refresh", { company: c.name, groups: groups.length, stock: dirty.stock });
      const data = await this.runner.refreshBalances(c.name, c.booksFrom, today, groups, dirty.stock, "steady");
      b.apply(c.guid, data);
      this.d.store.clearDirty(c.name, dirty);
      this.d.onChecked?.(c.guid, "balances");
    } catch (e) {
      log.warn("balance refresh failed", { error: e instanceof Error ? e.name : "unknown" });
      this.recordFailure(c, "balances", e);
      throw e;
    }
  }

  /**
   * A few past stock values per cycle, never all at once: each is a report over the whole books (D68). Runs after the vouchers and the
   * balances, which matter more. What is missing is told on the profit and loss page, so a pause here is not a sync failure.
   */
  private async readStockHistory(c: Found, today: string): Promise<void> {
    const h = this.d.stockHistory;
    if (h === undefined || this.stopped || !h.needed(c.guid)) return;
    const have = new Set(h.have(c.guid));
    const todo = stockDates(c.booksFrom, today).filter((d) => !have.has(d)).slice(0, STOCK_DATES_PER_CYCLE);
    try {
      for (const date of todo) {
        if (this.stopped) return;
        h.save(c.guid, date, await this.runner.stockAsOf(c.name, c.booksFrom, date, "steady"));
      }
    } catch (e) {
      log.warn("stock history", { error: e instanceof Error ? e.name : "unknown" });
      if (!(e instanceof TallyQuarantined)) throw e;
    }
  }

  private async runWindows(c: Found, plan: Window[], mode: Mode): Promise<void> {
    let done = 0;
    for (const w of plan) {
      if (this.stopped) return;
      try {
        if (await this.runner.runWindow(w, mode)) this.d.onChecked?.(c.guid, w.entity);
      } catch (e) {
        // Code locations only (no messages): they can carry record names.
        log.warn("window failed", { entity: w.entity, error: e instanceof Error ? e.name : "unknown", at: e instanceof Error ? (e.stack ?? "").split("\n").slice(1, 4).map((l) => l.replace(/\(.*[\\/]/, "(")).join(" | ") : "" });
        this.recordFailure(c, w.entity, e);
        throw e;
      }
      // Balances are Tally's own and do not depend on our voucher sync, so a first sync shows them as soon as the masters are in.
      if (mode === "initial" && w.entity === "ledgers") await this.refreshBalances(c, ymd(this.d.clock.now()));
      this.emit("progress", { company: c.name, guid: c.guid, mode, done: ++done, total: plan.length, entity: w.entity });
      if (this.state === "tally-busy") this.setState("syncing");
    }
  }

  private recordFailure(c: Found, entity: SyncPart, e: unknown): void {
    if (this.d.onFailure === undefined || e instanceof GovernorDisposedError) return;
    if (typeof e === "object" && e !== null && this.sinkErrors.has(e)) return;
    // The class name only: messages can carry paths or values.
    try {
      this.d.onFailure(c.guid, entity, e instanceof Error ? e.name : "error");
    } catch {
      log.warn("could not record a failed window");
    }
  }

  /** Placeholder until trial item 6 picks the incremental method: all masters again, vouchers from the start of this month. */
  private steadyPlan(c: Found, today: string): Window[] {
    return ENTITY_ORDER.map((entity) => (entity === "ledgers" || entity === "stock_items" ? { company: c.name, entity, booksFrom: c.booksFrom, asOf: today } : { company: c.name, entity }));
  }

  private initialAllowed(): boolean {
    const h = this.d.initialHours;
    if (!h) return true;
    const hour = (this.d.hourOf ?? ((ms: number) => new Date(ms).getHours()))(this.d.clock.now());
    return h.fromHour <= h.toHour ? hour >= h.fromHour && hour < h.toHour : hour >= h.fromHour || hour < h.toHour;
  }

  private classify(e: unknown, fallback: AgentState): void {
    if (e instanceof GovernorDisposedError) return;
    if (e instanceof TallyUnreachable) return this.setState("tally-not-found");
    // A request that timed out, or was left alone after timing out, means Tally is not answering.
    if (e instanceof TallyTimeout || e instanceof TallyQuarantined) return this.setState("tally-busy");
    if (this.d.governor.state === "busy") return this.setState("tally-busy");
    log.warn("sync problem", { error: e instanceof Error ? e.name : "unknown" });
    this.setState(fallback);
  }

  // ---- state ----

  private get paused(): boolean {
    return this.userPaused;
  }

  private applyPause(): void {
    if (this.paused) {
      // Queued Tally requests wait; the one in flight finishes. This is what stops the runner.
      this.d.governor.pause();
      this.setState("paused");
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
    if (this.paused && s !== "paused") return;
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
