import type { NextApp } from "./next-app";

export interface WebCandidate {
  version: string;
  dir: string;
}

/** Keeps one website app running and swaps it for another without a gap: the old one stops only after the new one answers. */
export class WebRunner {
  private app: NextApp | null = null;
  private running: string | null = null;
  private closed = false;

  constructor(private readonly startApp: (c: WebCandidate) => Promise<NextApp>, private readonly log: (line: string) => void) {}

  port(): number | null {
    return this.app?.port() ?? null;
  }

  version(): string | null {
    return this.running;
  }

  /** Throws when the new one does not work; the old one then simply stays. */
  async switchTo(c: WebCandidate): Promise<void> {
    const next = await this.startApp(c);
    if (this.closed) {
      next.stop();
      throw new Error("closing");
    }
    const old = this.app;
    this.app = next;
    this.running = c.version;
    old?.stop();
  }

  /** Starts the first candidate that works. `onFailed` hears about each one that did not. */
  async startFirst(candidates: WebCandidate[], onFailed: (c: WebCandidate) => void): Promise<boolean> {
    for (const c of candidates) {
      try {
        await this.switchTo(c);
        return true;
      } catch (e) {
        if (this.closed) return false;
        this.log(`dashboard app did not start (${c.version}): ${e instanceof Error ? e.message : "unknown error"}`);
        onFailed(c);
      }
    }
    return false;
  }

  stop(): void {
    this.closed = true;
    this.app?.stop();
    this.app = null;
  }
}
