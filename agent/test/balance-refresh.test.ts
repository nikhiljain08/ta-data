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
    expect(() => s.applyBalances(G, { ledgers: new Map(), stock: new Map([["Pipe", { quantity: "x", value: "1", rate: "1" }]]) })).toThrow();
    expect((s.selectAll("SELECT CAST(closing_value AS TEXT) v FROM stock_items")[0] as { v: string }).v).toBe("0");
  });
});
