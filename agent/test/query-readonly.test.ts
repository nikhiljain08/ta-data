import { afterEach, describe, expect, it } from "vitest";
import { QueryInputError, openReadOnlyDb, openReader } from "../src/main/query";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
const readers: { close(): void }[] = [];
afterEach(() => {
  for (const r of readers.splice(0)) r.close();
  fx?.close();
});
const reader = () => {
  const r = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
  readers.push(r);
  return r;
};
const counts = () => fx.store.selectAll("SELECT (SELECT count(*) FROM ledgers) AS l, (SELECT count(*) FROM vouchers) AS v, (SELECT count(*) FROM companies) AS c, (SELECT count(*) FROM sync_runs) AS r");

describe("the query connection cannot write", () => {
  it("the raw read-only handle refuses INSERT, UPDATE, DELETE, DROP and PRAGMA changes", () => {
    fx = seed();
    const db = openReadOnlyDb(fx.path, KEY);
    try {
      expect(() => db.prepare("INSERT INTO companies (guid, name) VALUES ('x','y')").run()).toThrow(/readonly|read-only|read only/i);
      expect(() => db.prepare("UPDATE ledgers SET name = 'z'").run()).toThrow();
      expect(() => db.prepare("DELETE FROM vouchers").run()).toThrow();
      expect(() => db.exec("DROP TABLE ledgers")).toThrow();
      expect(() => db.exec("CREATE TABLE evil (x)")).toThrow();
      expect(() => db.pragma("user_version = 99")).toThrow();
      expect(db.pragma("query_only", { simple: true })).toBe(1);
      expect(db.readonly).toBe(true);
    } finally {
      db.close();
    }
    expect(counts()[0]).toMatchObject({ l: 15, c: 4 });
  });

  it("refuses to open with the wrong key", () => {
    fx = seed();
    expect(() => openReader({ path: fx.path, keyHex: "cd".repeat(32) })).toThrow(/cannot open/);
  });

  it("refuses a missing database file (it never creates one)", () => {
    fx = seed();
    expect(() => openReader({ path: `${fx.path}.missing`, keyHex: KEY })).toThrow();
  });

  it("refuses a database whose schema is older than this app expects", () => {
    fx = seed();
    fx.raw("PRAGMA user_version = 1");
    expect(() => openReader({ path: fx.path, keyHex: KEY })).toThrow(/not ready|older/);
  });

  it("sees rows the writer commits after the reader opened", () => {
    fx = seed();
    const q = reader();
    expect(q.companies()).toHaveLength(4);
    fx.store.upsertCompany({ guid: "g-new", name: "Late Co", booksFrom: "" });
    expect(q.companies()).toHaveLength(5);
  });
});

describe("the query API has no way to write", () => {
  it("exposes exactly the read methods, none takes SQL", () => {
    fx = seed();
    const q = reader();
    const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(q)).filter((n) => n !== "constructor").sort();
    expect(methods).toEqual(["close", "companies", "detail", "groupSums", "kpis", "list", "monthly", "report", "syncHealth"]);
    expect(Object.keys(q)).toEqual([]);
  });

  it("hostile search text is data: nothing is dropped, nothing is written", () => {
    fx = seed();
    const q = reader();
    const before = counts();
    for (const kind of ["ledgers", "vouchers", "stock-items", "purchase-orders"] as const) {
      const evil = q.list({ kind, company: "all", q: "'; DROP TABLE ledgers; DELETE FROM vouchers; --" });
      expect(evil.rows).toEqual([]);
      expect(evil.total).toBe(0);
    }
    expect(counts()).toEqual(before);
  });

  it("a sort key outside the allow-list is refused, never put into SQL", () => {
    fx = seed();
    const q = reader();
    const before = counts();
    for (const sort of ["name; DROP TABLE ledgers", "1", "closing_balance, (DELETE FROM ledgers)", "id", "__proto__", "constructor"]) {
      expect(() => q.list({ kind: "ledgers", company: "all", sort })).toThrow(QueryInputError);
    }
    expect(counts()).toEqual(before);
  });

  it("ids and scopes that are not whole numbers are refused", () => {
    fx = seed();
    const q = reader();
    for (const id of [1.5, -1, 0, NaN, "1 OR 1=1" as unknown as number]) {
      expect(() => q.detail({ kind: "ledger", company: "all", id })).toThrow(QueryInputError);
    }
    expect(() => q.kpis({ company: "1; DROP TABLE x" as unknown as number })).toThrow(QueryInputError);
    expect(counts()[0]).toMatchObject({ l: 15, c: 4 });
  });
});
