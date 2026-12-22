import { describe, expect, it } from "vitest";
import { BigReader, compare, shorten, snapshot, STEPS } from "../scripts/plan0/watch";
import { assertExportOnly } from "../src/tally/guard";

const wrap = (s: string): string => `<ENVELOPE><BODY><DATA><COLLECTION>${s}</COLLECTION></DATA></BODY></ENVELOPE>`;
const v = (guid: string, alter: number, no: string, ledger = "Ravi"): string => `<VOUCHER><GUID>${guid}</GUID><ALTERID>${alter}</ALTERID><DATE>20260501</DATE><VOUCHERNUMBER>${no}</VOUCHERNUMBER><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><ALLLEDGERENTRIES.LIST><LEDGERNAME>${ledger}</LEDGERNAME><AMOUNT>-5</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>`;
const tally = (vouchers: string, closing = "-5") => {
  const sent: string[] = [];
  return { sent, send: async (xml: string): Promise<string> => {
    assertExportOnly(xml);
    sent.push(xml);
    if (xml.includes("<TYPE>Voucher</TYPE>")) return wrap(vouchers);
    if (xml.includes("<TYPE>Ledger</TYPE>")) return wrap('<LEDGER NAME="Ravi"><GUID>l1</GUID><ALTERID>4</ALTERID><PARENT>Sundry Debtors</PARENT></LEDGER>');
    if (xml.includes("Group Summary")) return `<ENVELOPE><DSPACCNAME><DSPDISPNAME>Ravi</DSPDISPNAME></DSPACCNAME><DSPACCINFO><DSPCLDRAMT><DSPCLDRAMTA>${closing}</DSPCLDRAMTA></DSPCLDRAMT><DSPCLCRAMT><DSPCLCRAMTA></DSPCLCRAMTA></DSPCLCRAMT></DSPACCINFO></ENVELOPE>`;
    return wrap("");
  } };
};
const snap = (t: ReturnType<typeof tally>) => snapshot(t.send, "Dummy", "20260401", "20270331");

describe("tally:watch", () => {
  it("tells what is gone, new and changed, and the AlterIDs", async () => {
    const a = await snap(tally(v("a", 1, "1") + v("b", 9, "2")));
    const out = compare(a, await snap(tally(v("a", 10, "7") + v("c", 11, "2"), "-8"))).join("\n");
    expect(out).toMatch(/GONE {5}vouchers b .*alter_id=9/);
    expect(out).toMatch(/NEW {6}vouchers c/);
    expect(out).toMatch(/voucher_number: 1 {2}-> {2}7/);
    expect(out).toMatch(/closing: -5 {2}-> {2}-8/);
    expect(out).toContain("highest AlterID of vouchers: 9 -> 11");
    expect(out).not.toContain("!!");
  });
  it("warns when something changed but its AlterID did not, and when the highest went down", async () => {
    const a = await snap(tally(v("a", 1, "1") + v("b", 9, "2")));
    const out = compare(a, await snap(tally(v("a", 1, "1", "Ravi Kumar")))).join("\n");
    expect(out).toContain("AlterID did NOT change");
    expect(out).toContain("9 -> 1  !! went DOWN");
  });
  it("nothing changed: only the highest AlterIDs are told", async () => {
    const t = tally(v("a", 1, "1"));
    expect(compare(await snap(t), await snap(t)).every((l) => l.startsWith("highest"))).toBe(true);
    expect(STEPS.length).toBeGreaterThan(10);
  });
  it("refuses a big company after one light request", async () => {
    const t = tally(Array.from({ length: 501 }, (_, i) => v(`g${i}`, i + 1, String(i))).join(""));
    await expect(snap(t)).rejects.toThrow(/501 vouchers/);
    expect(t.sent).toHaveLength(1);
  });

  it("a big company: light lists, small slices, and still sees gone, changed and a silent rename", async () => {
    let books = Array.from({ length: 1000 }, (_, i) => ({ g: `g${i}`, a: i + 1, n: String(i), l: "Ravi" }));
    const t = tally("");
    const send = async (xml: string): Promise<string> => {
      if (!xml.includes("<TYPE>Voucher</TYPE>")) return t.send(xml);
      assertExportOnly(xml);
      t.sent.push(xml);
      const m = /AlterID >= (\d+) And \$AlterID &lt;= (\d+)/.exec(xml);
      if (m) expect(Number(m[2]) - Number(m[1])).toBeLessThan(60);
      else expect(xml).toContain("<FETCH>GUID, AlterID, Date</FETCH>");
      return wrap(books.filter((b) => !m || (b.a >= Number(m[1]) && b.a <= Number(m[2]))).map((b) => v(b.g, b.a, b.n, b.l)).join(""));
    };
    const r = new BigReader(send, "Copy", "20260401", "20270331");
    const a = await r.snapshot();
    expect(r.ledgers()).toEqual(["Ravi"]);
    expect(compare(a, await r.snapshot()).every((l) => l.startsWith("highest"))).toBe(true);
    books = books.filter((b) => b.g !== "g5").map((b) => (b.g === "g7" ? { ...b, a: 2000, n: "X" } : b.g === "g999" ? { ...b, l: "Ravi Kumar" } : b));
    const out = compare(a, await r.snapshot());
    expect(out.filter((l) => /^(GONE|NEW|CHANGED)/.test(l)).map((l) => l.split(/\s+/).slice(0, 3).join(" ")).sort()).toEqual(["CHANGED vouchers g7", "CHANGED vouchers g999", "GONE vouchers g5"]);
    expect(out.join("\n")).toContain("AlterID did NOT change");
    expect(t.sent.length).toBeLessThan(30);
  });
  it("a cut-off list is refused, never read as deletions", async () => {
    const r = new BigReader(async () => `<ENVELOPE>${v("a", 1, "1")}`, "Copy", "20260401", "20270331");
    await expect(r.snapshot()).rejects.toThrow(/cut off/);
  });
  it("long results are shortened, with the full number", () => {
    const out = shorten([...Array.from({ length: 900 }, (_, i) => `GONE     vouchers ${i}`), "highest AlterID of vouchers: 9 -> 9"]);
    expect(out).toHaveLength(27);
    expect(out[0]).toContain("900 in all");
  });
});
