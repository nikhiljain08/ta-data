import { describe, expect, it } from "vitest";
import { formatAgo, formatTallyDate, freshnessLevel, parseTallyDate } from "@/lib/format/date";

const now = new Date("2026-12-20T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000, H = 3_600_000, D = 86_400_000;

describe("tally dates", () => {
  it("formats valid dates", () => {
    expect(formatTallyDate("20260401")).toBe("01 Apr 2026");
    expect(formatTallyDate("20240229")).toBe("29 Feb 2024");
    expect(parseTallyDate("20260401")).toEqual({ y: 2026, m: 4, d: 1 });
  });
  it("rejects invalid dates", () => {
    for (const v of ["20230229", "00000000", "20261340", "", null, undefined, "2026-04-01"])
      expect(formatTallyDate(v)).toBe("—");
  });
});

describe("formatAgo", () => {
  it("gives short ages", () => {
    expect(formatAgo(ago(30_000), now)).toBe("just now");
    expect(formatAgo(ago(5 * MIN), now)).toBe("5 min ago");
    expect(formatAgo(ago(3 * H), now)).toBe("3 h ago");
    expect(formatAgo(ago(2 * D), now)).toBe("2 d ago");
  });
  it("handles future, null, garbage", () => {
    expect(formatAgo(ago(-5 * MIN), now)).toBe("just now");
    expect(formatAgo(null, now)).toBe("never");
    expect(formatAgo("nope", now)).toBe("never");
  });
});

describe("freshnessLevel", () => {
  it("fresh under 6 h", () => {
    expect(freshnessLevel(ago(5 * H), now)).toBe("fresh");
    expect(freshnessLevel(ago(7 * H), now)).toBe("stale");
    expect(freshnessLevel(null, now)).toBe("never");
  });
});
