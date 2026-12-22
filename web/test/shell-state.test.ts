import { describe, expect, it } from "vitest";
import { deriveShellState } from "@/lib/shell-state";

const now = new Date("2026-12-21T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const d = (agentState: Parameters<typeof deriveShellState>[0]["agentState"], lastSyncAt: string | null | undefined) =>
  deriveShellState({ agentState, lastSyncAt, now });

describe("deriveShellState", () => {
  it("null until agent state is known", () => expect(d(undefined, ago(1))).toBeNull());
  it("null until the last sync time is known, never a false \"nothing synced\"", () => {
    expect(d("idle", undefined)).toBeNull();
    expect(d("tally-not-found", undefined)).toBeNull();
    expect(d("syncing", undefined)).toBe("syncing");
  });
  it("syncing beats stale", () => expect(d("syncing", ago(30))).toBe("syncing"));
  it("choose-companies is never-synced", () => expect(d("choose-companies", null)).toBe("never-synced"));
  it("idle never synced", () => expect(d("idle", null)).toBe("never-synced"));
  it("idle stale", () => expect(d("idle", ago(7))).toBe("stale"));
  it("idle ok", () => expect(d("idle", ago(1))).toBe("ok"));
  it("tally off with data", () => expect(d("tally-not-found", ago(1))).toBe("tally-off"));
  it("tally off without data is never-synced", () => expect(d("tally-not-found", null)).toBe("never-synced"));
  it("busy and paused are ok when fresh", () => {
    expect(d("tally-busy", ago(1))).toBe("ok");
    expect(d("paused", ago(1))).toBe("ok");
  });
  it("garbage time is never-synced", () => expect(d("idle", "nope")).toBe("never-synced"));
});
