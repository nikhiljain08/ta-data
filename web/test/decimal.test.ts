import { describe, expect, it } from "vitest";
import { compareDecimal, isZeroDecimal, unsigned } from "@/lib/decimal";
import { formatQty } from "@/lib/format/quantity";

describe("isZeroDecimal", () => {
  it.each(["0", "0.00", "-0.000", "", null, undefined])("%s is zero", (v) => expect(isZeroDecimal(v)).toBe(true));
  it.each(["0.01", "-5", "100"])("%s is not zero", (v) => expect(isZeroDecimal(v)).toBe(false));
});

describe("compareDecimal", () => {
  it("compares exactly, no floats", () => {
    expect(compareDecimal("0.1", "0.10")).toBe(0);
    expect(compareDecimal("9007199254740993.01", "9007199254740993.02")).toBeLessThan(0);
    expect(compareDecimal("-2", "1")).toBeLessThan(0);
    expect(compareDecimal("-1.5", "-1.25")).toBeLessThan(0);
    expect(compareDecimal("100", "99.99")).toBeGreaterThan(0);
  });
  it("unparsable sorts as zero", () => expect(compareDecimal("x", "0")).toBe(0));
});

describe("unsigned", () => {
  it("drops a leading minus", () => {
    expect(unsigned("-12.50")).toBe("12.50");
    expect(unsigned("12.50")).toBe("12.50");
    expect(unsigned(null)).toBe("");
  });
});

describe("formatQty", () => {
  it("groups the Indian way and trims trailing zeros", () => {
    expect(formatQty("1250")).toBe("1,250");
    expect(formatQty("123456.500")).toBe("1,23,456.5");
    expect(formatQty("12.0000")).toBe("12");
    expect(formatQty("-3.250")).toBe("-3.25");
  });
  it("keeps up to four decimals", () => expect(formatQty("0.12345")).toBe("0.1235"));
  it("dash for nothing", () => {
    expect(formatQty(null)).toBe("—");
    expect(formatQty("abc")).toBe("—");
  });
});
