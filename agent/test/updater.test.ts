import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { reduceUpdate, startUpdater, type UpdateState, type UpdaterLike } from "../src/main/updater";
import { MANUAL_DOWNLOAD_URL } from "../src/main/update-info";

function fake(): UpdaterLike & { handlers: Record<string, (a: unknown) => void>; check: ReturnType<typeof vi.fn>; quitAndInstall: ReturnType<typeof vi.fn> } {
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
    quitAndInstall: vi.fn(),
    checkForUpdates: check,
  } as never;
}
const timers = () => {
  const fns: (() => void)[] = [];
  return { fns, setTimer: (fn: () => void) => (fns.push(fn), { stop: () => void fns.splice(0) }) };
};

describe("updater", () => {
  it("does nothing when not packaged, and reports idle with a plain note", () => {
    const u = fake();
    const t = timers();
    const h = startUpdater({ mode: "auto", updater: u, packaged: false, setTimer: t.setTimer, log: () => {} });
    expect(u.check).not.toHaveBeenCalled();
    expect(t.fns).toHaveLength(0);
    expect(h.getState()).toEqual({ kind: "idle", note: "Updates are off in dev builds." });
    h.checkNow();
    expect(u.check).not.toHaveBeenCalled();
    expect(h.installNow()).toBe("not-ready");
  });
  it("when packaged: no downgrade, no prerelease, checks now and on the timer", () => {
    const u = fake();
    const t = timers();
    const h = startUpdater({ mode: "auto", updater: u, packaged: true, setTimer: t.setTimer, log: () => {} });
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
    startUpdater({ mode: "auto", updater: u, packaged: true, setTimer: timers().setTimer, log: (l) => lines.push(l) });
    await new Promise((r) => setTimeout(r, 0));
    expect(lines.join(" ")).toMatch(/update check failed/);
    expect(lines.join(" ")).not.toMatch(/abc12345/);
  });
  it("update error events are logged (signature failures end here, nothing is installed)", () => {
    const u = fake();
    const lines: string[] = [];
    startUpdater({ mode: "auto", updater: u, packaged: true, setTimer: timers().setTimer, log: (l) => lines.push(l) });
    u.handlers["error"]!(new Error("not signed"));
    expect(lines.join(" ")).toMatch(/update error/);
  });
  it("stop clears the timer", () => {
    const t = timers();
    startUpdater({ mode: "auto", updater: fake(), packaged: true, setTimer: t.setTimer, log: () => {} }).stop();
    expect(t.fns).toHaveLength(0);
  });
});

const opts = (u: ReturnType<typeof fake>, extra: object = {}) => ({ mode: "auto" as const, updater: u, packaged: true, setTimer: timers().setTimer, log: () => {}, ...extra });

describe("reduceUpdate", () => {
  const idle: UpdateState = { kind: "idle" };
  it("walks through the normal path", () => {
    let s = reduceUpdate(idle, { type: "checking" });
    expect(s).toEqual({ kind: "checking" });
    s = reduceUpdate(s, { type: "available" });
    expect(s).toEqual({ kind: "downloading", percent: 0 });
    s = reduceUpdate(s, { type: "progress", percent: 40.6 });
    expect(s).toEqual({ kind: "downloading", percent: 41 });
    s = reduceUpdate(s, { type: "downloaded", version: "1.2.3" });
    expect(s).toEqual({ kind: "ready", version: "1.2.3" });
  });
  it("not-available gives upToDate; error gives a short plain message", () => {
    expect(reduceUpdate({ kind: "checking" }, { type: "none" })).toEqual({ kind: "upToDate" });
    expect(reduceUpdate({ kind: "checking" }, { type: "error" })).toEqual({ kind: "error", message: "Could not check for updates." });
  });
  it("clamps percent", () => {
    expect(reduceUpdate(idle, { type: "progress", percent: 140 })).toEqual({ kind: "downloading", percent: 100 });
    expect(reduceUpdate(idle, { type: "progress", percent: Number.NaN })).toEqual({ kind: "downloading", percent: 0 });
  });
  it("a ready update is not replaced by a later check result", () => {
    const ready: UpdateState = { kind: "ready", version: "2.0.0" };
    expect(reduceUpdate(ready, { type: "checking" })).toEqual(ready);
    expect(reduceUpdate(ready, { type: "none" })).toEqual(ready);
    expect(reduceUpdate(ready, { type: "error" })).toEqual(ready);
  });
});

