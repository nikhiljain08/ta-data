import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lineSum, Monitor, readAll, Stopped, type Event } from "../scripts/plan0/monitor";
import { assertExportOnly } from "../src/tally/guard";
import { TallyAppError } from "../src/tally/errors";

interface V { g: string; a: number; no: string; date?: string; to?: string; amt?: string; narr?: string }
const line = (l: string, a: string): string => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${l}</LEDGERNAME><AMOUNT>${a}</AMOUNT></ALLLEDGERENTRIES.LIST>`;

/** A small Tally: vouchers and ledgers that a test edits, and answers to exactly the requests the monitor sends. */
class FakeTally {
  vouchers: V[] = [];
  ledgers = [{ g: "L-ravi", a: 1, n: "Ravi", p: "Sundry Debtors" }, { g: "L-sales", a: 2, n: "Sales", p: "Sales Accounts" }];
  balance: Record<string, Record<string, string>> = { "Sundry Debtors": { Ravi: "-5" }, "Sales Accounts": { Sales: "5" } };
  sent: string[] = [];
  wide: () => string = () => "";
  send = async (xml: string): Promise<string> => {
    assertExportOnly(xml);
    this.sent.push(xml);
    const wrap = (s: string): string => `<ENVELOPE><BODY><DATA><COLLECTION>${s}</COLLECTION></DATA></BODY></ENVELOPE>`;
    const g = /<GROUPNAME>([^<]*)</.exec(xml)?.[1];
    if (g !== undefined) return `<ENVELOPE>${Object.entries(this.balance[g] ?? {}).map(([n, v]) => `<DSPACCNAME><DSPDISPNAME>${n}</DSPDISPNAME></DSPACCNAME><DSPACCINFO><DSPCLDRAMT><DSPCLDRAMTA>${v}</DSPCLDRAMTA></DSPCLDRAMT></DSPACCINFO>`).join("")}</ENVELOPE>`;
    const m = /AlterID >= (\d+) And \$AlterID &lt;= (\d+)/.exec(xml);
    const inRange = (x: { a: number }): boolean => m === null || (x.a >= Number(m[1]) && x.a <= Number(m[2]));
    if (xml.includes("*") || xml.includes("<TYPE>Object</TYPE>")) return wrap(this.wide());
    if (xml.includes("TSIsPO")) return wrap("");
    const light = xml.includes("<FETCH>AlterID</FETCH>");
    if (xml.includes("<TYPE>Voucher</TYPE>")) {
      if (xml.includes("<FETCH>GUID, AlterID, Date</FETCH>")) return wrap(this.vouchers.map((v) => `<VOUCHER><GUID>${v.g}</GUID><ALTERID>${v.a}</ALTERID><DATE>${v.date ?? "20260501"}</DATE></VOUCHER>`).join(""));
      if (m === null) throw new Error("all vouchers at once");
      expect(Number(m[2]) - Number(m[1])).toBeLessThan(60);
      return wrap(this.vouchers.filter(inRange).map((v) => `<VOUCHER VCHTYPE="Sales"><GUID>${v.g}</GUID><ALTERID>${v.a}</ALTERID><DATE>${v.date ?? "20260501"}</DATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>${v.no}</VOUCHERNUMBER><NARRATION>${v.narr ?? ""}&#4;</NARRATION>${line(v.to ?? "Ravi", `-${v.amt ?? "5"}`)}${line("Sales", v.amt ?? "5")}</VOUCHER>`).join(""));
    }
    if (xml.includes("<TYPE>Ledger</TYPE>")) return wrap(this.ledgers.filter(inRange).map((l) => (light ? `<LEDGER NAME="${l.n}"><ALTERID>${l.a}</ALTERID></LEDGER>` : `<LEDGER NAME="${l.n}"><GUID>${l.g}</GUID><ALTERID>${l.a}</ALTERID><PARENT>${l.p}</PARENT></LEDGER>`)).join(""));
    return wrap("");
  };
}

let dir = "";
let t: FakeTally;
let m: Monitor;
const open = (more: Partial<ConstructorParameters<typeof Monitor>[0]> = {}): Monitor => new Monitor({ send: t.send, db: join(dir, "s.db"), company: "Copy", from: "20260401", to: "20270331", ...more });
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mon-"));
  t = new FakeTally();
  t.vouchers = Array.from({ length: 30 }, (_, i) => ({ g: `V-${i}`, a: i + 10, no: String(i) }));
  m = open();
});
afterEach(() => { m.close(); rmSync(dir, { recursive: true, force: true }); });
const kinds = (e: Event[]): string[] => e.map((x) => `${x.type} ${x.kind} ${x.key}`.trim());
const since = async (): Promise<Event[]> => { const n = m.events().at(-1)?.id ?? 0; await m.look(); return m.events(n); };

