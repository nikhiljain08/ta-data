import { describe, expect, it } from "vitest";
import { needsAttention } from "@/lib/needs-attention";

const co = (over = {}) => ({ name: "Mock Co", hasData: true, cashBank: "1200.00", lastSyncAt: "2026-12-21T00:00:00Z", ...over });
const h = (status: "ok" | "stale" | "failing" | "never", lastError: { message: string } | null = null) => ({ companies: [{ name: "Mock Co", status, lastError }] });

describe("needsAttention", () => {
  it("healthy is empty", () => expect(needsAttention({ companies: [co()], health: h("ok") })).toEqual([]));
  it("failing", () => {
    const r = needsAttention({ companies: [co()], health: h("failing", { message: "TallyTimeout" }) });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ level: "danger", href: "/sync" });
    expect(r[0].text).toContain("Mock Co");
    expect(r[0].text).toContain("Tally took too long to answer");
  });
  it("never", () => expect(needsAttention({ companies: [co({ hasData: false })], health: h("never") })[0].text).toContain("has not synced yet"));
  it("stale", () => expect(needsAttention({ companies: [co()], health: h("stale") })[0].text).toContain("may be out of date"));
  it("overdrawn", () => expect(needsAttention({ companies: [co({ cashBank: "-500.00" })], health: h("ok") })[0].text).toContain("overdrawn"));
  it("zero and positive are fine", () => {
    expect(needsAttention({ companies: [co({ cashBank: "0.00" })], health: null })).toEqual([]);
    expect(needsAttention({ companies: [co({ cashBank: "-0.00" })], health: null })).toEqual([]);
  });
  it("an unreadable sync state is said, not left out", () => expect(needsAttention({ companies: [co()], health: null, healthFailed: true })[0]?.text).toContain("could not be read"));
  it("records that could not be read", () => {
    const x = h("ok");
    expect(needsAttention({ companies: [co()], health: { companies: x!.companies.map((c) => ({ ...c, skipped: 1 })) } })[0]?.text).toContain("1 record from Tally could not be read");
  });
  it("no health still flags overdrawn", () => expect(needsAttention({ companies: [co({ cashBank: "-1.00" })], health: null })).toHaveLength(1));
  it("no data company is not flagged overdrawn", () => expect(needsAttention({ companies: [co({ hasData: false, cashBank: "-5" })], health: null })).toEqual([]));
});
