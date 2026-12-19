import { describe, expect, it } from "vitest";
import { isoDate, normalizeVoucherType, num } from "../src/lib/local/adapt";

describe("agent adapter", () => {
  it("reads decimal strings as numbers and bad values as 0", () => {
    expect(num("10.50")).toBe(10.5);
    expect(num("x")).toBe(0);
    expect(num(null)).toBe(0);
  });
  it("turns Tally dates into ISO dates", () => {
    expect(isoDate("20260815")).toBe("2026-08-15");
    expect(isoDate("")).toBe("");
  });
  it("maps voucher types to the five the pages know", () => {
    expect(normalizeVoucherType("Sales Return")).toBe("sales");
    expect(normalizeVoucherType("Debit Note")).toBe("purchase");
    expect(normalizeVoucherType("Contra")).toBe("journal");
    expect(normalizeVoucherType("Something Else")).toBe("journal");
  });
});
