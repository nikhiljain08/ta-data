import type { AgentConfig } from "../config/defaults";
import type { Clock } from "../sched/clock";
import type { Mode } from "../sched/governor";
import type { Batch } from "../sync/runner";

/** Cloud only. This file must never be pointed at Tally. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface UploaderOptions {
  baseUrl: string;
  token: () => string;
  clock: Clock;
  cfg: AgentConfig;
  /** Defaults to the global fetch; tests pass a fake cloud. */
  fetch?: FetchLike;
  /** Read on every request so a mode switch applies at once. Default: steady. */
  mode?: () => Mode;
  /** Gets a short, token-free reason each time a send is retried. */
  onRetry?: (reason: string) => void;
}

// The cloud allows 4 batches per second per agent.
const RATE_PER_WINDOW = 4;
const WINDOW_MS = 1000;
const MAX_RETRY_AFTER_S = 3600;

export class Uploader {
  private readonly doFetch: FetchLike;
  private readonly url: string;
  private readonly mode: () => Mode;
  private inFlight = 0;
  private slotWaiters: Array<() => void> = [];
  // Slots are handed out one at a time so pacing decisions never race.
  private chain: Promise<void> = Promise.resolve();
  private starts: number[] = [];

  constructor(private readonly o: UploaderOptions) {
    this.doFetch = o.fetch ?? ((url, init) => fetch(url, init));
    this.url = `${o.baseUrl.replace(/\/+$/, "")}/ingest`;
    this.mode = o.mode ?? (() => "steady");
  }

  async send(b: Batch): Promise<void> {
    const limit = this.mode() === "initial" ? this.o.cfg.uploadMaxBatch : Math.min(this.o.cfg.steadyUploadBatch, this.o.cfg.uploadMaxBatch);
    if (b.records.length > limit) throw new RangeError(`batch has ${b.records.length} records, limit is ${limit}`);
    const body = JSON.stringify(b);
    let failures = 0;
    for (;;) {
      await this.acquire();
      let res: Response | null = null;
      let netErr = "";
      try {
        res = await this.doFetch(this.url, {
          method: "POST",
          headers: { authorization: `Bearer ${this.o.token()}`, "content-type": "application/json" },
          body,
        });
      } catch (e) {
        // Only the error class is kept: messages from fetch can echo request details.
        netErr = `network error (${e instanceof Error ? e.name : "unknown"})`;
      } finally {
        this.release();
      }

      if (res === null) {
        await this.retryLater(netErr, this.backoffAt(failures++));
        continue;
      }
      const status = res.status;
      void res.body?.cancel().catch(() => {});
      if (status >= 200 && status < 300) return;
      if (status === 401) throw new Error("token rejected");
      if (status === 429) {
        await this.retryLater("rate limited", retryAfterMs(res.headers.get("retry-after")));
        continue;
      }
      if (status >= 500 || status === 408) {
        await this.retryLater(`cloud error ${status}`, this.backoffAt(failures++));
        continue;
      }
      throw new Error(`upload rejected by cloud (status ${status})`);
    }
  }

  private backoffAt(i: number): number {
    const list = this.o.cfg.backoffMs;
    return list[Math.min(i, list.length - 1)] ?? 300_000;
  }

  private async retryLater(reason: string, ms: number): Promise<void> {
    this.o.onRetry?.(reason);
    await this.o.clock.sleep(ms);
  }

  private acquire(): Promise<void> {
    const run = this.chain.then(async () => {
      while (this.inFlight >= this.slotLimit()) await new Promise<void>((r) => this.slotWaiters.push(r));
      this.inFlight++;
      const { clock, cfg } = this.o;
      for (;;) {
        const now = clock.now();
        const last = this.starts[this.starts.length - 1];
        let wait = last === undefined ? 0 : last + cfg.uploadGapMs - now;
        if (this.starts.length >= RATE_PER_WINDOW) wait = Math.max(wait, (this.starts[this.starts.length - RATE_PER_WINDOW] ?? now) + WINDOW_MS - now);
        if (wait <= 0) break;
        // A wall clock that jumped back must not stall us for hours: never wait longer than the window.
        await clock.sleep(Math.min(wait, WINDOW_MS));
      }
      this.starts.push(clock.now());
      if (this.starts.length > RATE_PER_WINDOW) this.starts.shift();
    });
    this.chain = run.catch(() => {});
    return run;
  }

  private release(): void {
    this.inFlight--;
    this.slotWaiters.shift()?.();
  }

  private slotLimit(): number {
    return this.mode() === "initial" ? this.o.cfg.maxUploadsInFlightInitial : this.o.cfg.maxUploadsInFlightSteady;
  }
}

/** Whole seconds only (what our cloud sends); anything else waits 1 s, the cloud's own rate window. */
function retryAfterMs(h: string | null): number {
  const s = h === null ? NaN : Number(h);
  if (Number.isFinite(s) && s >= 0) return Math.min(Math.max(s, 1), MAX_RETRY_AFTER_S) * 1000;
  return 1000;
}
