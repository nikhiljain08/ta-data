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
    this.db.exec("CREATE TABLE IF NOT EXISTS progress (company TEXT NOT NULL, entity TEXT NOT NULL, cursor INTEGER NOT NULL, PRIMARY KEY (company, entity))");
    this.db.exec("CREATE TABLE IF NOT EXISTS initial_done (company TEXT PRIMARY KEY)");
    this.db.exec("CREATE TABLE IF NOT EXISTS balances_done (company TEXT PRIMARY KEY)");
    this.db.exec("CREATE TABLE IF NOT EXISTS refresh_parts (company TEXT NOT NULL, part TEXT NOT NULL, PRIMARY KEY (company, part))");
    this.db.exec("CREATE TABLE IF NOT EXISTS dirty (company TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (company, kind, name))");
    this.db.exec("CREATE TABLE IF NOT EXISTS voucher_list (company TEXT PRIMARY KEY, next_at INTEGER NOT NULL, light INTEGER NOT NULL)");
    this.db.exec("CREATE TABLE IF NOT EXISTS lost_vouchers (company TEXT NOT NULL, alter_id INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (company, alter_id))");
  }

  isDone(w: Window): boolean {
    return this.db.prepare("SELECT 1 FROM windows WHERE key = ?").get(windowKey(w)) !== undefined;
  }

  markDone(w: Window, maxAlterId: number): void {
    this.db
      .prepare("INSERT INTO windows (key, company, entity, max_alter_id) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET max_alter_id = MAX(max_alter_id, excluded.max_alter_id)")
      .run(windowKey(w), w.company, w.entity, maxAlterId);
  }

  /** Everything up to this AlterID is stored. Only for sliced windows, whose records arrive in ascending AlterID order. */
  setCursor(w: Window, cursor: number): void {
    this.db
      .prepare("INSERT INTO progress (company, entity, cursor) VALUES (?, ?, ?) ON CONFLICT(company, entity) DO UPDATE SET cursor = MAX(cursor, excluded.cursor)")
      .run(w.company, w.entity, cursor);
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

  /** Has this company had its first full balance refresh? */
  isRefreshed(company: string): boolean {
    return this.db.prepare("SELECT 1 FROM balances_done WHERE company = ?").get(company) !== undefined;
  }

  markRefreshed(company: string): void {
    this.db.prepare("INSERT OR REPLACE INTO balances_done (company) VALUES (?)").run(company);
  }

  /** Parts (ledger groups, or the stock) of the first refresh that are already stored, so a stop resumes instead of starting over. */
  refreshParts(company: string): Set<string> {
    const rows = this.db.prepare("SELECT part FROM refresh_parts WHERE company = ?").all(company) as { part: string }[];
    return new Set(rows.map((r) => r.part));
  }

  markRefreshParts(company: string, parts: string[]): void {
    const ins = this.db.prepare("INSERT OR IGNORE INTO refresh_parts (company, part) VALUES (?, ?)");
    for (const p of parts) ins.run(company, p);
  }

  clearRefreshParts(company: string): void {
    this.db.prepare("DELETE FROM refresh_parts WHERE company = ?").run(company);
  }

  /** Ledgers named in synced vouchers, and whether any voucher touched stock. Their balances need a fresh read from Tally. */
  markDirty(company: string, ledgers: string[], stock: boolean): void {
    const ins = this.db.prepare("INSERT OR IGNORE INTO dirty (company, kind, name) VALUES (?, ?, ?)");
    for (const n of ledgers) ins.run(company, "ledger", n);
    if (stock) ins.run(company, "stock", "*");
  }

  dirty(company: string): { ledgers: string[]; stock: boolean } {
    const rows = this.db.prepare("SELECT kind, name FROM dirty WHERE company = ?").all(company) as { kind: string; name: string }[];
    return { ledgers: rows.filter((r) => r.kind === "ledger").map((r) => r.name), stock: rows.some((r) => r.kind === "stock") };
  }

  /** Removes only what was read, so vouchers that arrived meanwhile stay marked. */
  clearDirty(company: string, taken: { ledgers: string[]; stock: boolean }): void {
    const del = this.db.prepare("DELETE FROM dirty WHERE company = ? AND kind = ? AND name = ?");
    for (const n of taken.ledgers) del.run(company, "ledger", n);
    if (taken.stock) del.run(company, "stock", "*");
  }

  /** When to look for deleted vouchers again (ms), and whether the last look was light enough to repeat on "Sync now". */
  nextVoucherList(company: string): { at: number; light: boolean } {
    const r = this.db.prepare("SELECT next_at, light FROM voucher_list WHERE company = ?").get(company) as { next_at: number; light: number } | undefined;
    return { at: r?.next_at ?? 0, light: r?.light === 1 };
  }

  setNextVoucherList(company: string, at: number, light: boolean): void {
    this.db.prepare("INSERT OR REPLACE INTO voucher_list (company, next_at, light) VALUES (?, ?, ?)").run(company, at, light ? 1 : 0);
  }

  /** Vouchers Tally has and we do not, to be read again. One that was read before is not taken up twice: it would fail the same way. */
  addLost(company: string, alterIds: readonly number[]): void {
    const ins = this.db.prepare("INSERT OR IGNORE INTO lost_vouchers (company, alter_id) VALUES (?, ?)");
    this.db.exec("BEGIN");
    try {
      for (const a of alterIds) ins.run(company, a);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  lost(company: string, limit: number): number[] {
    return (this.db.prepare("SELECT alter_id AS a FROM lost_vouchers WHERE company = ? AND done = 0 ORDER BY alter_id DESC LIMIT ?").all(company, limit) as { a: number }[]).map((r) => r.a);
  }

  lostDone(company: string, alterIds: readonly number[]): void {
    const up = this.db.prepare("UPDATE lost_vouchers SET done = 1 WHERE company = ? AND alter_id = ?");
    for (const a of alterIds) up.run(company, a);
  }

  checkpoint(company: string, entity: EntityName): number {
    const row = this.db
      .prepare("SELECT MAX(max_alter_id) AS m FROM windows WHERE company = ? AND entity = ?")
      .get(company, entity) as { m: number | null } | undefined;
    const cur = this.db.prepare("SELECT cursor AS c FROM progress WHERE company = ? AND entity = ?").get(company, entity) as { c: number } | undefined;
    return Math.max(row?.m ?? 0, cur?.c ?? 0);
  }

  close(): void {
    this.db.close();
  }
}
