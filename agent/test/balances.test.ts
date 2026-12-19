import { describe, expect, it } from "vitest";
import { parseGroupSummary } from "../src/tally/balances";

const row = (n: string, dr: string, cr: string) =>
  ` <DSPACCNAME>\n  <DSPDISPNAME>${n}</DSPDISPNAME>\n</DSPACCNAME>\n <DSPACCINFO>\n  <DSPCLDRAMT>\n   <DSPCLDRAMTA>${dr}</DSPCLDRAMTA>\n</DSPCLDRAMT>\n  <DSPCLCRAMT>\n   <DSPCLCRAMTA>${cr}</DSPCLCRAMTA>\n</DSPCLCRAMT>\n</DSPACCINFO>\n`;

describe("parseGroupSummary", () => {
  it("reads the real shape from live TallyPrime 7: debit negative, credit positive", () => {
    const m = parseGroupSummary(`<ENVELOPE>\n${row("Test Customer B", "-5000.00", "")}${row("Test Supplier X", "", "4000.00")}</ENVELOPE>`);
    expect(m.get("Test Customer B")).toBe(-5000);
    expect(m.get("Test Supplier X")).toBe(4000);
    expect(m.size).toBe(2);
  });
  it("an empty group, an empty reply and a row with no amounts give nothing or 0", () => {
    expect(parseGroupSummary("<ENVELOPE>\n</ENVELOPE>").size).toBe(0);
    expect(parseGroupSummary("").size).toBe(0);
    expect(parseGroupSummary(`<ENVELOPE>${row("Zero", "", "")}</ENVELOPE>`).get("Zero")).toBe(0);
  });
  it("unescapes names", () => {
    expect(parseGroupSummary(`<ENVELOPE>${row("A &amp; B&apos;s &lt;x&gt;", "-1.00", "")}</ENVELOPE>`).get("A & B's <x>")).toBe(-1);
  });
});
