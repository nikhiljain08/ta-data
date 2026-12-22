import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { AgentCardView, ErrorsView, TallyHelpView } from "@/components/agent/sync-panels";
import { CompanySyncList } from "@/components/agent/company-sync-list";
import { AboutView, BackupWarning, LockNowView } from "@/components/agent/settings-panels";
import { Updates, type AgentSnapshot } from "@/components/agent-panel";

const base: AgentSnapshot = { state: "idle", companies: [{ guid: "g", name: "A1 Sample (mock)" }], selected: ["g"], progress: {} };
const noop = () => undefined;

describe("AgentCardView", () => {
  it("idle: Sync now enabled", () => {
    const m = html(<AgentCardView s={base} onAct={noop} />);
    expect(m).toContain("Up to date");
    expect(m).toContain("Pause");
    expect(m).not.toContain('disabled=""');
  });
  it("resting after a failure says so, not Up to date", () => {
    const m = html(<AgentCardView s={base} onAct={noop} failure="TallyTimeout" lastSyncAt={null} />);
    expect(m).toContain("Last sync failed");
    expect(m).toContain("Tally took too long to answer");
    expect(m).toContain("never");
    expect(m).not.toContain("Up to date");
  });
  it("syncing: Sync now disabled, progress with entity and slow note", () => {
    const m = html(<AgentCardView s={{ ...base, state: "syncing", progress: { g: { done: 10, total: 40, entity: "voucher" } } }} onAct={noop} />);
    expect(m).toMatch(/disabled=""[^>]*>Syncing…/);
    expect(m).toContain("Reading vouchers · 10 of 40 · 25%");
    expect(m).toContain("This is normal");
  });
  it("paused: Resume", () => expect(html(<AgentCardView s={{ ...base, state: "paused" }} onAct={noop} />)).toContain("Resume"));
  it("tally off in plain words", () => expect(html(<AgentCardView s={{ ...base, state: "tally-not-found" }} onAct={noop} />)).toContain("Tally is not open"));
});

describe("TallyHelpView", () => {
  it("has the numbered steps", () => {
    const m = html(<TallyHelpView onRetry={noop} />);
    expect(m).toContain("<ol");
    expect(m).toContain("Connectivity");
    expect(m).toContain("Check again");
  });
});

describe("ErrorsView", () => {
  const row = (outcome: string) => ({ at: "2026-12-20T10:00:00Z", id: "x", detail: "", ms: 1, bytesIn: 0, outcome });
  it("no problems", () => expect(html(<ErrorsView rows={[row("ok")]} />)).toContain("No problems"));
  it("groups by kind with advice", () => {
    const m = html(<ErrorsView rows={[row("timeout"), row("timeout"), row("ok")]} />);
    expect(m).toContain("Tally took too long to answer (2 times)");
    expect(m).toContain("Wait a few minutes");
  });
  it("renders nothing while loading", () => expect(html(<ErrorsView rows={null} />)).toBe(""));
});

describe("CompanySyncList", () => {
  it("one line per company, the reason in plain words, and unreadable records", () => {
    const m = html(<CompanySyncList companies={[
      { name: "A (mock)", status: "failing", lastSyncAt: null, lastError: { at: "", entity: "vouchers", message: "TallyUnreachable" }, skipped: 0 },
      { name: "B (mock)", status: "ok", lastSyncAt: new Date().toISOString(), lastError: null, skipped: 2 },
    ]} />);
    expect(m).toContain("Tally was closed or could not be reached, while reading vouchers");
    expect(m).toContain("Up to date");
    expect(m).toContain("2 records from Tally could not be read");
  });
});

describe("Settings pieces", () => {
  it("about", () => {
    const m = html(<AboutView version="0.1.0" port="47650" mode="manual" />);
    expect(m).toContain("0.1.0");
    expect(m).toContain("port 47650");
    expect(m).toContain("Manual");
  });
  it("about: the three parts have their own versions", () => {
    const m = html(<AboutView port="47650" mode="manual" layers={{ runtime: "0.1.0", agent: "0.2.0", web: null }} />);
    expect(m).toContain("Sync and calculations");
    expect(m).toContain("0.2.0");
    expect(m).toContain("starting");
  });
  it("updates: says what an installed upgrade needs next", () => {
    const u = (component: string) => html(<Updates act={async () => ({ ok: true, data: null })} u={{ version: "1", mode: "manual", state: { kind: "idle" }, components: { kind: "applied", items: [{ component, version: "2.0.0" }] } }} />);
    expect(u("web")).toContain("Reload to use it");
    expect(u("agent")).toContain("TallySync is restarting");
    expect(html(<Updates act={async () => ({ ok: true, data: null })} u={{ version: "1", mode: "manual", state: { kind: "idle" }, components: { kind: "available", plan: [{ component: "agent", version: "2.0.0" }] } }} />)).toContain("sync and calculations 2.0.0");
  });
  it("lock now only with a PIN", () => {
    expect(html(<LockNowView pinSet onLock={noop} />)).toContain("Lock now</button>");
    expect(html(<LockNowView pinSet={false} onLock={noop} />)).toContain("Set a PIN");
  });
  it("backup warning", () => expect(html(<BackupWarning />)).toContain("cannot be opened without it"));
});
