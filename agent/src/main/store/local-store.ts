import { copyFileSync } from "node:fs";
import Database from "better-sqlite3-multiple-ciphers";
import { keyPragma } from "../dbkey";
import { ENTITY_SPECS, type ChildSpec, type EntityName, type EntitySpec, type FieldSpec } from "../../tally/entities";
import { MAX_CHILDREN, type Json } from "../../tally/parse";
import type { StockClosing } from "../../tally/balances";
import type { SyncPart, VoucherList } from "../../sync/runner";
import type { Batch, BalanceRefresh } from "../../sync/runner";
import { migrate, type Migration } from "./migrate";
import { MIGRATIONS } from "./migrations";
import { toScaled } from "./money";

/** Same cap the cloud contract had: a batch is never a bulk load. */
export const MAX_BATCH_RECORDS = 1000;
const MAX_ERROR_CHARS = 300;

type Sql = string | number | null;
type Rec = { [k: string]: Json };

// Where each child list goes: its table and the column that points at the parent row.
const CHILD_TABLES: Readonly<Record<string, { table: string; fk: string }>> = {
  ledger_entries: { table: "voucher_ledger_entries", fk: "voucher_id" },
  inventory_entries: { table: "voucher_inventory_entries", fk: "voucher_id" },
  gst_details: { table: "gst_details", fk: "voucher_id" },
  items: { table: "purchase_order_items", fk: "purchase_order_id" },
};
// Fields whose default is true (v2 migration 0003): a missing value must not read as "off".
const DEFAULT_TRUE = new Set(["voucher_types.is_active", "units.is_simple_unit"]);
const COMPANY_TEXT = ["books_from", "starting_from", "ending_at", "country", "state", "gstin"] as const;

const quote = (id: string): string => `"${id}"`;

export interface OpenOptions {
  path: string;
  /** 64 hex chars (32 bytes). The caller gets it from loadOrCreateDbKey. */
  keyHex: string;
  /** Tests only: a longer list stands in for a newer app. */
  migrations?: readonly Migration[];
}

export function openStore(o: OpenOptions): LocalStore {
  const pragma = keyPragma(o.keyHex);
  const db = new Database(o.path);
  try {
    db.pragma(pragma);
    // The first read is what fails on a wrong key, a missing key or a damaged file.
    db.pragma("journal_mode = WAL");
    db.prepare("SELECT count(*) FROM sqlite_master").get();
  } catch {
    db.close();
    throw new Error("cannot open the local database: the key does not match or the file is damaged");
  }
  try {
    db.pragma("synchronous = NORMAL");
    db.pragma("foreign_keys = ON");
    db.pragma("busy_timeout = 5000");
    migrate(db, o.migrations ?? MIGRATIONS);
  } catch (e) {
    db.close();
    throw e;
  }
  return new LocalStore(db);
}

export class LocalStore {
  private readonly stmts = new Map<string, Database.Statement>();
  private readonly write: (b: Batch, companyId: number) => { upserted: number; checkpoint: number };

  constructor(private readonly db: Database.Database) {
    this.write = db.transaction((b: Batch, companyId: number) => this.writeInTransaction(b, companyId)).immediate;
  }

  schemaVersion(): number {
    return this.db.pragma("user_version", { simple: true }) as number;
  }

