import { describe, expect, it } from "vitest";
import { csvFileName, toCsv } from "@/lib/csv";

const lines = (s: string) => s.replace("\uFEFF", "").split("\r\n");

describe("toCsv", () => {
  it("starts with BOM and uses CRLF", () => {
    const s = toCsv(["a", "b"], [["1", "2"]]);
    expect(s[0]).toBe("\uFEFF");
    expect(lines(s)).toEqual(["a,b", "1,2", ""]);
  });
  it("quotes commas, quotes, newlines", () => {
    expect(lines(toCsv(["x"], [['He said "hi", ok']]))[1]).toBe('"He said ""hi"", ok"');
    expect(toCsv(["x"], [["a\nb"]])).toContain('"a\nb"');
  });
  it("keeps non-ascii", () => expect(toCsv(["x"], [["₹ नमस्ते"]])).toContain("₹ नमस्ते"));
  it("blocks formulas in text", () => {
    expect(lines(toCsv(["x"], [['=HYPERLINK("x")']]))[1]).toBe(`"'=HYPERLINK(""x"")"`);
    expect(lines(toCsv(["x"], [["-2+3"]]))[1]).toBe("'-2+3");
  });
  it("keeps real negative numbers", () => expect(lines(toCsv(["x"], [[-5]]))[1]).toBe("-5"));
  it("null is empty", () => expect(lines(toCsv(["x", "y"], [[null, undefined]]))[1]).toBe(","));
  it("header only", () => expect(lines(toCsv(["a"], []))).toEqual(["a", ""]));
});
describe("csvFileName", () => {
  it("dates the name", () => expect(csvFileName("ledgers", new Date("2026-12-21T00:00:00Z"))).toBe("ledgers-2026-12-21.csv"));
});
