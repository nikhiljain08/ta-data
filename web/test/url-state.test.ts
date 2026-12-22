import { describe, expect, it } from "vitest";
import { mergeParams, parseListState, pickOne } from "@/lib/url-state";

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

describe("parseListState", () => {
  const o = { sortable: ["date", "amount"], defaultSort: "date", defaultDir: "desc" as const };
  const p = (s: string, opt: Parameters<typeof parseListState>[1] = o) => parseListState(new URLSearchParams(s), opt);
  it("defaults", () => expect(p("")).toEqual({ q: "", sort: "date", dir: "desc", page: 0, pageSize: 50 }));
  it("page is 1-based in the URL, 0-based in state", () => {
    expect(p("page=1").page).toBe(0);
    expect(p("page=3").page).toBe(2);
  });
  it("bad page falls back to first", () => {
    for (const bad of ["abc", "0", "-4", "2.5", "1e9", ""]) expect(p(`page=${bad}`).page).toBe(0);
  });
  it("unknown sort -> default", () => expect(p("sort=zzz&dir=asc")).toMatchObject({ sort: "date", dir: "asc" }));
  it("known sort, no dir -> asc", () => expect(p("sort=amount")).toMatchObject({ sort: "amount", dir: "asc" }));
  it("bad dir -> default direction", () => {
    expect(p("dir=up").dir).toBe("desc");
    expect(p("sort=amount&dir=up").dir).toBe("asc");
  });
  it("q is trimmed and capped at 100", () => {
    expect(p("q=%20%20abc%20").q).toBe("abc");
    expect(p(`q=${"x".repeat(150)}`).q).toHaveLength(100);
  });
  it("pageSize must be an allowed size", () => {
    expect(p("pageSize=100").pageSize).toBe(100);
    expect(p("pageSize=7").pageSize).toBe(50);
    expect(p("pageSize=9999").pageSize).toBe(50);
  });
  it("defaultDir defaults to asc", () => expect(p("", { sortable: ["a"], defaultSort: "a" }).dir).toBe("asc"));
});
