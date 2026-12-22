import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { Controller } from "../src/main/controller";
import { openStore } from "../src/main/store/local-store";
import { migrate } from "../src/main/store/migrate";
import { MIGRATIONS } from "../src/main/store/migrations";
import { FakeClock } from "../src/sched/clock";
import { Governor } from "../src/sched/governor";
import { SyncStore } from "../src/sync/store";
import { TallyTimeout } from "../src/tally/errors";
import { assertExportOnly } from "../src/tally/guard";
import { buildCollectionRequest } from "../src/tally/requests";

const wrap = (s: string): string => `<ENVELOPE><BODY><DATA><COLLECTION>${s}</COLLECTION></DATA></BODY></ENVELOPE>`;
const HOUR = 3_600_000;

interface V { guid: string; no: string; type?: string; date: string; alter: number; party?: string; item?: string }
const full = (v: V): string =>
  `<VOUCHER><GUID>${v.guid}</GUID><ALTERID>${v.alter}</ALTERID><DATE>${v.date}</DATE><VOUCHERNUMBER>${v.no}</VOUCHERNUMBER><VOUCHERTYPENAME>${v.type ?? "Sales"}</VOUCHERTYPENAME><PARTYLEDGERNAME>${v.party ?? "Ravi"}</PARTYLEDGERNAME>` +
  (v.item ? `<INVENTORYENTRIES.LIST><STOCKITEMNAME>${v.item}</STOCKITEMNAME><ACTUALQTY>1 Nos</ACTUALQTY><AMOUNT>5</AMOUNT></INVENTORYENTRIES.LIST>` : "") + "</VOUCHER>";

/** A Tally that holds `books`, serves only the loaded period, and answers like the real one. */
function setup(books: V[]) {
  const clock = new FakeClock();
  clock.jump(Date.UTC(2026, 5, 15, 12));
  const t = {
    books, period: null as { from: string; to: string } | null, list: null as ((xml: string) => string | Error) | null, listMs: 0,
    sent: [] as string[],
  };
  const shown = (): V[] => t.books.filter((v) => t.period === null || (v.date >= t.period.from && v.date <= t.period.to));
  const cfg: AgentConfig = { ...DEFAULTS, minGapMs: 0, dutyFactorSteady: 0, dutyFactorInitial: 0, backoffMs: [0, 0, 0, 0] };
  const tally = {
    send: async (xml: string): Promise<string> => {
      assertExportOnly(xml);
      t.sent.push(xml);
      if (xml.includes("<TYPE>Company</TYPE>")) return wrap('<COMPANY NAME="Acme"><GUID>g</GUID><STARTINGFROM>20240401</STARTINGFROM></COMPANY>');
      if (!xml.includes("<TYPE>Voucher</TYPE>")) return wrap("");
      if (xml.includes("<FETCH>GUID, AlterID, Date</FETCH>")) {
        const o = t.list?.(xml);
        if (o instanceof Error) throw o;
        return o ?? wrap(shown().map((v) => `<VOUCHER DATE="${v.date}"><DATE TYPE="Date">${v.date}</DATE><GUID TYPE="String">${v.guid}</GUID><ALTERID TYPE="Number"> ${v.alter}</ALTERID></VOUCHER>`).join(""));
      }
      const m = /AlterID >= (\d+) And \$AlterID &lt;= (\d+)/.exec(xml);
      const rows = shown().filter((v) => (!m || (v.alter >= Number(m[1]) && v.alter <= Number(m[2]))) && (!xml.includes("TSIsPO") || v.type === "Purchase Order"));
      return wrap(rows.map((v) => (xml.includes("<FETCH>AlterID</FETCH>") ? `<VOUCHER><ALTERID>${v.alter}</ALTERID></VOUCHER>` : full(v))).join(""));
    },
  };
  const s = openStore({ path: join(mkdtempSync(join(tmpdir(), "del-")), "a.db"), keyHex: "ab".repeat(32) });
  const sync = new SyncStore(":memory:");
  const refreshed: string[][] = [];
  const failures: string[] = [];
  const ctl = new Controller({
    tally, governor: new Governor(cfg, clock), store: sync, cfg, clock,
    sink: async (b) => void s.writeBatch(b),
    onCompanies: (cs) => cs.forEach((c) => s.upsertCompany(c)),
    onChecked: (g, e) => s.recordChecked(g, e),
    onFailure: (g, e, m) => { if (e === "deleted_vouchers") failures.push(m); s.recordFailure(g, e, m); },
    selection: { load: () => ["g"], save: () => {} },
    balances: { groups: () => [], groupsOf: (_g, names) => { refreshed.push([...names].sort()); return []; }, apply: () => {} },
    deletions: { touches: (g, v) => s.voucherTouches(g, v), missing: (g, l) => s.missingVouchers(g, l), remove: (g, v) => s.removeVouchers(g, v) },
  });
  const guids = (): string[] => (s.selectAll("SELECT guid FROM vouchers ORDER BY guid") as { guid: string }[]).map((r) => r.guid);
  const lists = (): number => t.sent.filter((x) => x.includes("<FETCH>GUID, AlterID, Date</FETCH>")).length;
  /** First sync, then the first look (nothing deleted yet). */
  const start = async (): Promise<void> => {
    ctl.start();
    await clock.advance(DEFAULTS.steadyPollMs + 5000);
    expect(lists()).toBe(1);
  };
  return { t, s, sync, ctl, clock, guids, lists, refreshed, failures, start, stop: () => { ctl.stop(); s.close(); } };
}