describe("tally:monitor", () => {
  it("the first look is not news, and nothing changed means no events", async () => {
    await m.look();
    await m.look();
    expect(m.events()).toEqual([]);
    expect(m.unread()).toEqual({ read: 30, all: 30 });
  });
  it("tells an edit with old and new values, a new voucher, and a deletion with its last copy", async () => {
    await m.look();
    t.vouchers[3] = { ...(t.vouchers[3] as V), a: 50, amt: "9", narr: "fixed" };
    t.vouchers.push({ g: "V-new", a: 51, no: "99" });
    t.vouchers = t.vouchers.filter((v) => v.g !== "V-7");
    const e = await since();
    expect(kinds(e).sort()).toEqual(["changed vouchers V-3", "gone vouchers V-7", "new vouchers V-new"]);
    const c = e.find((x) => x.type === "changed")?.detail as { diff: object; alterBefore: number };
    expect(c.alterBefore).toBe(13);
    expect(c.diff).toEqual({ NARRATION: ["", "fixed"], "ALLLEDGERENTRIES.LIST[1]/AMOUNT": ["-5", "-9"], "ALLLEDGERENTRIES.LIST[2]/AMOUNT": ["5", "9"] });
    expect((e.find((x) => x.type === "gone")?.detail["fields"] as Record<string, string>)["ALLLEDGERENTRIES.LIST[1]/LEDGERNAME"]).toBe("Ravi");
  });
  it("sees a ledger rename, and a voucher that changed without a new AlterID", async () => {
    await m.look();
    t.ledgers[0] = { g: "L-ravi", a: 60, n: "Ravi Kumar", p: "Sundry Debtors" };
    t.vouchers = t.vouchers.map((v) => ({ ...v, to: "Ravi Kumar" }));
    for (let i = 0; i < 4; i++) await m.look();
    const e = m.events();
    expect(e.filter((x) => x.type === "changed" && x.kind === "ledgers")).toHaveLength(1);
    expect(e.filter((x) => x.type === "problem" && x.kind === "vouchers")).toHaveLength(30);
    expect(m.report()).toMatch(/30 x vouchers: changed, but its AlterID did not change \(ALLLEDGERENTRIES\.LIST\/LEDGERNAME\)/);
  });
  it("a change of period is one event, and the way back is one too", async () => {
    await m.look();
    const all = t.vouchers;
    t.vouchers = all.slice(0, 5);
    expect(kinds(await since())).toEqual(["many gone vouchers"]);
    t.vouchers = all;
    expect(kinds(await since())).toEqual(["many back vouchers"]);
  });
  it("a closed company (empty lists) is never read as deletions", async () => {
    await m.look();
    t.vouchers = [];
    t.ledgers = [];
    expect(await since()).toEqual([]);
  });
  it("a restored backup: AlterIDs going down and used again are problems", async () => {
    await m.look();
    t.vouchers[29] = { ...(t.vouchers[29] as V), a: 80 };
    await m.look();
    t.vouchers[29] = { ...(t.vouchers[29] as V), a: 39 };
    t.vouchers.push({ g: "V-after", a: 40, no: "40" });
    const e = await since();
    const what = e.filter((x) => x.type === "problem").map((x) => x.detail["what"]);
    expect(what).toContain("its AlterID went down");
    expect(what).toContain("a new record got an AlterID that is not higher than all before it");
  });
  it("a balance that moved is explained by a voucher, or it is a problem", async () => {
    await m.look();
    t.vouchers.push({ g: "V-n", a: 50, no: "50" });
    t.balance["Sundry Debtors"] = { Ravi: "-10" };
    t.balance["Sales Accounts"] = { Sales: "10" };
    await m.look();
    await m.look();
    expect(m.events().filter((x) => x.type === "balance")).toHaveLength(2);
    expect(m.report()).not.toContain("no recorded change explains it");
    t.balance["Sundry Debtors"] = {};
    for (let i = 0; i < 4; i++) await m.look();
    expect(m.events().at(-1)?.detail).toMatchObject({ before: "-10", after: "0" });
    expect(m.report()).toContain("no recorded change explains it");
  });
  it("goes on after a restart, and sees what changed while it was off", async () => {
    await m.look();
    m.close();
    t.vouchers = t.vouchers.slice(1);
    m = open();
    await m.look();
    expect(kinds(m.events())).toEqual(["gone vouchers V-0"]);
  });
  it("a big company is read a little at a time, and a change that waits is not lost", async () => {
    t.vouchers = Array.from({ length: 3000 }, (_, i) => ({ g: `V-${i}`, a: i + 10, no: String(i) }));
    m.close();
    m = open({ changeReads: 2, oldReads: 1 });
    await m.look();
    expect(m.unread().read).toBeLessThan(100);
    t.vouchers = t.vouchers.map((v, i) => (i < 200 ? { ...v, a: 5000 + i } : v));
    for (let i = 0; i < 6; i++) await m.look();
    expect(m.events().filter((e) => e.type === "changed")).toHaveLength(200);
    expect(m.events().every((e) => e.detail["unknownBefore"] === true)).toBe(true);
  });
  it("one problem repeated many times does not hide the rest", async () => {
    const said: string[] = [];
    m.close();
    m = open({ say: (l) => said.push(l) });
    await m.look();
    t.vouchers = t.vouchers.map((v) => ({ ...v, to: "Other" }));
    await m.look();
    expect(said.filter((l) => l.includes("AlterID did not change"))).toHaveLength(3);
    const r = m.report();
    expect(r).toContain("30 x vouchers: changed, but its AlterID did not change");
    expect(r.split("TIMELINE")[1]).not.toContain("problem");
  });
  it("the report has no names or amounts", async () => {
    await m.look();
    t.vouchers[0] = { ...(t.vouchers[0] as V), a: 90, amt: "77123", narr: "secret words" };
    t.vouchers = t.vouchers.filter((v) => v.g !== "V-9");
    t.balance["Sundry Debtors"] = { Ravi: "-77123" };
    await m.look();
    expect(m.events().length).toBeGreaterThan(2);
    expect(m.report()).not.toMatch(/Ravi|Sales\b|77123|secret|Sundry/);
  });
  it("a cut-off answer stops the look, never deletes", async () => {
    await m.look();
    const good = t.send;
    m.close();
    m = open({ send: async (x) => (x.includes("GUID, AlterID, Date") ? "<ENVELOPE><VOUCHER><GUID>V-1</GUID><ALTERID>11</ALTERID></VOUCHER>" : good(x)) });
    await expect(m.look()).rejects.toThrow();
    expect(m.events()).toEqual([]);
  });

  describe("every field", () => {
    it("is never asked without the switch", async () => {
      await m.look();
      expect(t.sent.some((x) => x.includes("*") || x.includes("<TYPE>Object</TYPE>"))).toBe(false);
    });
    it("shows fields the app does not read", async () => {
      m.close();
      m = open({ allFields: true });
      t.wide = () => `<VOUCHER><GUID>x</GUID><REFERENCE>R1</REFERENCE><UDF:LORRY.LIST><UDF:LORRY>KA01</UDF:LORRY></UDF:LORRY.LIST></VOUCHER><LEDGER NAME="Ravi"><CREDITLIMIT>9</CREDITLIMIT></LEDGER>`;
      await m.look();
      const r = m.report();
      expect(r).toMatch(/vouchers \(\d+\): .*REFERENCE.*UDF:LORRY\.LIST\/UDF:LORRY/);
      expect(r).toMatch(/ledgers \(\d+\): .*CREDITLIMIT/);
      expect(r).not.toContain("KA01");
    });
    it("one failure ends it for that kind, also after a crash in the middle and a restart", async () => {
      m.close();
      m = open({ allFields: true });
      t.wide = () => { throw new TallyAppError("other" as never, "no"); };
      await m.look();
      const asked = (): number => t.sent.filter((x) => x.includes("*")).length;
      expect(asked()).toBe(1);
      await m.look();
      expect(asked()).toBe(1);
      m.db.prepare("DELETE FROM meta WHERE k LIKE 'blocked:%'").run();
      m.db.prepare("INSERT INTO meta (k, v) VALUES ('asking', 'vouchers') ON CONFLICT (k) DO UPDATE SET v = 'vouchers'").run();
      m.close();
      m = open({ allFields: true });
      expect(m.meta("blocked:vouchers")).toBe("1");
    });
    it("stopping the tool is not a failure", async () => {
      m.close();
      m = open({ allFields: true });
      t.wide = () => { throw new Stopped(); };
      await expect(m.look()).rejects.toThrow(Stopped);
      expect(m.meta("blocked:vouchers")).toBeNull();
      expect(m.meta("asking")).toBe("");
    });
  });

  it("reads broken characters, and adds lines exactly", () => {
    expect(readAll("<ENVELOPE><LEDGER NAME='A&#4;'><X>1</X><X>2</X></LEDGER></ENVELOPE>", "LEDGER")).toEqual([{ "@NAME": "A", "X[1]": "1", "X[2]": "2" }]);
    const k = (i: number): string => `ALLLEDGERENTRIES.LIST[${i}]/AMOUNT`;
    expect(lineSum({ [k(1)]: "-0.10", [k(2)]: "-0.2", [k(3)]: "0.30" })).toBe(0n);
    expect(lineSum({ [k(1)]: "-0.10" })).toBe(-100000n);
    expect(lineSum({ [k(1)]: "$ 10 @ 80" })).toBeNull();
  });
});
