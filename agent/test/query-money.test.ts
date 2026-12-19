import { describe, expect, it } from "vitest";
import { formatScaled, parseScaledText, sumScaled } from "../src/main/query/money";

describe("formatScaled: exact decimal text from value x 10000", () => {
  it.each([
    [0n, "0.00"],
    [15000n, "1.50"],
    [10_000_000n, "1000.00"],
    [12_345_678n, "1234.5678"],
    [1n, "0.0001"],
    [-1n, "-0.0001"],
    [-5_000n, "-0.50"],
    [100n, "0.01"],
    [10_050_000n, "1005.00"],
  ])("%s -> %s", (n, s) => expect(formatScaled(n)).toBe(s));

  it("is exact above 2^53 (no float anywhere)", () => {
    expect(formatScaled(90_071_992_547_409_930_000n)).toBe("9007199254740993.00");
    expect(formatScaled(-(2n ** 62n))).toBe("-461168601842738.7904");
  });
});

describe("parseScaledText", () => {
  it("reads the text SQLite gives for an integer, null as zero", () => {
    expect(parseScaledText("12345")).toBe(12345n);
    expect(parseScaledText("-7")).toBe(-7n);
    expect(parseScaledText(null)).toBe(0n);
  });
  it("rejects anything that is not an integer", () => {
    expect(() => parseScaledText("1.5")).toThrow();
    expect(() => parseScaledText("abc")).toThrow();
  });
});

describe("sumScaled", () => {
  it("adds exactly past the float limit", () => {
    expect(sumScaled([9_007_199_254_740_991n, 2n, 1n])).toBe(9_007_199_254_740_994n);
    expect(sumScaled([])).toBe(0n);
  });
});
