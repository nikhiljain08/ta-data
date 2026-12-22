import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { afterEach, describe, expect, it } from "vitest";
import { MIGRATIONS } from "../src/main/store/migrations";
import { openStore, type LocalStore } from "../src/main/store/local-store";
import { ENTITY_SPECS } from "../src/tally/entities";
import type { Batch } from "../src/sync/runner";

const KEY = "ab".repeat(32);
const OTHER_KEY = "cd".repeat(32);
const opened: LocalStore[] = [];
const dir = () => mkdtempSync(join(tmpdir(), "localstore-"));
function open(path = join(dir(), "tally.db"), key = KEY): LocalStore {
  const s = openStore({ path, keyHex: key });
  opened.push(s);
  return s;
}
afterEach(() => {
  for (const s of opened.splice(0)) s.close();
});

const G = "guid-acme";
const batch = (entity: Batch["entity"], records: Batch["records"], max = 0, guid = G): Batch => ({ company_guid: guid, entity, records, max_alter_id: max });
const ledger = (name: string, extra: Record<string, unknown> = {}) => ({ name, guid: `g-${name}`, alter_id: 5, parent: "Sundry Debtors", ...extra }) as Batch["records"][number];
function acme(s: LocalStore, guid = G, name = "Acme Ltd"): void {
  s.upsertCompany({ guid, name, booksFrom: "20240401" });
}
const count = (s: LocalStore, table: string): number => (s.selectAll(`SELECT count(*) AS n FROM ${table}`)[0] as { n: number }).n;

describe("openStore", () => {
  it("creates the file, applies the migrations and turns on foreign keys", () => {
    const p = join(dir(), "tally.db");
    const s = open(p);
    expect(existsSync(p)).toBe(true);
    expect(s.schemaVersion()).toBe(MIGRATIONS.length);
    expect((s.selectAll("PRAGMA foreign_keys")[0] as { foreign_keys: number }).foreign_keys).toBe(1);
  });

  it("the file is encrypted: no SQLite header and no table or row text, also after a restart", () => {
    const p = join(dir(), "tally.db");
    const s = open(p);
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("SECRET-CUSTOMER-NAME")]));
    s.close();
    for (const f of readdirSync(join(p, ".."))) {
      const bytes = readFileSync(join(p, "..", f));
      expect(bytes.subarray(0, 15).toString("latin1")).not.toBe("SQLite format 3");
      expect(bytes.includes("SECRET-CUSTOMER-NAME")).toBe(false);
      expect(bytes.includes("ledgers")).toBe(false);
    }
    const again = open(p);
    expect(count(again, "ledgers")).toBe(1);
  });

  it("refuses a wrong key with one clear error that never shows either key", () => {
    const p = join(dir(), "tally.db");
    open(p).close();
    try {
      openStore({ path: p, keyHex: OTHER_KEY });
      throw new Error("should not open");
    } catch (e) {
      expect((e as Error).message).toMatch(/cannot open the local database/);
      expect((e as Error).message).not.toContain(KEY);
      expect((e as Error).message).not.toContain(OTHER_KEY);
    }
    // the failed attempt must not have damaged the file or left it locked
    expect(count(open(p), "companies")).toBe(0);
  });

  it("the file cannot be read at all without a key", () => {
    const p = join(dir(), "tally.db");
    open(p).close();
    const raw = new Database(p);
    expect(() => raw.prepare("SELECT count(*) FROM sqlite_master").get()).toThrow(/not a database/);
    raw.close();
  });

  it("rejects a key that is not 64 hex characters (nothing is injected into the pragma)", () => {
    expect(() => openStore({ path: join(dir(), "x.db"), keyHex: "abc" })).toThrow();
    expect(() => openStore({ path: join(dir(), "x.db"), keyHex: `${"a".repeat(63)}'` })).toThrow();
  });

  it("refuses a database written by a newer app", () => {
    const p = join(dir(), "tally.db");
    const s = open(p);
    s.close();
    const raw = openStore({ path: p, keyHex: KEY, migrations: [...MIGRATIONS, { version: MIGRATIONS.length + 1, sql: "CREATE TABLE future (x INTEGER)" }] });
    raw.close();
    expect(() => openStore({ path: p, keyHex: KEY })).toThrow(/newer version/);
  });
});

