import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { SyncHealthIndicator } from "@/components/ui/sync-status-badge";
import { shapeSync, type AgentHealth } from "@/lib/local/sync";

const NOW = new Date("2026-12-20T12:00:00Z");
const AT = "2026-12-20T11:00:00.000Z";
const entity = (name: string, failed: boolean) => ({ entity: name, lastAlterId: 5, checkpointAt: AT, lastRunAt: AT, lastRunStatus: failed ? ("error" as const) : ("ok" as const), lastRunRecords: failed ? 0 : 7, lastError: failed ? "TallyUnreachable" : null });
const co = (id: number, name: string, failed: boolean): AgentHealth["companies"][number] => ({
  companyId: id, name, status: failed ? "failing" : "ok", lastSyncAt: "2026-12-20T10:00:00.000Z",
  lastError: failed ? { at: AT, entity: "vouchers", message: "TallyUnreachable" } : null,
  entities: [entity("ledgers", false), entity("vouchers", failed)], counts: { ledgers: 3 },
});
const h: AgentHealth = { status: "failing", companies: [co(1, "A (mock)", true), co(2, "B (mock)", false)], recentErrors: [{ companyId: 1, entity: "vouchers", at: AT, message: "TallyUnreachable" }] };

describe("shapeSync", () => {
  it("one failure is counted and listed once", () => {
    const r = shapeSync(h, "all", NOW);
    expect(r.health.failedToday).toBe(1);
    expect(r.runs.filter((x) => x.status === "failed")).toHaveLength(1);
  });
  it("an older failure that has since been fixed still lists", () => {
    const r = shapeSync({ ...h, recentErrors: [...h.recentErrors, { companyId: 2, entity: "ledgers", at: "2026-12-20T09:00:00.000Z", message: "TallyTimeout" }] }, "all", NOW);
    expect(r.health.failedToday).toBe(2);
  });
  it("only the failing company is failing, and another company's failure does not show in one company's view", () => {
    expect(shapeSync(h, "all", NOW).health.companies.map((c) => c.status)).toEqual(["failing", "ok"]);
    expect(shapeSync(h, 2, NOW).health).toMatchObject({ status: "healthy", failedToday: 0 });
  });
  it("the last sync time is the last good read, not the failed try", () => {
    expect(shapeSync(h, 1, NOW).health.lastSyncAt).toBe("2026-12-20T10:00:00.000Z");
  });
});

describe("SyncHealthIndicator", () => {
  const view = (message: string) => html(<SyncHealthIndicator health={{ status: "failing", companies: [{ name: "A", status: "failing", lastError: { at: AT, entity: "vouchers", message } }] }} />);
  it("says why, in plain words", () => {
    expect(view("TallyUnreachable")).toContain("Last sync failed: Tally was closed or could not be reached");
    expect(view("TallyUnreachable")).toContain("text-warning");
    expect(view("TallyParseError")).toContain("text-danger");
  });
  it("never shows a raw error", () => expect(view("record 3: secret name")).not.toContain("secret"));
});
