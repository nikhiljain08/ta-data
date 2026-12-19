import { getUpdateMode, isNewer, MANUAL_DOWNLOAD_URL, type UpdateMode } from "./update-info";

/** The part of electron-updater's `autoUpdater` this file uses, so it can be tested without Electron. */
export interface UpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowDowngrade: boolean;
  allowPrerelease: boolean;
  on(event: "error", fn: (e: Error) => void): unknown;
  on(event: "checking-for-update" | "update-not-available", fn: (info: unknown) => void): unknown;
  on(event: "update-available" | "update-downloaded", fn: (info: { version?: string }) => void): unknown;
  on(event: "download-progress", fn: (p: { percent?: number }) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(): void;
}

/** What the window shows. `error.message` is fixed text: raw errors can carry URLs or headers and are never passed on. */
export type UpdateState =
  | { kind: "idle"; note?: string }
  | { kind: "checking" }
  | { kind: "downloading"; percent: number }
  | { kind: "ready"; version: string }
  | { kind: "error"; message: string }
  | { kind: "upToDate" }
  /** Manual mode only. `url` is always MANUAL_DOWNLOAD_URL. */
  | { kind: "available"; version: string; url: string };

export type UpdateEvent =
  | { type: "checking" }
  | { type: "available" }
  | { type: "progress"; percent: number }
  | { type: "downloaded"; version: string }
  | { type: "newer"; version: string }
  | { type: "none" }
  | { type: "error" };

const ERROR_TEXT = "Could not check for updates.";

/** Pure state machine. A downloaded update is never replaced by a later check result. */
export function reduceUpdate(s: UpdateState, e: UpdateEvent): UpdateState {
  if (s.kind === "ready") return s;
  switch (e.type) {
    case "checking":
      return { kind: "checking" };
    case "available":
      return { kind: "downloading", percent: 0 };
    case "progress": {
      const p = Number.isFinite(e.percent) ? Math.min(100, Math.max(0, Math.round(e.percent))) : 0;
      return { kind: "downloading", percent: p };
    }
    case "downloaded":
      return { kind: "ready", version: e.version };
    case "newer":
      return { kind: "available", version: e.version, url: MANUAL_DOWNLOAD_URL };
    case "none":
      return { kind: "upToDate" };
    case "error":
      return { kind: "error", message: ERROR_TEXT };
  }
}

export type InstallResult = "started" | "busy" | "not-ready";

export interface UpdaterOptions {
  updater: UpdaterLike;
  /** `app.isPackaged`. A dev run never checks for updates. */
  packaged: boolean;
  setTimer: (fn: () => void, ms: number) => { stop: () => void };
  log: (line: string) => void;
  /** Default: the mode baked in at build time (manual in dev and tests). */
  mode?: UpdateMode;
  /** Manual mode: the app's own version. */
  currentVersion?: string;
  /** Manual mode: newest published version (rejects on any failure). */
  fetchLatest?: () => Promise<string>;
  intervalMs?: number;
  /** False while a sync batch is mid-upload. Default: always true. */
  canRestart?: () => boolean;
}

export interface UpdaterHandle {
  stop: () => void;
  getState: () => UpdateState;
  onState: (fn: (s: UpdateState) => void) => void;
  checkNow: () => void;
  installNow: () => InstallResult;
}

const SIX_HOURS = 6 * 60 * 60 * 1000;

/**
 * Updates come from our own signed releases only. The signature and publisher check is set in
 * electron-builder.yml (electron-updater refuses an update that fails it; that shows as the error state).
 * This file only schedules the check and tracks its state; it has no Tally code and sends nothing to Tally.
 */
export function startUpdater(o: UpdaterOptions): UpdaterHandle {
  const u = o.updater;
  const listeners: ((s: UpdateState) => void)[] = [];
  let state: UpdateState = o.packaged ? { kind: "idle" } : { kind: "idle", note: "Updates are off in dev builds." };
  const apply = (e: UpdateEvent): void => {
    state = reduceUpdate(state, e);
    for (const l of listeners) l(state);
  };
  const handle = (stop: () => void, check: () => void): UpdaterHandle => ({
    stop,
    getState: () => state,
    onState: (fn) => void listeners.push(fn),
    checkNow: () => {
      if (state.kind === "checking" || state.kind === "downloading") return;
      check();
    },
    installNow: () => {
      if (state.kind !== "ready") return "not-ready";
      if (!(o.canRestart?.() ?? true)) return "busy";
      u.quitAndInstall();
      return "started";
    },
  });
  if (!o.packaged) return handle(() => {}, () => {});

  if ((o.mode ?? getUpdateMode()) === "manual") {
    // Manual mode (D48): unsigned builds cannot be installed by electron-updater (signature check stays on),
    // so this only finds out that a newer release exists. The user downloads and installs it by hand.
    let stopped = false;
    const fetchLatest = o.fetchLatest;
    const current = o.currentVersion ?? "";
    const manualCheck = (): void => {
      if (fetchLatest === undefined) return;
      apply({ type: "checking" });
      fetchLatest().then(
        (latest) => {
          if (stopped) return;
          try {
            apply(isNewer(latest, current) ? { type: "newer", version: latest.replace(/^v/, "") } : { type: "none" });
          } catch {
            apply({ type: "error" });
          }
        },
        () => {
          if (stopped) return;
          o.log("update check failed");
          apply({ type: "error" });
        },
      );
    };
    manualCheck();
    const mt = o.setTimer(() => handle(() => {}, manualCheck).checkNow(), o.intervalMs ?? SIX_HOURS);
    return handle(() => {
      stopped = true;
      mt.stop();
    }, manualCheck);
  }

  u.allowDowngrade = false;
  u.allowPrerelease = false;
  u.autoDownload = true;
  u.autoInstallOnAppQuit = true;
  u.on("checking-for-update", () => apply({ type: "checking" }));
  u.on("update-available", () => apply({ type: "available" }));
  u.on("update-not-available", () => apply({ type: "none" }));
  u.on("download-progress", (p) => apply({ type: "progress", percent: p.percent ?? 0 }));
  u.on("update-downloaded", (i) => apply({ type: "downloaded", version: i.version ?? "" }));
  // The raw message can carry a URL or header text, so it is neither logged nor shown.
  u.on("error", () => {
    o.log("update error (update not installed)");
    apply({ type: "error" });
  });
  const check = (): void => {
    u.checkForUpdates().catch(() => {
      o.log("update check failed");
      apply({ type: "error" });
    });
  };
  check();
  const timer = o.setTimer(() => handle(() => {}, check).checkNow(), o.intervalMs ?? SIX_HOURS);
  return handle(() => timer.stop(), check);
}