describe("schema matches the entity specs", () => {
  it("every contract field has a column, and every column is a contract field or a known extra", () => {
    const s = open();
    for (const e of Object.values(ENTITY_SPECS)) {
      if (e.name === "companies") continue;
      const table = e.name;
      const cols = (s.selectAll(`PRAGMA table_info(${table})`) as { name: string }[]).map((c) => c.name);
      for (const f of e.fields) expect(cols, `${table}.${f.out}`).toContain(f.out);
      for (const c of e.children) {
        const childTable = ({ ledger_entries: "voucher_ledger_entries", inventory_entries: "voucher_inventory_entries", gst_details: "gst_details", items: "purchase_order_items" } as Record<string, string>)[c.key] as string;
        const ccols = (s.selectAll(`PRAGMA table_info(${childTable})`) as { name: string }[]).map((x) => x.name);
        for (const f of c.fields) expect(ccols, `${childTable}.${f.out}`).toContain(f.out);
      }
    }
  });

  it("has no cloud-only tables or columns", () => {
    const s = open();
    const names = (s.selectAll("SELECT name FROM sqlite_master WHERE type='table'") as { name: string }[]).map((r) => r.name);
    for (const bad of ["orgs", "org_members", "agents", "agent_rate", "pairing_codes", "organisations"]) expect(names).not.toContain(bad);
    for (const t of names) {
      const cols = (s.selectAll(`PRAGMA table_info(${t})`) as { name: string }[]).map((c) => c.name);
      expect(cols, t).not.toContain("org_id");
    }
  });
});

describe("companies", () => {
  it("upsertCompany is idempotent by guid and keeps the newest name", () => {
    const s = open();
    acme(s);
    acme(s, G, "Acme Limited");
    expect(count(s, "companies")).toBe(1);
    expect((s.selectAll("SELECT name, books_from FROM companies")[0] as { name: string; books_from: string })).toEqual({ name: "Acme Limited", books_from: "20240401" });
  });

  it("a companies batch updates only the fields it carries", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("companies", [{ state: "Gujarat", gstin: "24AAAAA0000A1Z5", alter_id: 9 }]));
    s.writeBatch(batch("companies", [{ country: "India" }]));
    expect(s.selectAll("SELECT state, gstin, country, alter_id, books_from FROM companies")[0]).toEqual({ state: "Gujarat", gstin: "24AAAAA0000A1Z5", country: "India", alter_id: 9, books_from: "20240401" });
  });
});

