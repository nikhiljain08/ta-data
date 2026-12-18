import { describe, expect, it } from "vitest";
import { boot } from "../src/main/boot";

const fakeOs = () => {
  const calls: Array<[number, number]> = [];
  return { calls, os: { setPriority: (pid: number, p: number) => void calls.push([pid, p]), constants: { priority: { PRIORITY_BELOW_NORMAL: 10 } } } };
};

describe("boot", () => {
  it("sets below-normal priority and starts when it gets the single-instance lock", () => {
    const { calls, os } = fakeOs();
    let started = 0;
    const app = { requestSingleInstanceLock: () => true, quit: () => { throw new Error("must not quit"); } };
    expect(boot({ app, os, pid: 42, start: () => void started++ })).toBe(true);
    expect(calls).toEqual([[42, 10]]);
    expect(started).toBe(1);
  });
  it("second launch quits and never starts a Controller", () => {
    const { calls, os } = fakeOs();
    let started = 0;
    let quit = 0;
    const app = { requestSingleInstanceLock: () => false, quit: () => void quit++ };
    expect(boot({ app, os, pid: 42, start: () => void started++ })).toBe(false);
    expect(quit).toBe(1);
    expect(started).toBe(0);
    expect(calls).toEqual([]);
  });
  it("a failing setPriority does not stop the app", () => {
    let started = 0;
    const os = { setPriority: () => { throw new Error("EPERM"); }, constants: { priority: { PRIORITY_BELOW_NORMAL: 10 } } };
    const app = { requestSingleInstanceLock: () => true, quit: () => {} };
    expect(boot({ app, os, pid: 1, start: () => void started++ })).toBe(true);
    expect(started).toBe(1);
  });
});
