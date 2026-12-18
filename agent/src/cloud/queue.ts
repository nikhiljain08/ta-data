import type { Batch } from "../sync/runner";

/**
 * Holds at most `max` batches. A full queue makes push wait, so the Tally side
 * slows down instead of memory growing when the cloud is slow or unreachable.
 */
export class BatchQueue {
  private items: Batch[] = [];
  private pushers: Array<() => void> = [];
  private pullers: Array<() => void> = [];

  constructor(private readonly max: number) {
    if (!(max >= 1)) throw new RangeError("queue max must be at least 1");
  }

  get size(): number {
    return this.items.length;
  }

  async push(b: Batch): Promise<void> {
    while (this.items.length >= this.max) await new Promise<void>((r) => this.pushers.push(r));
    this.items.push(b);
    this.pullers.shift()?.();
  }

  async pull(): Promise<Batch> {
    while (this.items.length === 0) await new Promise<void>((r) => this.pullers.push(r));
    const b = this.items.shift() as Batch;
    this.pushers.shift()?.();
    return b;
  }
}
