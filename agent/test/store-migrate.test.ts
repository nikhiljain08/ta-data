import Database from "better-sqlite3-multiple-ciphers";
import { describe, expect, it } from "vitest";
import { migrate } from "../src/main/store/migrate";
import { MIGRATIONS } from "../src/main/store/migrations";

const version = (db: Database.Database): number => db.pragma("user_version", { simple: true }) as number;
const tables = (db: Database.Database): string[] =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((r) => r.name);

describe("real migrations", () => {
  it("the voucher flags index exists (the list totals need it to stay fast at 100,000 vouchers)", () => {
    const db = new Database(":memory:");
    migrate(db, MIGRATIONS);
    const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='vouchers_flags_idx'").get() as { sql: string } | undefined;
    expect(idx?.sql).toContain("(company_id, is_cancelled, is_optional)");
    const plan = (db.prepare("EXPLAIN QUERY PLAN SELECT count(*) FROM vouchers x WHERE x.company_id = 1 AND x.is_cancelled = 0 AND x.is_optional = 0").all() as { detail: string }[]).map((r) => r.detail).join(" ");
    expect(plan).toContain("COVERING INDEX vouchers_flags_idx");
  });
});

describe("stock summary flag migration", () => {
  it("a company whose stock was already filled before the update counts as read; one with only zeros does not", () => {
    const db = new Database(":memory:");
    migrate(db, MIGRATIONS.slice(0, 4));
    db.exec(`INSERT INTO companies (id, guid, name, books_from) VALUES (1, 'a', 'Filled', '20240401'), (2, 'b', 'Zeros', '20240401');
      INSERT INTO stock_items (company_id, name, closing_value, synced_at) VALUES (1, 'Pipe', 5, '2026-12-01T00:00:00.000Z'), (1, 'Bolt', 0, '2026-12-02T00:00:00.000Z'), (2, 'Nut', 0, '2026-12-02T00:00:00.000Z')`);
    migrate(db, MIGRATIONS);
    expect(db.prepare("SELECT name, stock_synced_at AS t FROM companies ORDER BY id").all()).toEqual([{ name: "Filled", t: "2026-12-01T00:00:00.000Z" }, { name: "Zeros", t: null }]);
  });
  it("adds a nullable stock_synced_at to companies, null for existing companies, without touching rows", () => {
    const db = new Database(":memory:");
    migrate(db, MIGRATIONS.slice(0, 4));
    db.prepare("INSERT INTO companies (guid, name, books_from) VALUES ('g', 'Old Co', '20240401')").run();
    migrate(db, MIGRATIONS);
    const cols = db.prepare("PRAGMA table_info(companies)").all() as { name: string; notnull: number }[];
    expect(cols.find((c) => c.name === "stock_synced_at")).toMatchObject({ notnull: 0 });
    expect(db.prepare("SELECT name, stock_synced_at FROM companies").get()).toEqual({ name: "Old Co", stock_synced_at: null });
  });
});

describe("migrate", () => {
  it("runs every migration on an empty database and records the version in user_version", () => {
    const db = new Database(":memory:");
    migrate(db, [
      { version: 1, sql: "CREATE TABLE a (x INTEGER)" },
      { version: 2, sql: "CREATE TABLE b (y INTEGER)" },
    ]);
    expect(version(db)).toBe(2);
    expect(tables(db)).toEqual(["a", "b"]);
  });

  it("only runs the migrations that are newer than the database", () => {
    const db = new Database(":memory:");
    const m1 = { version: 1, sql: "CREATE TABLE a (x INTEGER)" };
    migrate(db, [m1]);
    migrate(db, [m1, { version: 2, sql: "ALTER TABLE a ADD COLUMN z TEXT" }]);
    expect(version(db)).toBe(2);
    // running again does nothing (a repeat of CREATE TABLE would throw)
    migrate(db, [m1, { version: 2, sql: "ALTER TABLE a ADD COLUMN z TEXT" }]);
    expect(version(db)).toBe(2);
  });

  it("rolls a failing migration back completely and keeps the old version", () => {
    const db = new Database(":memory:");
    migrate(db, [{ version: 1, sql: "CREATE TABLE a (x INTEGER)" }]);
    expect(() =>
      migrate(db, [
        { version: 1, sql: "CREATE TABLE a (x INTEGER)" },
        { version: 2, sql: "CREATE TABLE c (q INTEGER); INSERT INTO nope VALUES (1)" },
      ]),
    ).toThrow(/migration 2 failed/);
    expect(version(db)).toBe(1);
    expect(tables(db)).toEqual(["a"]);
  });

  it("refuses a database written by a newer app (no silent downgrade)", () => {
    const db = new Database(":memory:");
    db.pragma("user_version = 9");
    expect(() => migrate(db, [{ version: 1, sql: "CREATE TABLE a (x INTEGER)" }])).toThrow(/newer version/);
    expect(tables(db)).toEqual([]);
  });

  it("rejects a migration list that is not 1, 2, 3 ... in order", () => {
    const db = new Database(":memory:");
    expect(() => migrate(db, [{ version: 2, sql: "SELECT 1" }])).toThrow(/order/);
    expect(() => migrate(db, [{ version: 1, sql: "SELECT 1" }, { version: 1, sql: "SELECT 1" }])).toThrow(/order/);
  });

  it("the real migration list is in order and builds the schema", () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    const db = new Database(":memory:");
    migrate(db, MIGRATIONS);
    expect(tables(db)).toEqual(
      expect.arrayContaining([
        "companies", "ledger_groups", "ledgers", "units", "stock_groups", "godowns", "voucher_types", "stock_items",
        "vouchers", "purchase_orders", "voucher_ledger_entries", "voucher_inventory_entries", "gst_details",
        "purchase_order_items", "sync_checkpoints", "sync_runs",
      ]),
    );
  });
});
