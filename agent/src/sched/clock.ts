export interface Clock {
  now(): number;
  /** ms <= 0 resolves on the next tick. */
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms > 0 ? ms : 0);
      // a pending cooldown must never keep the process alive
      t.unref();
    }),
};

interface Timer {
  readonly at: number;
  readonly seq: number;
  readonly resolve: () => void;
}

/**
 * Virtual time for tests. Timers run on a monotonic virtual axis (like
 * setTimeout); now() is that axis plus a wall-clock offset that jump() can move
 * in either direction, to model sleep/hibernate and clock corrections.
 */
export class FakeClock implements Clock {
  private mono = 0;
  private offset = 0;
  private seq = 0;
  private timers: Timer[] = [];

  now(): number {
    return this.mono + this.offset;
  }

  sleep(ms: number): Promise<void> {
    if (!(ms > 0)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.timers.push({ at: this.mono + ms, seq: this.seq++, resolve });
    });
  }

  get pendingTimers(): number {
    return this.timers.length;
  }

  /** Move only the wall clock; timers are unaffected. */
  jump(ms: number): void {
    this.offset += ms;
  }

  /** Advance virtual time, firing due timers in order and letting their continuations run. */
  async advance(ms: number): Promise<void> {
    const target = this.mono + Math.max(0, ms);
    await settle();
    for (;;) {
      let next: Timer | undefined;
      for (const t of this.timers) if (t.at <= target && (next === undefined || t.at < next.at || (t.at === next.at && t.seq < next.seq))) next = t;
      if (next === undefined) break;
      this.timers = this.timers.filter((t) => t !== next);
      this.mono = Math.max(this.mono, next.at);
      next.resolve();
      await settle();
    }
    this.mono = target;
    await settle();
  }
}

/** Let all pending promise continuations run. */
export const settle = (): Promise<void> => new Promise<void>((resolve) => setImmediate(resolve));
