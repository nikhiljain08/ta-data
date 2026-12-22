import Database from "better-sqlite3-multiple-ciphers";
import { keyPragma } from "../dbkey";

/**
 * The query layer's own connection. Three independent locks keep it from ever writing:
 * the file is opened read-only (SQLite refuses every write at the VFS level), `query_only` is on,
 * and `fileMustExist` means it can never create a database. The writer (LocalStore) migrates the file first.
 */
export function openReadOnlyDb(path: string, keyHex: string): Database.Database {
  const pragma = keyPragma(keyHex);
  let db: Database.Database;
  try {
    db = new Database(path, { readonly: true, fileMustExist: true });
  } catch {
    throw new Error("cannot open the local database for reading: the file is missing or locked");
  }
  try {
    db.pragma(pragma);
    // The first read is what fails on a wrong key or a damaged file.
    db.prepare("SELECT count(*) FROM sqlite_master").get();
    db.pragma("query_only = ON");
    db.pragma("busy_timeout = 5000");
    // The default 2 MB page cache thrashes when a list scans 100,000 vouchers; 64 MB is memory only, never a write.
    db.pragma("cache_size = -65536");
  } catch {
    db.close();
    throw new Error("cannot open the local database for reading: the key does not match or the file is damaged");
  }
  return db;
}

/** Statement cache over the read-only handle. Not exported from the package index: callers get typed methods only. */
export class Sql {
  readonly #db: Database.Database;
  readonly #stmts = new Map<string, Database.Statement>();

  constructor(db: Database.Database) {
    this.#db = db;
  }

  all<T>(sql: string, params: Record<string, unknown> = {}): T[] {
    return this.#stmt(sql).all(params) as T[];
  }

  get<T>(sql: string, params: Record<string, unknown> = {}): T | undefined {
    return this.#stmt(sql).get(params) as T | undefined;
  }

  version(): number {
    return this.#db.pragma("user_version", { simple: true }) as number;
  }

  close(): void {
    this.#stmts.clear();
    this.#db.close();
  }

  #stmt(sql: string): Database.Statement {
    let s = this.#stmts.get(sql);
    if (s === undefined) {
      s = this.#db.prepare(sql);
      // A statement that could change anything never runs, whatever text reaches here.
      if (!s.reader || !s.readonly) throw new Error("the query layer only runs reads");
      this.#stmts.set(sql, s);
    }
    return s;
  }
}