describe("writeBatch: masters", () => {
  it("writes records and returns the count and checkpoint", () => {
    const s = open();
    acme(s);
    const r = s.writeBatch(batch("ledgers", [ledger("A"), ledger("B")], 12));
    expect(r).toEqual({ upserted: 2, checkpoint: 12 });
    expect(count(s, "ledgers")).toBe(2);
  });

  it("is idempotent: the same batch twice leaves the same rows", () => {
    const s = open();
    acme(s);
    const b = batch("ledgers", [ledger("A"), ledger("B")], 12);
    s.writeBatch(b);
    const first = s.selectAll("SELECT name, guid, alter_id, parent FROM ledgers ORDER BY name");
    s.writeBatch(b);
    expect(count(s, "ledgers")).toBe(2);
    expect(s.selectAll("SELECT name, guid, alter_id, parent FROM ledgers ORDER BY name")).toEqual(first);
  });

  it("a changed record overwrites the old one, and a missing optional field goes back to its default", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A", { gstin: "OLD", mobile: "123" })]));
    s.writeBatch(batch("ledgers", [ledger("A", { gstin: "NEW" })]));
    expect(s.selectAll("SELECT gstin, mobile FROM ledgers")[0]).toEqual({ gstin: "NEW", mobile: "" });
  });

  it("null means unknown and takes the default (voucher type is_active defaults true, units is_simple_unit true)", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("voucher_types", [{ name: "Sales", is_active: null }]));
    s.writeBatch(batch("units", [{ name: "Nos" }]));
    expect(s.selectAll("SELECT is_active FROM voucher_types")[0]).toEqual({ is_active: 1 });
    expect(s.selectAll("SELECT is_simple_unit FROM units")[0]).toEqual({ is_simple_unit: 1 });
  });

  it("round-trips booleans and the address list", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A", { is_deemed_positive: true, address: ["Line 1", "Line 2"] })]));
    const row = s.selectAll("SELECT is_deemed_positive, address FROM ledgers")[0] as { is_deemed_positive: number; address: string };
    expect(row.is_deemed_positive).toBe(1);
    expect(JSON.parse(row.address)).toEqual(["Line 1", "Line 2"]);
  });

  it("the same name in two companies is two rows", () => {
    const s = open();
    acme(s);
    acme(s, "guid-b", "Beta");
    s.writeBatch(batch("ledgers", [ledger("Cash")]));
    s.writeBatch(batch("ledgers", [ledger("Cash")], 0, "guid-b"));
    expect(count(s, "ledgers")).toBe(2);
  });

  it("a duplicate key inside one batch keeps the last record", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A", { gstin: "FIRST" }), ledger("A", { gstin: "LAST" })]));
    expect(s.selectAll("SELECT gstin FROM ledgers")).toEqual([{ gstin: "LAST" }]);
  });

  it("writes every master entity", () => {
    const s = open();
    acme(s);
    const named = (n: string) => [{ name: n }] as Batch["records"];
    for (const [entity, table] of [["ledger_groups", "ledger_groups"], ["units", "units"], ["stock_groups", "stock_groups"], ["godowns", "godowns"], ["voucher_types", "voucher_types"], ["stock_items", "stock_items"]] as const) {
      s.writeBatch(batch(entity, named("X")));
      expect(count(s, table), table).toBe(1);
    }
  });
});

describe("money", () => {
  const stock = (extra: Record<string, unknown>) => batch("stock_items", [{ name: "Widget", ...extra }] as Batch["records"]);
  const read = (s: LocalStore) => s.selectAll("SELECT opening_balance, opening_rate, closing_value FROM stock_items")[0];

  it("stores value x 10000 as an integer, from numbers and from numeric strings", () => {
    const s = open();
    acme(s);
    s.writeBatch(stock({ opening_balance: 10.5, opening_rate: "123.4567", closing_value: -2500 }));
    expect(read(s)).toEqual({ opening_balance: 105000, opening_rate: 1234567, closing_value: -25000000 });
  });

  it("keeps long values exact (no float rounding): 15+ digit strings", () => {
    const s = open();
    acme(s);
    s.writeBatch(stock({ opening_balance: "123456789012.3456", closing_value: "-99999999999.9999" }));
    expect(read(s)).toEqual({ opening_balance: 1234567890123456, opening_rate: 0, closing_value: -999999999999999 });
  });

  it("rounds a 5th decimal half away from zero", () => {
    const s = open();
    acme(s);
    s.writeBatch(stock({ opening_balance: "1.00005", closing_value: "-1.00005", opening_rate: "0.00004" }));
    expect(read(s)).toEqual({ opening_balance: 10001, opening_rate: 0, closing_value: -10001 });
  });

  it("rejects a value that is not a number or that cannot fit, and the batch writes nothing", () => {
    const s = open();
    acme(s);
    for (const bad of ["abc", "1e5", "", Number.NaN, Number.POSITIVE_INFINITY, "99999999999999999999"]) {
      expect(() => s.writeBatch(stock({ opening_balance: bad as never })), String(bad)).toThrow(/amount/);
    }
    expect(count(s, "stock_items")).toBe(0);
  });

  it("SUM over money is exact (0.1 + 0.2 = 0.3 in scaled integers)", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("stock_items", [{ name: "A", closing_value: 0.1 }, { name: "B", closing_value: 0.2 }] as Batch["records"]));
    expect(s.selectAll("SELECT SUM(closing_value) AS t FROM stock_items")[0]).toEqual({ t: 3000 });
  });
});