  /** Keeps the newest name; guid is the key. Called when Tally reports its open companies. */
  upsertCompany(c: { guid: string; name: string; booksFrom: string }): void {
    this.stmt(
      `INSERT INTO companies (guid, name, books_from) VALUES (?, ?, ?)
       ON CONFLICT (guid) DO UPDATE SET name = excluded.name, books_from = excluded.books_from, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    ).run(c.guid, c.name, c.booksFrom);
  }

  /** A company setting, not Tally data: the roll-up never adds two currencies. */
  setCompanyCurrency(companyGuid: string, currency: string): void {
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error("currency must be 3 upper-case letters");
    const r = this.stmt("UPDATE companies SET currency = ? WHERE guid = ?").run(currency, companyGuid);
    if (r.changes === 0) throw new Error("unknown company");
  }

  checkpoint(companyGuid: string, entity: EntityName): number {
    const row = this.stmt(
      "SELECT last_alter_id AS n FROM sync_checkpoints WHERE entity = ? AND company_id = (SELECT id FROM companies WHERE guid = ?)",
    ).get(entity, companyGuid) as { n: number } | undefined;
    return row?.n ?? 0;
  }

  /**
   * One batch is one transaction: all of it lands with its checkpoint and sync_runs row, or none of it does.
   * Safe to repeat: rows are keyed by their natural key and children are replaced.
   */
  writeBatch(b: Batch): { upserted: number; checkpoint: number } {
    if (!Object.hasOwn(ENTITY_SPECS, b.entity)) throw new Error(`unknown entity "${String(b.entity)}"`);
    if (b.records.length > MAX_BATCH_RECORDS) throw new RangeError(`batch has ${b.records.length} records, limit is ${MAX_BATCH_RECORDS}`);
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(b.company_guid) as { id: number } | undefined;
    if (company === undefined) throw new Error("unknown company: it was not reported by Tally yet");
    const started = new Date().toISOString();
    try {
      return this.write(b, company.id);
    } catch (e) {
      this.insertRun(company.id, b.entity, started, 0, "error", errorText(e));
      throw e;
    }
  }

  /** The ledger groups that hold ledgers of this company, for the balance refresh. */
  ledgerGroups(companyGuid: string): string[] {
    return (this.stmt("SELECT DISTINCT parent FROM ledgers WHERE parent <> '' AND company_id = (SELECT id FROM companies WHERE guid = ?)").all(companyGuid) as { parent: string }[]).map((r) => r.parent);
  }

  /** The groups of the named ledgers, for refreshing only what vouchers touched. */
  groupsOf(companyGuid: string, names: string[]): string[] {
    const out = new Set<string>();
    const q = this.stmt("SELECT parent FROM ledgers WHERE name = ? AND parent <> '' AND company_id = (SELECT id FROM companies WHERE guid = ?)");
    for (const n of names) {
      const r = q.get(n, companyGuid) as { parent: string } | undefined;
      if (r !== undefined) out.add(r.parent);
    }
    return [...out];
  }

  /**
   * Updates only the balance columns of rows that already exist, in one transaction. Stock Tally does not list is zero.
   * A Stock Summary reply (even an empty one) also stamps companies.stock_synced_at; a skipped stock (null) or a rollback does not.
   * Nothing else about a ledger or item changes, and no checkpoint moves.
   */
  applyBalances(companyGuid: string, data: BalanceRefresh): void {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    if (company === undefined) throw new Error("unknown company");
    const upLedger = this.stmt("UPDATE ledgers SET opening_balance = ?, closing_balance = ? WHERE company_id = ? AND name = ? AND parent = ?");
    const upStock = this.stmt("UPDATE stock_items SET closing_balance = ?, closing_value = ?, closing_rate = ? WHERE company_id = ? AND name = ?");
    const zeroStock = this.stmt("UPDATE stock_items SET closing_balance = 0, closing_value = 0, closing_rate = 0 WHERE company_id = ? AND name = ?");
    this.db.exec("BEGIN");
    try {
      const zero = this.stmt("UPDATE ledgers SET opening_balance = 0, closing_balance = 0 WHERE company_id = ? AND parent = ?");
      for (const g of data.groups) zero.run(company.id, g);
      for (const [key, v] of data.ledgers) {
        const [group, name] = key.split("\u0000") as [string, string];
        upLedger.run(toScaled(v.opening), toScaled(v.closing), company.id, name, group);
      }
      const names = data.stock === null ? [] : (this.stmt("SELECT name FROM stock_items WHERE company_id = ?").all(company.id) as { name: string }[]);
      if (data.stock !== null) this.stmt("UPDATE companies SET stock_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(company.id);
      for (const { name } of names) {
        const s = data.stock?.get(name);
        if (s === undefined) zeroStock.run(company.id, name);
        else upStock.run(toScaled(s.quantity), toScaled(s.value), toScaled(s.rate), company.id, name);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  /** For a window that failed before any batch reached the store (Tally down, timeout). */
  recordFailure(companyGuid: string, entity: SyncPart, message: string): void {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    if (company === undefined) return;
    this.insertRun(company.id, entity, new Date().toISOString(), 0, "error", message.slice(0, MAX_ERROR_CHARS));
  }

  /**
   * Keeps the newest `keepPerEntity` runs of each (company, entity) and always the newest ok run,
   * which sync health reads. Returns how many rows went.
   */
  pruneSyncRuns(keepPerEntity = 50): number {
    if (!Number.isInteger(keepPerEntity) || keepPerEntity < 1) throw new RangeError("keepPerEntity must be a positive integer");
    return this.db
      .prepare(
        `DELETE FROM sync_runs
         WHERE id NOT IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY company_id, entity ORDER BY id DESC) AS rn FROM sync_runs) WHERE rn <= ?)
           AND id NOT IN (SELECT MAX(id) FROM sync_runs WHERE status = 'ok' GROUP BY company_id, entity)`,
      )
      .run(keepPerEntity).changes;
  }

  /**
   * Copies the encrypted database file to `dest`. The write-ahead log is folded in first and every write
   * in this process is synchronous, so nothing can land between the checkpoint and the copy.
   * The copy is still encrypted with the same key.
   */
  snapshotTo(dest: string): void {
    this.db.pragma("wal_checkpoint(TRUNCATE)");
    copyFileSync(this.db.name, dest);
  }

  /**
   * A window was read to its end. With nothing new in Tally no batch is written, so this is the only sign that the read worked:
   * without it an old failure would stay on the website, and the last-synced time would stand still, until a record changes.
   */
  recordChecked(companyGuid: string, entity: SyncPart): void {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    if (company === undefined) return;
    if (entity === "balances") this.stmt("INSERT OR IGNORE INTO sync_checkpoints (company_id, entity, last_alter_id) VALUES (?, ?, 0)").run(company.id, entity);
    this.stmt("UPDATE sync_checkpoints SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE company_id = ? AND entity = ?").run(company.id, entity);
    const last = this.stmt("SELECT status FROM sync_runs WHERE company_id = ? AND entity = ? ORDER BY id DESC LIMIT 1").get(company.id, entity) as { status: string } | undefined;
    if (last?.status === "error") this.insertRun(company.id, entity, new Date().toISOString(), 0, "ok", null);
  }

  /** Records that were sent but could not be read, by natural key ("" when even that is missing). */
  recordSkipped(companyGuid: string, entity: EntityName, keys: readonly string[]): void {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    if (company === undefined) return;
    const ins = this.stmt("INSERT OR IGNORE INTO skipped_records (company_id, entity, record_key) VALUES (?, ?, ?)");
    for (const k of keys) ins.run(company.id, entity, k);
  }

  /** The ledgers these stored vouchers name, and whether any moves stock: what changes in Tally when they are changed or deleted. */
  voucherTouches(companyGuid: string, guids: readonly string[]): { ledgers: string[]; stock: boolean } {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    const ledgers = new Set<string>();
    let stock = false;
    if (company === undefined) return { ledgers: [], stock };
    const names = this.stmt(
      `SELECT v.party_ledger AS n FROM vouchers v WHERE v.company_id = @c AND v.guid = @g AND v.party_ledger <> ''
       UNION SELECT e.ledger_name FROM vouchers v JOIN voucher_ledger_entries e ON e.voucher_id = v.id WHERE v.company_id = @c AND v.guid = @g`,
    );
    const lines = this.stmt("SELECT 1 FROM vouchers v JOIN voucher_inventory_entries e ON e.voucher_id = v.id WHERE v.company_id = ? AND v.guid = ? LIMIT 1");
    for (const g of guids) {
      if (g === "") continue;
      for (const r of names.all({ c: company.id, g }) as { n: string }[]) ledgers.add(r.n);
      stock ||= lines.get(company.id, g) !== undefined;
    }
    return { ledgers: [...ledgers], stock };
  }

  /**
   * `lost`: the AlterIDs of listed vouchers, of any day, that are not stored.
   * `missing`: stored vouchers and orders, dated in the days Tally answered for, that are not in its list (D86). Other days are left alone.
   */
  missingVouchers(companyGuid: string, list: VoucherList): { missing: string[]; judged: number; lost: number[] } {
    if (list.span === null) return { missing: [], judged: 0, lost: [] };
    const rows = this.stmt(
      `SELECT v.guid AS guid FROM vouchers v JOIN companies c ON c.id = v.company_id WHERE c.guid = @c AND v.guid <> '' AND v.date BETWEEN @from AND @to
       UNION SELECT p.guid FROM purchase_orders p JOIN companies c ON c.id = p.company_id WHERE c.guid = @c AND p.guid <> '' AND p.date BETWEEN @from AND @to`,
    ).all({ c: companyGuid, from: list.span.from, to: list.span.to }) as { guid: string }[];
    const ours = new Set((this.stmt("SELECT v.guid AS guid FROM vouchers v JOIN companies c ON c.id = v.company_id WHERE c.guid = ?").all(companyGuid) as { guid: string }[]).map((r) => r.guid));
    const lost = [...list.guids].filter(([g]) => !ours.has(g)).map(([, alter]) => alter);
    return { missing: rows.filter((r) => !list.guids.has(r.guid)).map((r) => r.guid), judged: rows.length, lost };
  }

  /** Removes vouchers that were deleted in Tally from this copy, all or none, and notes how many in the sync history. */
  removeVouchers(companyGuid: string, guids: readonly string[]): void {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    if (company === undefined) throw new Error("unknown company");
    this.db.transaction(() => {
      const started = new Date().toISOString();
      for (const g of guids) {
        if (g === "") continue;
        for (const t of ["vouchers", "purchase_orders"] as const) {
          for (const r of this.stmt(`SELECT id FROM ${t} WHERE company_id = ? AND guid = ?`).all(company.id, g) as { id: number }[]) this.deleteRow(t, r.id);
        }
      }
      this.insertRun(company.id, "deleted_vouchers", started, guids.length, "ok", null);
    })();
  }

  /** Has Tally's Stock Summary ever been read for this company? */
  stockSynced(companyGuid: string): boolean {
    return this.stmt("SELECT 1 FROM companies WHERE guid = ? AND stock_synced_at IS NOT NULL").get(companyGuid) !== undefined;
  }

  /** A company without stock items has no stock to value, so its past values are never asked for. */
  hasStockItems(companyGuid: string): boolean {
    return this.stmt("SELECT 1 FROM stock_items WHERE company_id = (SELECT id FROM companies WHERE guid = ?) LIMIT 1").get(companyGuid) !== undefined;
  }

  /** The days whose stock value is stored and still right (D85). */
  stockValueDates(companyGuid: string): string[] {
    return (this.stmt("SELECT date FROM stock_values WHERE stale = 0 AND company_id = (SELECT id FROM companies WHERE guid = ?)").all(companyGuid) as { date: string }[]).map((r) => r.date);
  }

  /**
   * Stores the stock value at the end of `date` from Tally's Stock Summary for that day. The report also lists stock groups, whose value
   * is the sum of their items, so only rows named like a stock item count: the same rule as the Dashboard's stock value.
   * A changed opening value (the oldest date) changes every later one, so those are marked to be read again.
   */
  saveStockValue(companyGuid: string, date: string, stock: ReadonlyMap<string, StockClosing>): void {
    const company = this.stmt("SELECT id FROM companies WHERE guid = ?").get(companyGuid) as { id: number } | undefined;
    if (company === undefined) throw new Error("unknown company");
    let value = 0n;
    for (const { name } of this.stmt("SELECT name FROM stock_items WHERE company_id = ?").all(company.id) as { name: string }[]) {
      const s = stock.get(name);
      if (s !== undefined) value += BigInt(toScaled(s.value));
    }
    this.db.transaction(() => {
      const old = this.stmt("SELECT CAST(value AS TEXT) AS v FROM stock_values WHERE company_id = ? AND date = ? AND date = (SELECT min(date) FROM stock_values WHERE company_id = ?)").get(company.id, date, company.id) as { v: string } | undefined;
      if (old !== undefined && old.v !== String(value)) this.stmt("UPDATE stock_values SET stale = 1 WHERE company_id = ?").run(company.id);
      this.stmt(
        `INSERT INTO stock_values (company_id, date, value) VALUES (?, ?, ?)
         ON CONFLICT (company_id, date) DO UPDATE SET value = excluded.value, stale = 0, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      ).run(company.id, date, value);
    })();
  }

  /** Read-only helper for tests and the query layer: anything that is not a plain read is refused. */
  selectAll(sql: string, ...params: Sql[]): unknown[] {
    const s = this.db.prepare(sql);
    if (!s.reader || !s.readonly) throw new Error("selectAll only runs reads");
    return s.all(...params);
  }

  close(): void {
    this.stmts.clear();
    this.db.close();
  }

  // ---- internals ----

  private writeInTransaction(b: Batch, companyId: number): { upserted: number; checkpoint: number } {
    const started = new Date().toISOString();
    let n = 0;
    if (b.entity === "companies") n = this.updateCompany(b, companyId);
    else {
      const spec = ENTITY_SPECS[b.entity];
      const bad = new Set((this.stmt("SELECT record_key AS k FROM skipped_records WHERE company_id = ? AND entity = ?").all(companyId, b.entity) as { k: string }[]).map((x) => x.k));
      b.records.forEach((r, i) => {
        try {
          this.upsertRecord(spec, companyId, r);
          const key = spec.key.map((k) => r[k]).join("/");
          if (bad.has(key)) this.stmt("DELETE FROM skipped_records WHERE company_id = ? AND entity = ? AND record_key = ?").run(companyId, b.entity, key);
        } catch (e) {
          throw new Error(`record ${i + 1}: ${e instanceof Error ? e.message : "invalid"}`);
        }
        n++;
      });
    }
    this.stmt(
      `INSERT INTO sync_checkpoints (company_id, entity, last_alter_id) VALUES (?, ?, ?)
       ON CONFLICT (company_id, entity) DO UPDATE SET last_alter_id = max(last_alter_id, excluded.last_alter_id), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    ).run(companyId, b.entity, Math.max(0, Math.trunc(b.max_alter_id)));
    this.insertRun(companyId, b.entity, started, n, "ok", null);
    return { upserted: n, checkpoint: this.checkpoint(b.company_guid, b.entity) };
  }

  private updateCompany(b: Batch, companyId: number): number {
    const r = b.records[0];
    if (r === undefined) return 0;
    const text = COMPANY_TEXT.map((k) => {
      const v = r[k];
      if (v === undefined || v === null) return null;
      if (typeof v !== "string") throw new Error(`${k} must be text`);
      return v;
    });
    const alter = r["alter_id"] === undefined || r["alter_id"] === null ? null : intField("alter_id", r["alter_id"]);
    this.stmt(
      `UPDATE companies SET ${COMPANY_TEXT.map((k) => `${k} = coalesce(?, ${k})`).join(", ")}, alter_id = coalesce(?, alter_id),
       synced_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
    ).run(...text, alter, companyId);
    return 1;
  }

  private upsertRecord(spec: EntitySpec, companyId: number, r: Rec): void {
    const table = spec.name;
    const values = spec.fields.map((f) => fieldValue(table, f, r[f.out]));
    for (const k of spec.key) {
      const i = spec.fields.findIndex((f) => f.out === k);
      if (values[i] === "") throw new Error(`${k} is required`);
    }
    const cols = spec.fields.map((f) => quote(f.out));
    // A voucher is its GUID: its number can change, and numbers start again every year (D87). Without a GUID the number and type have to do.
    const dated = table === "vouchers" || table === "purchase_orders";
    const byGuid = dated && typeof r["guid"] === "string" && r["guid"] !== "";
    const keyCols = byGuid ? [quote("guid")] : spec.key.map(quote);
    const where = !dated ? "" : byGuid ? " WHERE guid <> ''" : " WHERE guid = ''";
    const sets = cols.filter((c) => !keyCols.includes(c)).map((c) => `${c} = excluded.${c}`);
    const sql = `INSERT INTO ${quote(table)} (company_id, ${cols.join(", ")}) VALUES (${["?", ...cols.map(() => "?")].join(", ")})
      ON CONFLICT (company_id, ${keyCols.join(", ")})${where} DO UPDATE SET ${sets.join(", ")}, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      RETURNING id`;
    const row = this.stmt(sql).get(companyId, ...values) as { id: number };
    for (const c of spec.children) this.replaceChildren(c, companyId, row.id, r[c.key]);
  }

  /** Stock lines go first: their trigger needs the voucher's date to know which stock values are no longer right (D85). */
  private deleteRow(table: "vouchers" | "purchase_orders", id: number): void {
    if (table === "vouchers") this.stmt("DELETE FROM voucher_inventory_entries WHERE voucher_id = ?").run(id);
    this.stmt(`DELETE FROM ${table} WHERE id = ?`).run(id);
  }

  /** Children are replaced as a set. An omitted list clears them, like the cloud contract. */
  private replaceChildren(c: ChildSpec, companyId: number, parentId: number, raw: Json | undefined): void {
    const t = CHILD_TABLES[c.key];
    if (t === undefined) throw new Error(`no table for ${c.key}`);
    this.stmt(`DELETE FROM ${quote(t.table)} WHERE ${t.fk} = ?`).run(parentId);
    if (raw === undefined || raw === null) return;
    if (!Array.isArray(raw)) throw new Error(`${c.key} must be a list`);
    if (raw.length > MAX_CHILDREN) throw new Error(`${c.key} has more than ${MAX_CHILDREN} rows`);
    const cols = c.fields.map((f) => quote(f.out));
    const ins = this.stmt(`INSERT INTO ${quote(t.table)} (company_id, ${t.fk}, ${cols.join(", ")}) VALUES (${["?", "?", ...cols.map(() => "?")].join(", ")})`);
    for (const item of raw) {
      if (item === null || typeof item !== "object" || Array.isArray(item)) throw new Error(`${c.key} entries must be objects`);
      const values = c.fields.map((f) => fieldValue(t.table, f, item[f.out]));
      if (c.required !== null && values[c.fields.findIndex((f) => f.out === c.required)] === "") throw new Error(`${c.required} is required in ${c.key}`);
      ins.run(companyId, parentId, ...values);
    }
  }

  private insertRun(companyId: number, entity: string, started: string, records: number, status: "ok" | "error", error: string | null): void {
    this.stmt("INSERT INTO sync_runs (company_id, entity, started_at, finished_at, records, status, error) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      companyId, entity, started, new Date().toISOString(), records, status, error,
    );
  }

  private stmt(sql: string): Database.Statement {
    let s = this.stmts.get(sql);
    if (s === undefined) {
      s = this.db.prepare(sql);
      this.stmts.set(sql, s);
    }
    return s;
  }
}

