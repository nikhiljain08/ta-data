/** The small parts of Electron's `app` and Node's `os` that startup needs, so this can be tested without Electron. */
export interface AppLike {
  requestSingleInstanceLock(): boolean;
  quit(): void;
}
export interface OsLike {
  setPriority(pid: number, priority: number): void;
  constants: { priority: { PRIORITY_BELOW_NORMAL: number } };
}

/**
 * A second copy of the app would double the load on Tally, so it quits at once
 * without creating a Controller. Returns whether this copy should go on.
 */
export function boot(o: { app: AppLike; os: OsLike; pid: number; start: () => void }): boolean {
  if (!o.app.requestSingleInstanceLock()) {
    o.app.quit();
    return false;
  }
  try {
    o.os.setPriority(o.pid, o.os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // Lower priority is a courtesy to Tally; failing to set it must not stop syncing.
  }
  o.start();
  return true;
}
