import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { MAX_TRIAL_STARTS, type ComponentStore } from "./store";

/** What a newer agent may change on disk. The sync position belongs to the data: one without the other would skip records. */
const DATA = ["tally.db", "tally.db-wal", "sync.db", "sync.db-wal"];
const SAVED = "before-update";

/** Copies the data aside, whole or not at all. Runs while no agent is open. */
export function saveData(dir: string): void {
  const tmp = join(dir, `${SAVED}.tmp`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  for (const f of DATA) if (existsSync(join(dir, f))) copyFileSync(join(dir, f), join(tmp, f));
  rmSync(join(dir, SAVED), { recursive: true, force: true });
  renameSync(tmp, join(dir, SAVED));
}

/** Puts the copy back. Without a copy the data is left alone. Safe to run again after being cut off. */
export function restoreData(dir: string): void {
  const saved = join(dir, SAVED);
  if (!existsSync(join(saved, "tally.db"))) return;
  for (const f of DATA) {
    rmSync(join(dir, f), { force: true });
    if (existsSync(join(saved, f))) copyFileSync(join(saved, f), join(dir, f));
  }
  for (const f of ["tally.db-shm", "sync.db-shm"]) rmSync(join(dir, f), { force: true });
}

export function dropSavedData(dir: string): void {
  rmSync(join(dir, SAVED), { recursive: true, force: true });
}

/**
 * Which agent to start: a downloaded one that is newer than the installer's, or null for the installer's own.
 * A new agent is on trial until it reports that it works. If it never does, the old version and the old data come back.
 */
export function chooseAgent(o: { store: ComponentStore; shipped: string; dataDir: string; log: (line: string) => void }): string | null {
  const { store, dataDir } = o;
  let trial = store.state().trial;
  let version = store.candidates("agent", o.shipped)[0] ?? null;
  const undo = (why: string): void => {
    o.log(`agent ${trial?.version}: ${why}; going back to the version before`);
    restoreData(dataDir);
    store.rejectTrial();
    dropSavedData(dataDir);
    trial = undefined;
    version = store.candidates("agent", o.shipped)[0] ?? null;
  };
  if (trial !== undefined && trial.starts >= MAX_TRIAL_STARTS) undo("did not start correctly");
  if (trial !== undefined && trial.version !== version) {
    // A newer installer took over, or the folder is gone: there is nothing left to try.
    store.endTrial();
    dropSavedData(dataDir);
    trial = undefined;
  }
  if (trial !== undefined) {
    try {
      if (trial.starts === 0) saveData(dataDir);
      store.countStart();
    } catch {
      dropSavedData(dataDir);
      undo("the data could not be copied first");
    }
  }
  return version;
}
