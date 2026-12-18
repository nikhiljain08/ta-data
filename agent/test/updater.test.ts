import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { startUpdater, type UpdaterLike } from "../src/main/updater";

function fake(): UpdaterLike & { handlers: Record<string, (a: unknown) => void>; check: ReturnType<typeof vi.fn> } {
  const handlers: Record<string, (a: unknown) => void> = {};
  const check = vi.fn(async () => null);
  return {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowDowngrade: true,
    allowPrerelease: true,
    handlers,
    check,
    on(ev: string, fn: (a: unknown) => void) {
      handlers[ev] = fn;
    },
    checkForUpdates: check,
  } as never;
}
const timers = () => {
  const fns: (() => void)[] = [];
  return { fns, setTimer: (fn: () => void) => (fns.push(fn), { stop: () => void fns.splice(0) }) };
};

describe("updater", () => {
  it("does nothing when not packaged", () => {
    const u = fake();
    const t = timers();
    expect(startUpdater({ updater: u, packaged: false, setTimer: t.setTimer, log: () => {} })).toBeNull();
    expect(u.check).not.toHaveBeenCalled();
    expect(t.fns).toHaveLength(0);
  });
  it("when packaged: no downgrade, no prerelease, checks now and on the timer", () => {
    const u = fake();
    const t = timers();
    const h = startUpdater({ updater: u, packaged: true, setTimer: t.setTimer, log: () => {} });
    expect(h).not.toBeNull();
    expect(u.allowDowngrade).toBe(false);
    expect(u.allowPrerelease).toBe(false);
    expect(u.autoDownload).toBe(true);
    expect(u.autoInstallOnAppQuit).toBe(true);
    expect(u.check).toHaveBeenCalledTimes(1);
    t.fns[0]!();
    expect(u.check).toHaveBeenCalledTimes(2);
  });
  it("a failed check is logged, never thrown, and the log has no raw error text", async () => {
    const u = fake();
    u.check.mockRejectedValue(new Error("boom Bearer abc12345"));
    const lines: string[] = [];
    startUpdater({ updater: u, packaged: true, setTimer: timers().setTimer, log: (l) => lines.push(l) });
    await new Promise((r) => setTimeout(r, 0));
    expect(lines.join(" ")).toMatch(/update check failed/);
    expect(lines.join(" ")).not.toMatch(/abc12345/);
  });
  it("update error events are logged (signature failures end here, nothing is installed)", () => {
    const u = fake();
    const lines: string[] = [];
    startUpdater({ updater: u, packaged: true, setTimer: timers().setTimer, log: (l) => lines.push(l) });
    u.handlers["error"]!(new Error("not signed"));
    expect(lines.join(" ")).toMatch(/update error/);
  });
  it("stop clears the timer", () => {
    const t = timers();
    startUpdater({ updater: fake(), packaged: true, setTimer: t.setTimer, log: () => {} })!.stop();
    expect(t.fns).toHaveLength(0);
  });
});

describe("updater source", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/main/updater.ts"), "utf8");
  it("never imports Tally code and never switches signature checks off", () => {
    expect(src).not.toMatch(/tally\//i);
    expect(src).not.toMatch(/allowUnsigned|verifyUpdateCodeSignature|allowDowngrade\s*=\s*true/i);
  });
});
