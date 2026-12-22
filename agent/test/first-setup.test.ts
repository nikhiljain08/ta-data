import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ComponentsState } from "../src/main/components/check";
import { FirstSetup } from "../src/main/first-setup";

let dir: string;
let file: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ts-first-")); file = join(dir, "first-setup.txt"); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const checker = (after: ComponentsState, applied: ComponentsState = after) => {
  let state: ComponentsState = { kind: "idle" };
  const calls: string[] = [];
  return { calls, getState: () => state, checkNow: async () => { calls.push("check"); state = after; }, apply: async () => { calls.push("apply"); state = applied; } };
};
const available: ComponentsState = { kind: "available", checkedAt: "", plan: [], heldBack: [] };

describe("FirstSetup", () => {
  it("is off without the installer's file, and with an old one, which it removes", () => {
    expect(new FirstSetup(dir).active).toBe(false);
    writeFileSync(file, "x");
    utimesSync(file, new Date(0), new Date(0));
    expect(new FirstSetup(dir).active).toBe(false);
    expect(existsSync(file)).toBe(false);
    new FirstSetup(dir).step("x");
    expect(existsSync(file)).toBe(false);
  });
  it("a new website: applied without a click, then the installer is told it is ready", async () => {
    writeFileSync(file, "x");
    const c = checker(available, { kind: "applied", items: [{ component: "web", version: "2.0.0" }] });
    expect(await new FirstSetup(dir).run(c)).toBe(false);
    expect(c.calls).toEqual(["check", "apply"]);
    expect(existsSync(file)).toBe(false);
  });
  it("is running until it is done, so a second start does not begin it again", async () => {
    writeFileSync(file, "x");
    const s = new FirstSetup(dir);
    expect(s.running).toBe(false);
    const p = s.run(checker({ kind: "upToDate", checkedAt: "" }));
    expect(s.running).toBe(true);
    await p;
    expect(s.running).toBe(false);
  });
  it("a new agent: the file stays until the restarted app has nothing more to get", async () => {
    writeFileSync(file, "x");
    expect(await new FirstSetup(dir).run(checker(available, { kind: "applied", items: [{ component: "agent", version: "2.0.0" }] }))).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("Restarting TallySync");
    const c = checker({ kind: "upToDate", checkedAt: "" });
    expect(await new FirstSetup(dir).run(c)).toBe(false);
    expect(c.calls).toEqual(["check"]);
    expect(existsSync(file)).toBe(false);
  });
  it.each<ComponentsState>([{ kind: "off" }, { kind: "error", message: "offline" }])("goes on with what the installer brought when the state is $kind", async (s) => {
    writeFileSync(file, "x");
    expect(await new FirstSetup(dir).run(checker(s))).toBe(false);
    expect(existsSync(file)).toBe(false);
  });
});
