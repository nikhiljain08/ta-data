import type Database from "better-sqlite3-multiple-ciphers";

export interface Migration {
  version: number;
  sql: string;
  /** The migration replaces a table that others point to. Links are then not enforced while it runs (or dropping the old table would delete all child rows) but checked before it is kept. */
  rebuild?: true;
}

/**
 * Applies the migrations newer than PRAGMA user_version, each in its own transaction.
 * user_version is part of the transaction, so a failed migration leaves nothing behind.
 * A database from a newer app is refused: opening it could corrupt data this version does not know.
 */
export function migrate(db: Database.Database, migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error("migrations must be numbered 1, 2, 3 in order");
  });
  const current = db.pragma("user_version", { simple: true }) as number;
  const latest = migrations.length;
  if (current > latest) throw new Error(`database was written by a newer version of the app (schema ${current}, this app knows ${latest})`);
  for (const m of migrations.slice(current)) {
    // Only possible outside a transaction.
    const enforced = db.pragma("foreign_keys", { simple: true }) === 1;
    if (m.rebuild) db.pragma("foreign_keys = OFF");
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      if (m.rebuild && (db.pragma("foreign_key_check") as unknown[]).length > 0) throw new Error("rows would lose their parent");
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw new Error(`migration ${m.version} failed: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally {
      if (m.rebuild && enforced) db.pragma("foreign_keys = ON");
    }
  }
}