const many = (n: number, from = 1): V[] => Array.from({ length: n }, (_, i) => ({ guid: `v${String(i + from).padStart(3, "0")}`, no: String(i + from), date: `202605${String((i % 28) + 1).padStart(2, "0")}`, alter: i + from }));

describe("vouchers deleted in Tally", () => {
  it("the request is a plain read of GUID, AlterID and date", () => {
    const x = buildCollectionRequest("vouchers", { company: "Acme", listOnly: true });
    expect(x).toContain("<FETCH>GUID, AlterID, Date</FETCH>");
    expect(() => assertExportOnly(x)).not.toThrow();
  });

  it("a deleted voucher goes, with its lines; its ledger's balance is read again; the history says how many", async () => {
    const h = setup([...many(5), { guid: "x", no: "90", date: "20260505", alter: 90, party: "Mohan", item: "Pipe" }]);
    await h.start();
    expect(h.guids()).toHaveLength(6);
    h.refreshed.length = 0;
    h.t.books = h.t.books.filter((v) => v.guid !== "x");
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toEqual(["v001", "v002", "v003", "v004", "v005"]);
    expect(h.s.selectAll("SELECT count(*) AS n FROM voucher_inventory_entries")).toEqual([{ n: 0 }]);
    expect(h.refreshed).toContainEqual(["Mohan"]);
    expect(h.s.selectAll("SELECT records, status FROM sync_runs WHERE entity = 'deleted_vouchers'")).toEqual([{ records: 1, status: "ok" }]);
    h.stop();
  });

  it("DANGER: a shorter period loaded in Tally removes nothing outside it, but a deletion inside it is still seen", async () => {
    const h = setup([...many(28), { guid: "old", no: "1", type: "Payment", date: "20250401", alter: 50 }, { guid: "new", no: "2", type: "Payment", date: "20260612", alter: 51 }]);
    await h.start();
    h.t.period = { from: "20260505", to: "20260520" };
    h.t.books = h.t.books.filter((v) => v.guid !== "v010");
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toHaveLength(29);
    expect(h.guids()).not.toContain("v010");
    h.stop();
  });

  it("the newest voucher deleted: looks like a shorter period, so it goes only when Tally has a voucher of that day or later", async () => {
    const h = setup([...many(5), { guid: "x", no: "90", date: "20260610", alter: 90 }]);
    await h.start();
    h.t.books = h.t.books.slice(0, 5);
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toContain("x");
    h.t.books = [...h.t.books, { guid: "y", no: "91", date: "20260611", alter: 92 }];
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toEqual(["v001", "v002", "v003", "v004", "v005", "y"]);
    h.stop();
  });

  it("DANGER: an empty list, a cut-off list, a voucher without date and a timeout remove nothing", async () => {
    for (const bad of [wrap(""), "<ENVELOPE><BODY><DATA><COLLECTION><VOUCHER><DATE>20260501</DATE><GUID>v001</GUID><ALTERID>1</ALTERID></VOUCHER>", wrap("<VOUCHER><GUID>v001</GUID><ALTERID>1</ALTERID></VOUCHER>"), new TallyTimeout("slow")]) {
      const h = setup(many(5));
      await h.start();
      h.t.list = () => bad;
      await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
      expect(h.lists()).toBe(2);
      expect(h.guids()).toHaveLength(5);
      h.stop();
    }
  });

  it("DANGER: another company's list, or very many missing, removes nothing and is told", async () => {
    const h = setup(many(60));
    await h.start();
    h.t.list = () => wrap("<VOUCHER><DATE>20260501</DATE><GUID>z1</GUID><ALTERID>1</ALTERID></VOUCHER><VOUCHER><DATE>20260528</DATE><GUID>z2</GUID><ALTERID>2</ALTERID></VOUCHER>");
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toHaveLength(60);
    expect(h.failures).toEqual(["TooManyMissing"]);
    h.t.list = null;
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect((h.s.selectAll("SELECT status FROM sync_runs WHERE entity = 'deleted_vouchers' ORDER BY id DESC LIMIT 1") as { status: string }[])[0]?.status).toBe("ok");
    h.stop();
    const small = setup(many(4));
    await small.start();
    small.t.list = () => wrap("<VOUCHER><DATE>20260501</DATE><GUID>z1</GUID><ALTERID>1</ALTERID></VOUCHER><VOUCHER><DATE>20260528</DATE><GUID>z2</GUID><ALTERID>2</ALTERID></VOUCHER>");
    await small.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(small.guids()).toHaveLength(4);
    small.stop();
  });

  it("twenty deleted at once are believed; a changed voucher is never taken for a deleted one", async () => {
    const h = setup(many(40));
    await h.start();
    h.t.books = h.t.books.slice(20).map((v) => ({ ...v, alter: v.alter + 100 }));
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toHaveLength(20);
    expect(h.failures).toEqual([]);
    h.stop();
  });

  it("is asked about once an hour, not every poll; Sync now asks at once", async () => {
    const h = setup(many(3));
    await h.start();
    await h.clock.advance(HOUR / 2);
    expect(h.lists()).toBe(1);
    h.ctl.syncNow();
    await h.clock.advance(1000);
    expect(h.lists()).toBe(2);
    await h.clock.advance(6 * HOUR);
    expect(h.lists()).toBeLessThanOrEqual(8);
    h.stop();
  });

  it("after a timeout Sync now does not ask again; it waits six hours", async () => {
    const h = setup(many(3));
    await h.start();
    h.t.list = () => new TallyTimeout("slow");
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.lists()).toBe(2);
    h.ctl.syncNow();
    await h.clock.advance(4 * HOUR);
    expect(h.lists()).toBe(2);
    const wait = h.sync.nextVoucherList("Acme").at - h.clock.now();
    expect(wait).toBeGreaterThan(HOUR);
    expect(wait).toBeLessThanOrEqual(2 * HOUR);
    h.stop();
  });

  it("a deleted purchase order goes from both places", async () => {
    const h = setup([...many(3), { guid: "po", no: "PO1", type: "Purchase Order", date: "20260503", alter: 70 }]);
    await h.start();
    expect(h.s.selectAll("SELECT guid FROM purchase_orders")).toEqual([{ guid: "po" }]);
    h.t.books = h.t.books.slice(0, 3);
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.s.selectAll("SELECT guid FROM purchase_orders")).toEqual([]);
    expect(h.guids()).toHaveLength(3);
    h.stop();
  });
});

