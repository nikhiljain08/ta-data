import { describe, expect, it } from "vitest";
import { countRows } from "@/lib/welcome-text";

describe("countRows", () => {
  it("keeps non-zero counts in a fixed order, drops the rest", () => {
    expect(countRows({ vouchers: 9, ledgers: 4, godowns: 0, companies: 2, junk: "x" as unknown as number })).toEqual([
      { key: "companies", count: 2 }, { key: "ledgers", count: 4 }, { key: "vouchers", count: 9 },
    ]);
  });
  it("handles missing", () => expect(countRows(undefined)).toEqual([]));
});
