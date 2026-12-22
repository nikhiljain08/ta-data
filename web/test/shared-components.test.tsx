import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { Freshness } from "@/components/ui/freshness";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { StateBlock, type StateKind } from "@/components/ui/state-block";
import { PageHeader } from "@/components/ui/page-header";
import { KpiCard } from "@/components/ui/kpi-card";

const now = new Date("2026-12-20T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

describe("Freshness", () => {
  it("fresh", () => expect(html(<Freshness lastSyncAt={ago(0.1)} now={now} />)).toContain("Updated 6 min ago"));
  it("stale", () => expect(html(<Freshness lastSyncAt={ago(7)} now={now} />)).toContain("may be out of date"));
  it("never", () => expect(html(<Freshness lastSyncAt={null} now={now} />)).toContain("Never synced"));
  it("not known yet is not \"never\"", () => {
    const s = html(<Freshness lastSyncAt={undefined} now={now} />);
    expect(s).toContain("Checking");
    expect(s).not.toContain("Never");
  });
  it("syncing", () => expect(html(<Freshness lastSyncAt={ago(1)} syncing now={now} />)).toContain("Syncing"));
});

describe("StateBlock", () => {
  const cases: [StateKind, string, string][] = [
    ["loading", "Loading", "status"],
    ["empty", "Nothing here yet", "status"],
    ["never-synced", "Not synced yet", "status"],
    ["syncing", "First sync is running", "status"],
    ["stale", "Data may be out of date", "status"],
    ["tally-off", "Tally is not open", "status"],
    ["error", "Something went wrong", "alert"],
  ];
  for (const [kind, title, role] of cases)
    it(kind, () => {
      const out = html(<StateBlock kind={kind} />);
      expect(out).toContain(title);
      expect(out).toContain(`role="${role}"`);
    });
});

it("ReadOnlyBadge", () => expect(html(<ReadOnlyBadge />)).toContain("Read-only copy of Tally"));
it("PageHeader h1", () => expect(html(<PageHeader title="Ledgers" />)).toContain("<h1"));
it("KpiCard loading hides value", () => {
  const out = html(<KpiCard label="Sales" value="₹1" loading />);
  expect(out).not.toContain("₹1");
});
it("KpiCard shows value", () => expect(html(<KpiCard label="Sales" value="₹1" />)).toContain("₹1"));
