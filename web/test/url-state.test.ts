import { describe, expect, it } from "vitest";
import { mergeParams, pickOne } from "@/lib/url-state";

describe("mergeParams", () => {
  it("removes null", () => expect(mergeParams("a=1&b=2", { b: null })).toBe("a=1"));
  it("encodes space", () => expect(mergeParams("", { q: "x y" })).toBe("q=x+y"));
  it("empty removes", () => expect(mergeParams("q=a", { q: "" })).toBe(""));
  it("keeps others", () => expect(mergeParams("a=1", { b: "2" })).toBe("a=1&b=2"));
});
describe("pickOne", () => {
  const ok = ["all", "sales"] as const;
  it("bad value falls back", () => expect(pickOne("zzz", ok, "all")).toBe("all"));
  it("good value kept", () => expect(pickOne("sales", ok, "all")).toBe("sales"));
  it("null falls back", () => expect(pickOne(null, ok, "all")).toBe("all"));
});