describe("updater state and controls", () => {
  it("wires electron-updater events into state and notifies listeners", () => {
    const u = fake();
    const h = startUpdater(opts(u));
    const seen: string[] = [];
    h.onState((s) => seen.push(s.kind));
    u.handlers["checking-for-update"]!(undefined);
    u.handlers["update-available"]!({ version: "1.1.0" });
    u.handlers["download-progress"]!({ percent: 40 });
    expect(h.getState()).toEqual({ kind: "downloading", percent: 40 });
    u.handlers["update-downloaded"]!({ version: "1.1.0" });
    expect(h.getState()).toEqual({ kind: "ready", version: "1.1.0" });
    expect(seen).toEqual(["checking", "downloading", "downloading", "ready"]);
  });
  it("update-not-available gives upToDate", () => {
    const u = fake();
    const h = startUpdater(opts(u));
    u.handlers["checking-for-update"]!(undefined);
    u.handlers["update-not-available"]!({});
    expect(h.getState()).toEqual({ kind: "upToDate" });
  });
  it("an error event (including a failed signature check) gives the error state, with no raw text", () => {
    const u = fake();
    const h = startUpdater(opts(u));
    u.handlers["error"]!(new Error("sig check failed https://x.example/a Authorization: Bearer abc12345"));
    const s = h.getState();
    expect(s.kind).toBe("error");
    expect(JSON.stringify(s)).not.toMatch(/abc12345|https?:|Bearer/);
  });
  it("a rejected check also gives the error state", async () => {
    const u = fake();
    u.check.mockRejectedValue(new Error("boom"));
    const h = startUpdater(opts(u));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.getState().kind).toBe("error");
  });
  it("checkNow checks, but is ignored while checking or downloading", () => {
    const u = fake();
    const h = startUpdater(opts(u));
    expect(u.check).toHaveBeenCalledTimes(1);
    u.handlers["error"]!(new Error("x"));
    h.checkNow();
    expect(u.check).toHaveBeenCalledTimes(2);
    u.handlers["checking-for-update"]!(undefined);
    h.checkNow();
    expect(u.check).toHaveBeenCalledTimes(2);
    u.handlers["download-progress"]!({ percent: 5 });
    h.checkNow();
    expect(u.check).toHaveBeenCalledTimes(2);
  });
  it("installNow only installs when ready and when no upload is running", () => {
    const u = fake();
    let can = false;
    const h = startUpdater(opts(u, { canRestart: () => can }));
    expect(h.installNow()).toBe("not-ready");
    expect(u.quitAndInstall).not.toHaveBeenCalled();
    u.handlers["update-downloaded"]!({ version: "1.1.0" });
    expect(h.installNow()).toBe("busy");
    expect(u.quitAndInstall).not.toHaveBeenCalled();
    can = true;
    expect(h.installNow()).toBe("started");
    expect(u.quitAndInstall).toHaveBeenCalledTimes(1);
  });
});

