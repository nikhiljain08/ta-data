import { describe, expect, it } from "vitest";
import { parseScope, toKpiRows, toRow } from "../src/lib/local/adapt";
import { listHref, parseListParams } from "../src/lib/local/lists";
import { formatTallyDate } from "../src/lib/local/time";

describe("agent adapter", () => {
  it("turns decimal strings into numbers and hides the numbers of a company that never synced", () => {
    const k = { companyId: 3, name: "A", currency: "INR", hasData: false, lastSyncAt: "2026-01-01T00:00:00Z", sales: "10.50", purchases: "0", receivable: "1", payable: "2", cashBank: "3", stockValue: "4" };
    const [r] = toKpiRows([k, { ...k, hasData: true }].slice(0, 1));
    expect(r).toMatchObject({ company_id: "3", sales: 10.5, last_sync_at: null });
    expect(toKpiRows([{ ...k, hasData: true }])[0]!.last_sync_at).toBe("2026-01-01T00:00:00Z");
  });
  it("stringifies ids", () => expect(toRow({ id: 5, company_id: 2, name: "x" })).toMatchObject({ id: "5", company_id: "2" }));
  it("accepts only all or a plain number as a company", () => {
    expect(parseScope("all")).toBe("all");
    expect(parseScope("12")).toBe(12);
    for (const bad of ["", "abc", "1;2", "-1", "1e3", "0x10", "12345678901"]) expect(parseScope(bad)).toBeNull();
  });
  it("formats Tally dates", () => {
    expect(formatTallyDate("20260815")).toBe("15-08-2026");
    expect(formatTallyDate("")).toBe("-");
  });
  it("list params: 1-based page in the URL, unknown sort dropped, link round-trips", () => {
    const p = parseListParams({ page: "3", sort: "nope", q: " x " }, ["name"]);
    expect(p).toEqual({ page: 2, q: "x", sort: null, dir: "asc" });
    expect(listHref("/b", { page: 2, q: "x", sort: "name", dir: "desc" })).toBe("/b?page=3&q=x&sort=name&dir=desc");
  });
});