function intField(name: string, v: Json): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw new Error(`${name} must be a whole number`);
  return v;
}

/** One record field as a SQL value. Missing and null both mean "unknown" and take the column default. */
function fieldValue(table: string, f: FieldSpec, v: Json | undefined): Sql {
  const unknown = v === undefined || v === null;
  switch (f.kind) {
    case "text":
    case "date":
      if (unknown) return "";
      if (typeof v !== "string") throw new Error(`${f.out} must be text`);
      return v;
    case "bool":
      if (unknown) return DEFAULT_TRUE.has(`${table}.${f.out}`) ? 1 : 0;
      if (typeof v !== "boolean") throw new Error(`${f.out} must be true or false`);
      return v ? 1 : 0;
    case "int":
      return unknown ? 0 : intField(f.out, v);
    case "amount":
    case "rate":
      if (unknown) return 0;
      try {
        return toScaled(v);
      } catch (e) {
        throw new Error(`${f.out}: ${e instanceof Error ? e.message : "bad amount"}`);
      }
    case "list":
      if (unknown) return "[]";
      if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new Error(`${f.out} must be a list of text`);
      return JSON.stringify(v);
  }
}

function errorText(e: unknown): string {
  return (e instanceof Error ? e.message : "write failed").slice(0, MAX_ERROR_CHARS);
}