describe("manual mode", () => {
  const mk = (latest: () => Promise<string>, o: object = {}) => {
    const u = fake();
    const t = timers();
    const fetchLatest = vi.fn(latest);
    const h = startUpdater({ mode: "manual", updater: u, packaged: true, setTimer: t.setTimer, log: () => {}, currentVersion: "0.1.3", fetchLatest, ...o });
    return { u, t, h, fetchLatest };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  it("does not touch electron-updater at all", async () => {
    const { u, h } = mk(async () => "v0.1.9");
    await settle();
    expect(u.check).not.toHaveBeenCalled();
    expect(u.handlers).toEqual({});
    expect(u.autoDownload).toBe(false);
    expect(h.installNow()).toBe("not-ready");
  });
  it("a newer release gives available with the fixed url, whatever the tag looks like", async () => {
    const { h } = mk(async () => "v0.1.9");
    await settle();
    expect(h.getState()).toEqual({ kind: "available", version: "0.1.9", url: MANUAL_DOWNLOAD_URL });
    expect(MANUAL_DOWNLOAD_URL).toBe("https://github.com/nikhiljain08/tallysync-downloads/releases/latest/download/TallySyncAgentSetup.exe");
  });
  it("same or older release gives upToDate (never a downgrade)", async () => {
    for (const tag of ["0.1.3", "v0.1.3", "v0.1.2", "v0.0.9"]) {
      const { h } = mk(async () => tag);
      await settle();
      expect(h.getState()).toEqual({ kind: "upToDate" });
    }
  });
  it("a failed or unreadable check gives the fixed error text and logs no raw error", async () => {
    const lines: string[] = [];
    const { h } = mk(async () => Promise.reject(new Error("boom Bearer abc12345 https://x")), { log: (l: string) => lines.push(l) });
    await settle();
    expect(h.getState()).toEqual({ kind: "error", message: "Could not check for updates." });
    expect(lines.join(" ")).not.toMatch(/abc12345|https/);
    const bad = mk(async () => "not-a-version");
    await settle();
    expect(bad.h.getState().kind).toBe("error");
  });
  it("checks at start, on the 6 hour timer, and on checkNow, but not while checking", async () => {
    let release: (v: string) => void = () => {};
    const { h, t, fetchLatest } = mk(() => new Promise<string>((r) => (release = r)));
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(h.getState()).toEqual({ kind: "checking" });
    h.checkNow();
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    release("0.1.3");
    await settle();
    t.fns[0]!();
    expect(fetchLatest).toHaveBeenCalledTimes(2);
    release("0.1.4");
    await settle();
    h.checkNow();
    expect(fetchLatest).toHaveBeenCalledTimes(3);
  });
  it("notifies listeners and a later check can replace available", async () => {
    const { h, fetchLatest } = mk(async () => "0.1.9");
    const seen: string[] = [];
    h.onState((s) => seen.push(s.kind));
    await settle();
    expect(seen).toEqual(["available"]);
    fetchLatest.mockResolvedValue("0.1.3");
    h.checkNow();
    await settle();
    expect(seen).toEqual(["available", "checking", "upToDate"]);
  });
  it("does nothing when not packaged", () => {
    const { h, fetchLatest } = mk(async () => "0.1.9", { packaged: false });
    expect(fetchLatest).not.toHaveBeenCalled();
    expect(h.getState()).toEqual({ kind: "idle", note: "Updates are off in dev builds." });
  });
  it("stop clears the timer and drops a late result", async () => {
    let release: (v: string) => void = () => {};
    const { h, t } = mk(() => new Promise<string>((r) => (release = r)));
    h.stop();
    expect(t.fns).toHaveLength(0);
    release("0.1.9");
    await settle();
    expect(h.getState().kind).toBe("checking");
  });
  it("reduceUpdate: available is not blocked by idle, and ready stays sticky", () => {
    expect(reduceUpdate({ kind: "checking" }, { type: "newer", version: "0.1.9" })).toEqual({ kind: "available", version: "0.1.9", url: MANUAL_DOWNLOAD_URL });
    const ready: UpdateState = { kind: "ready", version: "2.0.0" };
    expect(reduceUpdate(ready, { type: "newer", version: "0.1.9" })).toEqual(ready);
  });
});

describe("updater source", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/main/updater.ts"), "utf8");
  it("never imports Tally code and never switches signature checks off", () => {
    expect(src).not.toMatch(/tally\//i);
    expect(src).not.toMatch(/allowUnsigned|verifyUpdateCodeSignature|allowDowngrade\s*=\s*true/i);
    expect(src).not.toMatch(/fetch\s*\(|https?:\/\//);
  });
});
