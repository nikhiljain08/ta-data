import { createRequire } from "node:module";
import type { DatabaseSync as Db } from "node:sqlite";
import type { EntityName } from "../tally/entities";
import { windowKey, type Window } from "./planner";

// Vite does not know the node:sqlite builtin yet, so load it at run time.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

/**
 * The checkpoint is this window ledger, not a single number: a window is
 * recorded only after the cloud accepted all of it, so a crash redoes it.
 */
export class SyncStore {
  private readonly db: Db;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS windows (key TEXT PRIMARY KEY, company TEXT NOT NULL, entity TEXT NOT NULL, max_alter_id INTEGER NOT NULL)",
    );
    this.db.exec("CREATE TABLE IF NOT EXISTS initial_done (company TEXT PRIMARY KEY)");
  }

  isDone(w: Window): boolean {
    return this.db.prepare("SELECT 1 FROM windows WHERE key = ?").get(windowKey(w)) !== undefined;
  }

  markDone(w: Window, maxAlterId: number): void {
    this.db
      .prepare("INSERT INTO windows (key, company, entity, max_alter_id) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET max_alter_id = MAX(max_alter_id, excluded.max_alter_id)")
      .run(windowKey(w), w.company, w.entity, maxAlterId);
  }

  /** Steady polls re-run a window that is already recorded, so its record is dropped first. */
  forget(w: Window): void {
    this.db.prepare("DELETE FROM windows WHERE key = ?").run(windowKey(w));
  }

  isInitialDone(company: string): boolean {
    return this.db.prepare("SELECT 1 FROM initial_done WHERE company = ?").get(company) !== undefined;
  }

  setInitialDone(company: string): void {
    this.db.prepare("INSERT OR REPLACE INTO initial_done (company) VALUES (?)").run(company);
  }

  checkpoint(company: string, entity: EntityName): number {
    const row = this.db
      .prepare("SELECT MAX(max_alter_id) AS m FROM windows WHERE company = ? AND entity = ?")
      .get(company, entity) as { m: number | null } | undefined;
    return row?.m ?? 0;
  }

  close(): void {
    this.db.close();
  }
}