describe("writeBatch: vouchers and purchase orders", () => {
  const voucher = (n: string, type = "Sales", extra: Record<string, unknown> = {}) =>
    ({ voucher_number: n, voucher_type: type, guid: `g${n}`, alter_id: 3, date: "20240415", party_ledger: "A", ...extra }) as Batch["records"][number];
  const entries = (amount: number) => [{ ledger_name: "A", is_deemed_positive: true, amount }, { ledger_name: "Sales", amount: -amount }];

  it("writes the header and its three child lists", () => {
    const s = open();
    acme(s);
    s.writeBatch(
      batch("vouchers", [
        voucher("1", "Sales", {
          ledger_entries: entries(100),
          inventory_entries: [{ stock_item_name: "W", quantity: 2, rate: 50, amount: 100, godown_name: "Main" }],
          gst_details: [{ hsn_code: "9983", taxable_value: 100, igst_amount: 18, gst_type: "IGST" }],
        }),
      ], 3),
    );
    expect(count(s, "vouchers")).toBe(1);
    expect(count(s, "voucher_ledger_entries")).toBe(2);
    expect(s.selectAll("SELECT stock_item_name, quantity, rate, amount, godown_name FROM voucher_inventory_entries")[0]).toEqual({ stock_item_name: "W", quantity: 20000, rate: 500000, amount: 1000000, godown_name: "Main" });
    expect(s.selectAll("SELECT hsn_code, taxable_value, igst_amount, cgst_amount FROM gst_details")[0]).toEqual({ hsn_code: "9983", taxable_value: 1000000, igst_amount: 180000, cgst_amount: 0 });
  });

  it("resending a voucher replaces its children (no duplicates), also when the new list is shorter", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: entries(100) })]));
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: entries(100) })]));
    expect(count(s, "voucher_ledger_entries")).toBe(2);
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: [{ ledger_name: "A", amount: 7 }] })]));
    expect(s.selectAll("SELECT ledger_name, amount FROM voucher_ledger_entries")).toEqual([{ ledger_name: "A", amount: 70000 }]);
  });

  it("an omitted child array clears that voucher's children (contract semantics)", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: entries(100) })]));
    s.writeBatch(batch("vouchers", [voucher("1", "Sales")]));
    expect(count(s, "vouchers")).toBe(1);
    expect(count(s, "voucher_ledger_entries")).toBe(0);
  });

  it("only the resent voucher's children change", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: entries(1) }), voucher("2", "Sales", { ledger_entries: entries(2) })]));
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: [] })]));
    expect(count(s, "voucher_ledger_entries")).toBe(2);
  });

  it("the same number under two voucher types is two vouchers", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { guid: "a" }), voucher("1", "Receipt", { guid: "b" })]));
    expect(count(s, "vouchers")).toBe(2);
  });

  it("a voucher without number or type fails the whole batch", () => {
    const s = open();
    acme(s);
    expect(() => s.writeBatch(batch("vouchers", [voucher("1"), { voucher_number: "2", date: "20240101" } as Batch["records"][number]]))).toThrow(/voucher_type/);
    expect(count(s, "vouchers")).toBe(0);
  });

  it("a child entry without its required name fails the whole batch and keeps the old data", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: entries(100) })]));
    expect(() => s.writeBatch(batch("vouchers", [voucher("1", "Sales", { ledger_entries: [{ amount: 1 }] })]))).toThrow(/ledger_name/);
    expect(count(s, "voucher_ledger_entries")).toBe(2);
  });

  it("purchase orders: header keyed by voucher number, items replaced on resend", () => {
    const s = open();
    acme(s);
    const po = (items: unknown[]) => batch("purchase_orders", [{ voucher_number: "PO-1", date: "20240401", order_due_date: "20240501", items } as Batch["records"][number]], 4);
    s.writeBatch(po([{ stock_item_name: "W", quantity: 10, billed_qty: 2, rate: 5, amount: 50 }, { stock_item_name: "X" }]));
    s.writeBatch(po([{ stock_item_name: "W", quantity: 10, billed_qty: 4, rate: 5, amount: 50 }]));
    expect(count(s, "purchase_orders")).toBe(1);
    expect(s.selectAll("SELECT stock_item_name, billed_qty FROM purchase_order_items")).toEqual([{ stock_item_name: "W", billed_qty: 40000 }]);
    expect(s.selectAll("SELECT order_due_date FROM purchase_orders")[0]).toEqual({ order_due_date: "20240501" });
  });
});

