import { describe, expect, it } from "vitest";
import { formatCurrency } from "@/lib/data";

describe("formatCurrency (legacy numbers)", () => {
  it("compact uses the shared wording", () => {
    expect(formatCurrency(12345678, true)).toBe("₹1.23 crore");
    expect(formatCurrency(450000, true)).toBe("₹4.5 lakh");
  });
  it("small compact keeps Indian grouping", () => expect(formatCurrency(1500, true)).toBe("₹1,500.00"));
  it("float noise is rounded", () => expect(formatCurrency(0.1 + 0.2, true)).toBe("₹0.30"));
  it("huge or invalid numbers do not crash", () => {
    expect(formatCurrency(1e21, true)).toContain("₹");
    expect(formatCurrency(NaN, true)).toBe("—");
  });
  it("full form is unchanged", () => expect(formatCurrency(120000)).toContain("1,20,000"));
});
