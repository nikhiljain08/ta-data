import { describe, expect, it } from "vitest";
import { compare, snapshot, STEPS } from "../scripts/plan0/watch";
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
});