describe("checkpoint (AlterID, per company and entity)", () => {
  it("only goes up: a lower or zero max_alter_id never lowers it", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A")], 50));
    expect(s.checkpoint(G, "ledgers")).toBe(50);
    expect(s.writeBatch(batch("ledgers", [ledger("A")], 20)).checkpoint).toBe(50);
    expect(s.writeBatch(batch("ledgers", [ledger("A")], 0)).checkpoint).toBe(50);
    expect(s.writeBatch(batch("ledgers", [ledger("A")], 60)).checkpoint).toBe(60);
    expect(s.checkpoint(G, "ledgers")).toBe(60);
  });

  it("is kept per entity and per company; unknown ones read 0", () => {
    const s = open();
    acme(s);
    acme(s, "guid-b", "Beta");
    s.writeBatch(batch("ledgers", [ledger("A")], 50));
    s.writeBatch(batch("units", [{ name: "Nos" }], 7));
    s.writeBatch(batch("ledgers", [ledger("A")], 99, "guid-b"));
    expect([s.checkpoint(G, "ledgers"), s.checkpoint(G, "units"), s.checkpoint("guid-b", "ledgers"), s.checkpoint(G, "godowns"), s.checkpoint("nobody", "ledgers")]).toEqual([50, 7, 99, 0, 0]);
  });

  it("survives a restart", () => {
    const p = join(dir(), "tally.db");
    const s = open(p);
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A")], 33));
    s.close();
    expect(open(p).checkpoint(G, "ledgers")).toBe(33);
  });
});

describe("sync_runs", () => {
  it("records one ok row per batch with the record count", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A"), ledger("B")], 5));
    const row = s.selectAll("SELECT entity, records, status, error, finished_at IS NOT NULL AS done FROM sync_runs")[0];
    expect(row).toEqual({ entity: "ledgers", records: 2, status: "ok", error: null, done: 1 });
  });

  it("a failed batch writes none of its rows, leaves the checkpoint, and records one error row", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A")], 5));
    expect(() => s.writeBatch(batch("ledgers", [ledger("B"), { guid: "no-name" } as Batch["records"][number]], 99))).toThrow(/name/);
    expect(count(s, "ledgers")).toBe(1);
    expect(s.checkpoint(G, "ledgers")).toBe(5);
    const runs = s.selectAll("SELECT status, records, error FROM sync_runs ORDER BY id") as { status: string; records: number; error: string | null }[];
    expect(runs.map((r) => r.status)).toEqual(["ok", "error"]);
    expect(runs[1]?.records).toBe(0);
    expect(runs[1]?.error).toMatch(/name/);
  });

  it("the stored error is short and never carries the key", () => {
    const s = open();
    acme(s);
    expect(() => s.writeBatch(batch("ledgers", [{ name: "x", opening_balance: "a".repeat(5000) } as Batch["records"][number]]))).toThrow();
    const err = (s.selectAll("SELECT error FROM sync_runs")[0] as { error: string }).error;
    expect(err.length).toBeLessThanOrEqual(300);
    expect(err).not.toContain(KEY);
  });

  it("recordFailure stores an error row for a company (used when a window fails before any batch)", () => {
    const s = open();
    acme(s);
    s.recordFailure(G, "vouchers", "Tally did not answer");
    expect(s.selectAll("SELECT entity, status, error FROM sync_runs")).toEqual([{ entity: "vouchers", status: "error", error: "Tally did not answer" }]);
  });
});

