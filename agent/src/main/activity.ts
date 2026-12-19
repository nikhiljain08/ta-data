import type { RequestInfo } from "../tally/client";

export interface ActivityEntry extends RequestInfo {
  /** ISO time the request ended. */
  at: string;
}

/** The last requests sent to Tally, kept in memory only and shown on the website. Never written to disk. */
export class ActivityLog {
  private readonly items: ActivityEntry[] = [];

  constructor(
    private readonly max = 300,
    private readonly now: () => number = Date.now,
  ) {}

  push(info: RequestInfo): void {
    this.items.push({ ...info, at: new Date(this.now()).toISOString() });
    if (this.items.length > this.max) this.items.splice(0, this.items.length - this.max);
  }

  /** Newest first. */
  recent(n = 100): ActivityEntry[] {
    return this.items.slice(-n).reverse();
  }
}