describe("vouchers changed in Tally", () => {
  it("a new number or type leaves one copy, also when numbers move up one", async () => {
    const h = setup([{ guid: "a", no: "5", date: "20260501", alter: 1 }, { guid: "b", no: "6", date: "20260502", alter: 2 }]);
    await h.start();
    h.t.books = [{ guid: "a", no: "6", date: "20260501", alter: 3 }, { guid: "b", no: "7", type: "Receipt", date: "20260502", alter: 4 }];
    await h.clock.advance(DEFAULTS.steadyPollMs + 1000);
    expect(h.s.selectAll("SELECT guid, voucher_number AS no, voucher_type AS type FROM vouchers ORDER BY guid")).toEqual([{ guid: "a", no: "6", type: "Sales" }, { guid: "b", no: "7", type: "Receipt" }]);
    h.stop();
  });
  it("a changed party has both the old and the new ledger's balance read", async () => {
    const h = setup([{ guid: "a", no: "5", date: "20260501", alter: 1, party: "Ravi" }]);
    await h.start();
    h.refreshed.length = 0;
    h.t.books = [{ guid: "a", no: "5", date: "20260501", alter: 2, party: "Mohan" }];
    await h.clock.advance(DEFAULTS.steadyPollMs + 1000);
    expect(h.refreshed).toEqual([["Mohan", "Ravi"]]);
    h.stop();
  });
  it("removing a voucher makes the stock values from its day on stale", () => {
    const s = openStore({ path: join(mkdtempSync(join(tmpdir(), "del-")), "a.db"), keyHex: "ab".repeat(32) });
    s.upsertCompany({ guid: "g", name: "Acme", booksFrom: "20260401" });
    s.writeBatch({ company_guid: "g", entity: "vouchers", max_alter_id: 1, records: [{ guid: "a", voucher_number: "1", voucher_type: "Sales", alter_id: 1, date: "20260510", inventory_entries: [{ stock_item_name: "Pipe" }] }] as never });
    for (const d of ["20260331", "20260430", "20260531"]) s.saveStockValue("g", d, new Map());
    s.removeVouchers("g", ["a"]);
    expect(s.stockValueDates("g")).toEqual(["20260331", "20260430"]);
    s.close();
  });
  it("the update removes the double rows that are already there, keeping the newest", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    migrate(db, MIGRATIONS.slice(0, 7));
    db.exec(`INSERT INTO companies (id, guid, name) VALUES (1, 'g', 'A'), (2, 'h', 'B');
      INSERT INTO vouchers (id, company_id, guid, alter_id, voucher_number, voucher_type) VALUES (1,1,'a',1,'5','Sales'), (2,1,'a',2,'6','Sales'), (3,1,'',1,'7','Sales'), (4,1,'',2,'8','Sales'), (5,2,'a',1,'5','Sales');
      INSERT INTO voucher_ledger_entries (company_id, voucher_id, ledger_name) VALUES (1, 1, 'Ravi')`);
    migrate(db, MIGRATIONS);
    expect(db.prepare("SELECT id FROM vouchers ORDER BY id").all()).toEqual([{ id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }]);
    expect(db.prepare("SELECT count(*) AS n FROM voucher_ledger_entries").get()).toEqual({ n: 0 });
  });
});