describe("writeBatch: guards", () => {
  it("an unknown company guid, or an empty one, fails and writes nothing", () => {
    const s = open();
    acme(s);
    expect(() => s.writeBatch(batch("ledgers", [ledger("A")], 1, "nobody"))).toThrow(/unknown company/);
    expect(() => s.writeBatch(batch("ledgers", [ledger("A")], 1, ""))).toThrow(/unknown company/);
    expect(count(s, "ledgers")).toBe(0);
    expect(count(s, "sync_runs")).toBe(0);
  });

  it("an unknown entity name fails", () => {
    const s = open();
    acme(s);
    expect(() => s.writeBatch(batch("sqlite_master" as never, [{ name: "x" }]))).toThrow(/unknown entity/);
  });

  it("more than 1000 records in one batch is refused (no bulk loads)", () => {
    const s = open();
    acme(s);
    const many = Array.from({ length: 1001 }, (_, i) => ledger(`L${i}`));
    expect(() => s.writeBatch(batch("ledgers", many))).toThrow(RangeError);
    expect(count(s, "ledgers")).toBe(0);
    expect(s.writeBatch(batch("ledgers", many.slice(0, 1000))).upserted).toBe(1000);
  });

  it("an empty batch only moves the checkpoint", () => {
    const s = open();
    acme(s);
    expect(s.writeBatch(batch("ledgers", [], 8))).toEqual({ upserted: 0, checkpoint: 8 });
  });

  it("selectAll refuses anything that is not a read", () => {
    const s = open();
    expect(() => s.selectAll("DELETE FROM companies")).toThrow();
    expect(() => s.selectAll("PRAGMA user_version = 3")).toThrow();
  });
});

describe("company currency (migration 2)", () => {
  it("defaults to INR and can be set to another 3-letter code", () => {
    const s = open();
    acme(s);
    const cur = () => (s.selectAll("SELECT currency FROM companies WHERE guid = ?", G)[0] as { currency: string }).currency;
    expect(cur()).toBe("INR");
    s.setCompanyCurrency(G, "USD");
    expect(cur()).toBe("USD");
  });

  it("refuses a bad code or an unknown company", () => {
    const s = open();
    acme(s);
    expect(() => s.setCompanyCurrency(G, "usd")).toThrow(/currency/);
    expect(() => s.setCompanyCurrency(G, "US")).toThrow(/currency/);
    expect(() => s.setCompanyCurrency("nope", "USD")).toThrow(/unknown company/);
  });

  it("keeps the currency when Tally reports the company again", () => {
    const s = open();
    acme(s);
    s.setCompanyCurrency(G, "USD");
    acme(s, G, "Acme Renamed");
    expect((s.selectAll("SELECT currency FROM companies")[0] as { currency: string }).currency).toBe("USD");
  });
});

describe("pruneSyncRuns", () => {
  const runs = (s: LocalStore) => s.selectAll("SELECT id, entity, status FROM sync_runs ORDER BY id") as { id: number; entity: string; status: string }[];
  it("keeps the newest N per entity and always the newest ok run", () => {
    const s = open();
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A")], 5));
    for (let i = 0; i < 6; i++) s.recordFailure(G, "ledgers", "TallyTimeout");
    s.writeBatch(batch("units", [{ name: "Nos", guid: "u1", alter_id: 1 } as Batch["records"][number]], 1));
    expect(runs(s).length).toBe(8);
    const gone = s.pruneSyncRuns(2);
    const left = runs(s);
    expect(gone).toBe(8 - left.length);
    // ledgers: two newest failures plus the older ok run; units: its one ok run
    expect(left.filter((r) => r.entity === "ledgers").map((r) => r.status)).toEqual(["ok", "error", "error"]);
    expect(left.filter((r) => r.entity === "units").length).toBe(1);
  });
  it("rejects a bad keep count", () => {
    expect(() => open().pruneSyncRuns(0)).toThrow(RangeError);
  });
});

describe("snapshotTo", () => {
  it("copies an encrypted file that opens with the same key and not without it", () => {
    const d = dir();
    const s = open(join(d, "tally.db"));
    acme(s);
    s.writeBatch(batch("ledgers", [ledger("A")], 5));
    const copy = join(d, "copy.db");
    s.snapshotTo(copy);
    const c = openStore({ path: copy, keyHex: KEY });
    opened.push(c);
    expect((c.selectAll("SELECT name FROM ledgers")[0] as { name: string }).name).toBe("A");
    expect(() => openStore({ path: copy, keyHex: OTHER_KEY })).toThrow();
  });
});
