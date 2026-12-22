import { SyncStore } from "../src/sync/store";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openStore, type LocalStore } from "../src/main/store/local-store";
import type { Batch } from "../src/sync/runner";

const opened: LocalStore[] = [];
afterEach(() => { for (const s of opened.splice(0)) s.close(); });
const open = (): LocalStore => { const s = openStore({ path: join(mkdtempSync(join(tmpdir(), "bal-")), "t.db"), keyHex: "ab".repeat(32) }); opened.push(s); return s; };
const G = "g1";
const b = (entity: Batch["entity"], records: Batch["records"]): Batch => ({ company_guid: G, entity, records, max_alter_id: 1 });

describe("applyBalances", () => {
  it("updates only balance columns, zeroes unlisted stock, leaves the rest alone", () => {
    const s = open();
    s.upsertCompany({ guid: G, name: "Acme", booksFrom: "20240401" });
    s.writeBatch(b("ledgers", [{ name: "Ravi", guid: "l1", alter_id: 4, parent: "Sundry Debtors" }, { name: "Mohan", guid: "l2", alter_id: 5, parent: "Sundry Creditors" }] as never));
    s.writeBatch(b("stock_items", [{ name: "Pipe", guid: "s1", alter_id: 2, parent: "Steel" }, { name: "Bolt", guid: "s2", alter_id: 3, parent: "Steel" }] as never));
    expect(s.ledgerGroups(G).sort()).toEqual(["Sundry Creditors", "Sundry Debtors"]);
    s.applyBalances(G, {
      ledgers: new Map([["Sundry Debtors\u0000Ravi", { opening: "-10.5", closing: "-250" }]]),
      groups: ["Sundry Debtors", "Sundry Creditors"],
      stock: new Map([["Pipe", { quantity: "4", value: "1000", rate: "250.0000" }]]),
    });
    const l = s.selectAll("SELECT parent, CAST(opening_balance AS TEXT) o, CAST(closing_balance AS TEXT) c, alter_id FROM ledgers ORDER BY parent") as { parent: string; o: string; c: string; alter_id: number }[];
    expect(l[1]).toMatchObject({ parent: "Sundry Debtors", alter_id: 4 });
    expect(Number(l[1]!.c)).toBeLessThan(0);
    expect(l[0]).toMatchObject({ parent: "Sundry Creditors", o: "0", c: "0" });
    const st = s.selectAll("SELECT name, CAST(closing_balance AS TEXT) q, CAST(closing_value AS TEXT) v FROM stock_items ORDER BY name") as { name: string; q: string; v: string }[];
    expect(st[1]).toMatchObject({ name: "Pipe" });
    expect(Number(st[1]!.v)).toBeGreaterThan(0);
    expect(st[0]).toMatchObject({ name: "Bolt", q: "0", v: "0" });
  });
  it("rolls back everything when one value is bad", () => {
    const s = open();
    s.upsertCompany({ guid: G, name: "Acme", booksFrom: "20240401" });
    s.writeBatch(b("stock_items", [{ name: "Pipe", guid: "s1", alter_id: 2, parent: "Steel" }] as never));
    expect(() => s.applyBalances(G, { ledgers: new Map(), groups: [], stock: new Map([["Pipe", { quantity: "x", value: "1", rate: "1" }]]) })).toThrow();
    expect((s.selectAll("SELECT CAST(closing_value AS TEXT) v FROM stock_items")[0] as { v: string }).v).toBe("0");
  });
});

describe("stock summary flag", () => {
  const flag = (s: LocalStore): string | null => (s.selectAll("SELECT stock_synced_at AS t FROM companies WHERE guid = ?", G)[0] as { t: string | null }).t;
  it("is set when a Stock Summary reply was applied, even an empty one", () => {
    const s = open();
    s.upsertCompany({ guid: G, name: "Acme", booksFrom: "20240401" });
    expect(flag(s)).toBeNull();
    s.applyBalances(G, { ledgers: new Map(), groups: [], stock: new Map() });
    expect(flag(s)).toMatch(/^\d{4}-\d\d-\d\dT/);
  });
  it("is not set when stock was not part of the refresh", () => {
    const s = open();
    s.upsertCompany({ guid: G, name: "Acme", booksFrom: "20240401" });
    s.applyBalances(G, { ledgers: new Map(), groups: ["Sundry Debtors"], stock: null });
    expect(flag(s)).toBeNull();
  });
  it("is not set when the apply rolls back", () => {
    const s = open();
    s.upsertCompany({ guid: G, name: "Acme", booksFrom: "20240401" });
    s.writeBatch(b("stock_items", [{ name: "Pipe", guid: "s1", alter_id: 2, parent: "Steel" }] as never));
    expect(() => s.applyBalances(G, { ledgers: new Map(), groups: [], stock: new Map([["Pipe", { quantity: "x", value: "1", rate: "1" }]]) })).toThrow();
    expect(flag(s)).toBeNull();
  });
});

describe("dirty tracking", () => {
  it("keeps what vouchers touched until a refresh clears exactly what it read", () => {
    const s = new SyncStore(":memory:");
    expect(s.isRefreshed("Acme")).toBe(false);
    s.markRefreshed("Acme");
    expect(s.isRefreshed("Acme")).toBe(true);
    s.markDirty("Acme", ["Ravi", "Mohan"], false);
    const taken = s.dirty("Acme");
    expect(taken.ledgers.sort()).toEqual(["Mohan", "Ravi"]);
    expect(taken.stock).toBe(false);
    s.markDirty("Acme", ["Sita"], true);
    s.clearDirty("Acme", taken);
    expect(s.dirty("Acme")).toEqual({ ledgers: ["Sita"], stock: true });
  });
});

describe("first refresh resume", () => {
  it("remembers stored parts and forgets them when the refresh is complete", () => {
    const s = new SyncStore(":memory:");
    s.markRefreshParts("Acme", ["A", "B"]);
    s.markRefreshParts("Acme", ["B", "C"]);
    expect([...s.refreshParts("Acme")].sort()).toEqual(["A", "B", "C"]);
    expect(s.refreshParts("Other").size).toBe(0);
    s.clearRefreshParts("Acme");
    expect(s.refreshParts("Acme").size).toBe(0);
  });
});
