import { rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentChecker } from "./components/check";

const MAX_AGE_MS = 60 * 60 * 1000;

/**
 * The small installer (installer/Setup.cs) leaves `first-setup.txt` in the data folder and shows its first line while the app
 * gets the newest website and agent. The file stays over a restart into a new agent and is deleted when everything is ready.
 */
export class FirstSetup {
  readonly active: boolean;
  /** From the first step until everything is ready, or until the app restarts. */
  running = false;
  private readonly path: string;

  constructor(dir: string, now: number = Date.now()) {
    this.path = join(dir, "first-setup.txt");
    let fresh = false;
    try {
      // One left over from a cut-off installation must not start an upgrade weeks later.
      fresh = Math.abs(now - statSync(this.path).mtimeMs) < MAX_AGE_MS;
    } catch {
      fresh = false;
    }
    this.active = fresh;
    if (!fresh) this.done();
  }

  step(text: string): void {
    if (!this.active) return;
    try {
      writeFileSync(this.path, text);
    } catch {
      // Only the text in the installer's window is lost.
    }
  }

  done(): void {
    try {
      rmSync(this.path, { force: true });
    } catch {
      // The installer stops waiting by itself.
    }
  }

  /** Whoever installs asked for the newest version, so it is applied without another click. True = the app restarts now and goes on after that. */
  async run(checker: Pick<ComponentChecker, "checkNow" | "apply" | "getState">): Promise<boolean> {
    this.running = true;
    this.step("Looking for the newest website");
    await checker.checkNow();
    if (checker.getState().kind === "available") await checker.apply();
    const s = checker.getState();
    if (s.kind === "applied" && s.items.some((i) => i.component === "agent")) {
      this.step("Restarting TallySync");
      return true;
    }
    this.done();
    this.running = false;
    return false;
  }
}
