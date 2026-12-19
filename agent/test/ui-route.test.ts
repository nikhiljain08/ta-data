import { describe, expect, it } from "vitest";
import { hrefFor, parseHash } from "../src/renderer/dashboard/route";

describe("parseHash", () => {
  it("defaults to All companies, overview", () => {
    expect(parseHash("")).toEqual({ scope: "all", page: "overview" });
    expect(parseHash("#/")).toEqual({ scope: "all", page: "overview" });
  });
  it("parses scope, page and detail id", () => {
    expect(parseHash("#/c/3/ledgers")).toEqual({ scope: 3, page: "ledgers" });
    expect(parseHash("#/c/all/vouchers/42")).toEqual({ scope: "all", page: "vouchers", id: 42 });
    expect(parseHash("#/c/2/sync")).toEqual({ scope: 2, page: "sync" });
    expect(parseHash("#/c/2/agent")).toEqual({ scope: 2, page: "agent" });
  });
  it("falls back to overview for anything unknown or malformed", () => {
    expect(parseHash("#/c/abc/ledgers")).toEqual({ scope: "all", page: "overview" });
    expect(parseHash("#/c/1/nope")).toEqual({ scope: 1, page: "overview" });
    expect(parseHash("#/c/1/vouchers/xyz")).toEqual({ scope: 1, page: "vouchers" });
    expect(parseHash("#/c/-4/vouchers")).toEqual({ scope: "all", page: "overview" });
    expect(parseHash("#/c/1/overview/9")).toEqual({ scope: 1, page: "overview" });
  });
});

describe("hrefFor", () => {
  it("round-trips", () => {
    for (const r of [
      { scope: "all" as const, page: "overview" as const },
      { scope: 7, page: "stock-items" as const, id: 5 },
      { scope: "all" as const, page: "purchase-orders" as const },
    ]) expect(parseHash(hrefFor(r))).toEqual(r);
  });
});
