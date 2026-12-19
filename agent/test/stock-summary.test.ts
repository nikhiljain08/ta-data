import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseStockSummary } from "../src/tally/balances";

const row = (n: string, q: string, a: string) => `<DSPACCNAME><DSPDISPNAME>${n}</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>${q}</DSPCLQTY><DSPCLRATE></DSPCLRATE><DSPCLAMTA>${a}</DSPCLAMTA></DSPSTKCL></DSPSTKINFO>`;

describe("parseStockSummary", () => {
  it("reads quantity and value, flips the sign and derives the rate", () => {
    const m = parseStockSummary(`<ENVELOPE>${row("Cement &amp; Co", "4.00 PCS", "-1000.00")}${row("Bolt", "", "")}${row("Pipe", "2.50 MTR", "-5137.92")}</ENVELOPE>`);
    expect(m.get("Cement & Co")).toEqual({ quantity: "4", value: "1000", rate: "250.0000" });
    expect(m.get("Bolt")).toEqual({ quantity: "0", value: "0", rate: "0" });
    expect(m.get("Pipe")?.value).toBe("5137.92");
  });
  it("keeps a credit (negative stock) as negative", () => {
    expect(parseStockSummary(`<E>${row("X", "1.00 NOS", "50.00")}</E>`).get("X")?.value).toBe("-50");
  });
  it("an empty or unrelated reply gives nothing", () => {
    expect(parseStockSummary("<ENVELOPE></ENVELOPE>").size).toBe(0);
  });
  const real = "C:/Users/debaj/AppData/Local/Temp/claude/s/316416318002/scratchpad/stock-summary.xml";
  it.skipIf(!existsSync(real))("reads the real H. S. CONTRACTS export", () => {
    const m = parseStockSummary(readFileSync(real, "utf8"));
    expect(m.size).toBeGreaterThan(2000);
    expect(m.get("Plywood")?.value).toBe("1854764.99");
  });
});
