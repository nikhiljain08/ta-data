/** The part of electron-updater's `autoUpdater` this file uses, so it can be tested without Electron. */
export interface UpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowDowngrade: boolean;
  allowPrerelease: boolean;
  on(event: "error", fn: (e: Error) => void): unknown;
  checkForUpdates(): Promise<unknown>;
}

export interface UpdaterOptions {
  updater: UpdaterLike;
  /** `app.isPackaged`. A dev run never checks for updates. */
  packaged: boolean;
  setTimer: (fn: () => void, ms: number) => { stop: () => void };
  log: (line: string) => void;
  intervalMs?: number;
}

const SIX_HOURS = 6 * 60 * 60 * 1000;

/**
 * Updates come from our own signed releases only. The signature and publisher check is set in
 * electron-builder.yml (electron-updater refuses an update that fails it).
 * This file only schedules the check; it has no Tally code and sends nothing to Tally.
 */
export function startUpdater(o: UpdaterOptions): { stop: () => void } | null {
  if (!o.packaged) return null;
  const u = o.updater;
  u.allowDowngrade = false;
  u.allowPrerelease = false;
  u.autoDownload = true;
  u.autoInstallOnAppQuit = true;
  // The raw message can carry a URL or header text, so it is not logged.
  u.on("error", () => o.log("update error (update not installed)"));
  const check = (): void => {
    u.checkForUpdates().catch(() => o.log("update check failed"));
  };
  check();
  const timer = o.setTimer(check, o.intervalMs ?? SIX_HOURS);
  return { stop: () => timer.stop() };
}
