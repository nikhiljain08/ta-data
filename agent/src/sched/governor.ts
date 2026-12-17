import type { AgentConfig } from "../config/defaults";
import type { Clock } from "./clock";

export type Mode = "initial" | "steady";
export type GovernorState = "ok" | "backoff" | "busy";

/** Slack above tallyTimeoutMs when clamping a measured duration (parsing after the request). */
export const DURATION_MARGIN_MS = 5_000;

export class GovernorDisposedError extends Error {
  constructor() {
    super("Governor disposed: task was never started");
    this.name = "GovernorDisposedError";
  }
}

/** Pure: next request size after a response that took lastMs. Infinity or NaN means a timeout. */
export function nextSize(cfg: AgentConfig, prev: number, lastMs: number): number {
  const p = Math.min(cfg.maxRecords, Math.max(1, Number.isFinite(prev) ? Math.floor(prev) : cfg.maxRecords));
  let next = p;
  if (!(lastMs < cfg.tallyTimeoutMs) || lastMs > cfg.slowMs) next = Math.floor(p / 2);
  else if (lastMs >= 0 && lastMs < cfg.fastMs) next = p * 2;
  return Math.min(cfg.maxRecords, Math.max(1, next));
}

interface Item {
  readonly task: () => Promise<unknown>;
  readonly mode: Mode;
  readonly resolve: (v: unknown) => void;
  readonly reject: (e: unknown) => void;
}

/**
 * Serial queue for every Tally request. After a task of duration d the next one
 * waits max(factor * d, minGapMs); after a failure, at least the backoff step.
 * The wait is a monotonic sleep started when the task ends, not a wall-clock
 * deadline, so a clock jump cannot shorten it; the measured duration is clamped
 * to [0, tallyTimeoutMs + margin] so a jump cannot lengthen it without bound.
 */
export class Governor {
  private readonly queue: Item[] = [];
  private cooldown: Promise<void> = Promise.resolve();
  private failures = 0;
  private paused = false;
  private disposed = false;
  private pumping = false;
  private wake: (() => void) | null = null;

  constructor(
    private readonly cfg: AgentConfig,
    private readonly clock: Clock,
  ) {}

  get state(): GovernorState {
    if (this.failures === 0) return "ok";
    return this.failures >= this.cfg.busyAfterFailures ? "busy" : "backoff";
  }

  get queued(): number {
    return this.queue.length;
  }

  run<T>(task: () => Promise<T>, mode: Mode): Promise<T> {
    if (this.disposed) return Promise.reject(new GovernorDisposedError());
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ task, mode, resolve: resolve as (v: unknown) => void, reject });
      void this.pump();
    });
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.wake?.();
  }

  /** Rejects every queued (not yet started) task. A running task is left to finish. */
  dispose(): void {
    this.disposed = true;
    for (const item of this.queue.splice(0)) item.reject(new GovernorDisposedError());
    this.wake?.();
  }

  nextSize(prev: number, lastMs: number): number {
    return nextSize(this.cfg, prev, lastMs);
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.disposed && this.queue.length > 0) {
        await this.cooldown;
        while (this.paused && !this.disposed) await new Promise<void>((r) => (this.wake = r));
        this.wake = null;
        const item = this.queue.shift();
        if (this.disposed || item === undefined) continue;
        await this.execute(item);
      }
    } finally {
      this.pumping = false;
    }
  }

  private async execute(item: Item): Promise<void> {
    const t0 = this.clock.now();
    let ok = true;
    let value: unknown;
    let error: unknown;
    try {
      value = await item.task();
    } catch (e) {
      ok = false;
      error = e;
    }
    const raw = this.clock.now() - t0;
    const max = this.cfg.tallyTimeoutMs + DURATION_MARGIN_MS;
    const duration = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), max) : max;
    const factor = item.mode === "initial" ? this.cfg.dutyFactorInitial : this.cfg.dutyFactorSteady;
    let wait = Math.max(factor * duration, this.cfg.minGapMs);
    if (ok) {
      this.failures = 0;
    } else {
      this.failures += 1;
      const steps = this.cfg.backoffMs;
      const step = steps[Math.min(this.failures, steps.length) - 1] ?? 0;
      wait = Math.max(wait, step);
    }
    this.cooldown = this.clock.sleep(wait);
    if (ok) item.resolve(value);
    else item.reject(error);
  }
}