describe("numbers that start again every year", () => {
  const old = (n: number): V[] => many(n).map((v) => ({ ...v, guid: `old${v.guid}`, date: v.date.replace("2026", "2025"), alter: v.alter + 1000 }));

  it("both years' vouchers are stored", async () => {
    const h = setup([...many(5), ...old(5)]);
    await h.start();
    expect(h.guids()).toHaveLength(10);
    h.stop();
  });

  it("vouchers lost by an earlier version are read again: only those, in small slices, once", async () => {
    const h = setup([...many(30), ...old(100), { guid: "po", no: "PO1", type: "Purchase Order", date: "20250503", alter: 9000 }]);
    await h.start();
    h.s.removeVouchers("g", [...old(100).map((v) => v.guid), "po"]);
    h.t.sent.length = 0;
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.guids()).toHaveLength(131);
    expect(h.s.selectAll("SELECT guid FROM purchase_orders")).toEqual([{ guid: "po" }]);
    const ranges = h.t.sent.filter((x) => x.includes("Narration")).map((x) => /AlterID >= (\d+) And \$AlterID &lt;= (\d+)/.exec(x)).filter((m) => m !== null && Number(m[2]) < 1e9).map((m) => [Number(m![1]), Number(m![2])] as const);
    expect(ranges.length).toBeGreaterThan(2);
    for (const [a, b] of ranges) {
      expect(a).toBeGreaterThan(1000);
      expect(b - a).toBeLessThan(DEFAULTS.maxRecords);
    }
    h.t.sent.length = 0;
    await h.clock.advance(HOUR + DEFAULTS.steadyPollMs);
    expect(h.t.sent.filter((x) => x.includes("Narration") && /AlterID >= 1\d\d\d /.test(x) && !x.includes("&lt;= 9007"))).toEqual([]);
    h.stop();
  });

  it("the update keeps every voucher line and the links, and a broken link undoes it all", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    migrate(db, MIGRATIONS.slice(0, 7));
    db.exec(`INSERT INTO companies (id, guid, name) VALUES (1, 'g', 'A');
      INSERT INTO vouchers (id, company_id, guid, alter_id, voucher_number, voucher_type, date, narration) VALUES (7,1,'a',1,'5','Sales','20260501','note');
      INSERT INTO voucher_ledger_entries (company_id, voucher_id, ledger_name, amount) VALUES (1, 7, 'Ravi', 50);
      INSERT INTO voucher_inventory_entries (company_id, voucher_id, stock_item_name) VALUES (1, 7, 'Pipe');
      INSERT INTO gst_details (company_id, voucher_id, hsn_code) VALUES (1, 7, '84');
      INSERT INTO purchase_orders (id, company_id, guid, voucher_number) VALUES (3, 1, 'p', 'PO1');
      INSERT INTO purchase_order_items (company_id, purchase_order_id, stock_item_name) VALUES (1, 3, 'Pipe')`);
    const indexes = (): unknown[] => db.prepare("SELECT name FROM sqlite_master WHERE type IN ('index', 'trigger') AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    const before = indexes() as { name: string }[];
    migrate(db, MIGRATIONS);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.prepare("SELECT id, narration, date FROM vouchers").all()).toEqual([{ id: 7, narration: "note", date: "20260501" }]);
    for (const t of ["voucher_ledger_entries", "voucher_inventory_entries", "gst_details", "purchase_order_items"]) expect(db.prepare(`SELECT count(*) AS n FROM ${t}`).get()).toEqual({ n: 1 });
    const after = (indexes() as { name: string }[]).map((x) => x.name);
    for (const { name } of before) expect(after).toContain(name);
    expect(after.filter((n) => n.startsWith("tmp_"))).toEqual([]);
    db.exec("DELETE FROM vouchers");
    expect(db.prepare("SELECT count(*) AS n FROM voucher_ledger_entries").get()).toEqual({ n: 0 });

    const bad = new Database(":memory:");
    bad.pragma("foreign_keys = ON");
    const list = [{ version: 1, sql: "CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p INTEGER REFERENCES p (id)); INSERT INTO p VALUES (1); INSERT INTO c VALUES (1)" }];
    migrate(bad, list);
    expect(() => migrate(bad, [...list, { version: 2, rebuild: true, sql: "DELETE FROM p" }])).toThrow(/lose their parent/);
    expect(bad.prepare("SELECT count(*) AS n FROM p").get()).toEqual({ n: 1 });
    expect(bad.pragma("foreign_keys", { simple: true })).toBe(1);
  });
});
