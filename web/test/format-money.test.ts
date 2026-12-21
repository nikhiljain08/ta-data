import { describe, expect, it } from "vitest";
import { formatCompact, formatDecimal, formatDrCr, formatMoney } from "@/lib/format/money";

describe("formatDecimal", () => {
  it("groups Indian style", () => {
    expect(formatDecimal("1234567.5")).toBe("12,34,567.50");
    expect(formatDecimal("999")).toBe("999.00");
    expect(formatDecimal("0")).toBe("0.00");
  });
  it("keeps every digit of huge numbers", () => {
    expect(formatDecimal("12345678901234567890.12")).toBe("1,23,45,67,89,01,23,45,67,890.12");
  });
  it("rounds half away from zero", () => {
    expect(formatDecimal("1.005")).toBe("1.01");
    expect(formatDecimal("-1.005")).toBe("-1.01");
    expect(formatDecimal("2.5", 0)).toBe("3");
  });
  it("negative zero is plain zero", () => {
    expect(formatDecimal("-0.00")).toBe("0.00");
  });
  it("invalid input gives a dash", () => {
    for (const v of ["", null, undefined, "abc"]) expect(formatDecimal(v)).toBe("—");
  });
});

describe("formatMoney", () => {
  it("adds rupee sign", () => {
    expect(formatMoney("120000")).toBe("₹1,20,000.00");
    expect(formatMoney("-500")).toBe("-₹500.00");
  });
});

describe("formatDrCr", () => {
  it("negative is Dr, positive is Cr", () => {
    expect(formatDrCr("-120000")).toBe("1,20,000.00 Dr");
    expect(formatDrCr("120000")).toBe("1,20,000.00 Cr");
  });
  it("zero has no side", () => {
    expect(formatDrCr("-0.00")).toBe("0.00");
  });
  it("invalid gives a dash", () => {
    expect(formatDrCr("abc")).toBe("—");
  });
});

describe("formatCompact", () => {
  it("uses Cr and L", () => {
    expect(formatCompact("12345678")).toBe("₹1.23 crore");
    expect(formatCompact("450000")).toBe("₹4.5 lakh");
    expect(formatCompact("99999")).toBe("₹99,999.00");
    expect(formatCompact("-12345678")).toBe("-₹1.23 crore");
  });
});
