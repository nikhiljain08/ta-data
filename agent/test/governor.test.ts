import { describe, expect, it } from "vitest";
import { DEFAULTS, type AgentConfig } from "../src/config/defaults";
import { FakeClock, realClock, settle } from "../src/sched/clock";
import { Governor, GovernorDisposedError, nextSize, type Mode } from "../src/sched/governor";

// Pinned to the pacing these tests were written for; the shipped defaults are gentler (see defaults.ts).
const cfg = (o: Partial<AgentConfig> = {}): AgentConfig => ({ ...DEFAULTS, dutyFactorInitial: 4, minGapMs: 500, maxRecords: 500, slowMs: 12_000, fastMs: 7_000, ...o });
const setup = (o: Partial<AgentConfig> = {}) => {
  const clock = new FakeClock();
  return { clock, gov: new Governor(cfg(o), clock) };
};

/** Advance virtual time in 100 ms steps until every promise has settled (or the limit). */
async function drain(clock: FakeClock, ps: Promise<unknown>[], limitMs = 20_000_000): Promise<void> {
  let done = 0;
  ps.forEach((p) => void p.then(() => done++, () => done++));
  for (let t = 0; t < limitMs && done < ps.length; t += 100) await clock.advance(100);
  await settle();
  if (done < ps.length) throw new Error(`not drained: ${done}/${ps.length}`);
}

interface Span { start: number; end: number }
const timed = (clock: FakeClock, work: number, spans: Span[], fail = false) => async () => {
  const s: Span = { start: clock.now(), end: 0 };
  spans.push(s);
  await clock.sleep(work);
  s.end = clock.now();
  if (fail) throw new Error("boom");
  return spans.length;
};

describe("FakeClock", () => {
  it("sleeps in virtual time, in order, and jump moves only now()", async () => {
    const c = new FakeClock();
    const order: number[] = [];
    void c.sleep(300).then(() => order.push(300));
    void c.sleep(100).then(() => order.push(100));
    await c.advance(99);
    expect(order).toEqual([]);
    await c.advance(1);
    expect(order).toEqual([100]);
    c.jump(3_600_000);
    expect(c.now()).toBe(100 + 3_600_000);
    await c.advance(200);
    expect(order).toEqual([100, 300]);
    c.jump(-10);
    expect(c.now()).toBe(300 + 3_600_000 - 10);
  });
  it("sleep(<=0) and NaN resolve without advancing", async () => {
    const c = new FakeClock();
    await c.sleep(0);
    await c.sleep(-5);
    await c.sleep(Number.NaN);
    expect(c.now()).toBe(0);
  });
});

describe("realClock", () => {
  it("sleep(<=0) resolves on the next tick, sleep(20) takes about 20 ms", async () => {
    await realClock.sleep(0);
    await realClock.sleep(-1);
    const t0 = realClock.now();
    await realClock.sleep(25);
    expect(realClock.now() - t0).toBeGreaterThanOrEqual(20);
  });
});

describe("serial queue", () => {
  it("50 queued tasks never run concurrently, including failures and pauses", async () => {
    const { clock, gov } = setup();
    let active = 0;
    let max = 0;
    let started = 0;
    const ps: Promise<unknown>[] = [];
    for (let i = 0; i < 50; i++) {
      const fail = i % 7 === 3;
      ps.push(
        gov
          .run(async () => {
            active++;
            started++;
            max = Math.max(max, active);
            await clock.sleep(100 + (i % 5) * 50);
            active--;
            if (fail) throw new Error(`f${i}`);
            return i;
          }, i % 2 ? "initial" : "steady")
          .catch(() => "failed"),
      );
      if (i === 10) gov.pause();
      if (i === 20) gov.resume();
      if (i === 30) gov.pause();
    }
    await clock.advance(5_000);
    gov.resume();
    await drain(clock, ps);
    expect(started).toBe(50);
    expect(max).toBe(1);
    expect(active).toBe(0);
  });
  it("runs in FIFO order and resolves each run() with its own result", async () => {
    const { clock, gov } = setup();
    const out: number[] = [];
    const ps = [1, 2, 3, 4].map((n) => gov.run(async () => (out.push(n), n * 10), "steady"));
    await drain(clock, ps);
    expect(out).toEqual([1, 2, 3, 4]);
    expect(await Promise.all(ps)).toEqual([10, 20, 30, 40]);
  });
  it("the first task starts without waiting", async () => {
    const { clock, gov } = setup();
    const spans: Span[] = [];
    const p = gov.run(timed(clock, 10, spans), "steady");
    await settle();
    expect(spans[0]?.start).toBe(0);
    await drain(clock, [p]);
  });
  it("a synchronously throwing task is a failure, not a crash", async () => {
    const { clock, gov } = setup();
    const p = gov.run((() => { throw new Error("sync"); }) as () => Promise<never>, "steady");
    const q = p.catch((e: unknown) => (e as Error).message);
    await drain(clock, [q]);
    expect(await q).toBe("sync");
    expect(gov.state).toBe("backoff");
  });
});

describe("duty cycle", () => {
  it("4 s task, initial mode: next starts 16 s after it ends", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const ps = [gov.run(timed(clock, 4000, s), "initial"), gov.run(timed(clock, 10, s), "initial")];
    await drain(clock, ps);
    expect(s[1]!.start - s[0]!.end).toBe(16_000);
  });
  it("4 s task, steady mode: next starts 8 s after it ends", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    await drain(clock, [gov.run(timed(clock, 4000, s), "steady"), gov.run(timed(clock, 10, s), "steady")]);
    expect(s[1]!.start - s[0]!.end).toBe(8_000);
  });
  it("0.1 s task waits 0.5 s (minimum gap)", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    await drain(clock, [gov.run(timed(clock, 100, s), "steady"), gov.run(timed(clock, 100, s), "initial")]);
    expect(s[1]!.start - s[0]!.end).toBe(500);
  });
  it("0 ms task still waits the minimum gap", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    await drain(clock, [gov.run(timed(clock, 0, s), "steady"), gov.run(timed(clock, 0, s), "steady")]);
    expect(s[1]!.start - s[0]!.end).toBe(500);
  });
  it("the mode of the task that just ran decides the wait", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const modes: Mode[] = ["initial", "steady", "initial"];
    await drain(clock, modes.map((m) => gov.run(timed(clock, 1000, s), m)));
    expect(s[1]!.start - s[0]!.end).toBe(4000);
    expect(s[2]!.start - s[1]!.end).toBe(2000);
  });
  it("the wait is taken even if the next task is submitted much later", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    await drain(clock, [gov.run(timed(clock, 4000, s), "steady")]);
    const endedAt = s[0]!.end;
    await clock.advance(3000);
    const p = gov.run(timed(clock, 10, s), "steady");
    await drain(clock, [p]);
    expect(s[1]!.start - endedAt).toBe(8000);
  });
  it("a task submitted long after the wait started right away", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    await drain(clock, [gov.run(timed(clock, 1000, s), "steady")]);
    await clock.advance(60_000);
    const before = clock.now();
    const p = gov.run(timed(clock, 10, s), "steady");
    await settle();
    expect(s[1]!.start).toBe(before);
    await drain(clock, [p]);
  });
});

describe("failure and backoff", () => {
  const failing = (clock: FakeClock, spans: Span[], fail: boolean) => timed(clock, 0, spans, fail);
  it("a failing task waits 30, 60, 120, 300, 300 s before the next attempt", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const ps = Array.from({ length: 6 }, () => gov.run(failing(clock, s, true), "steady").catch(() => "x"));
    await drain(clock, ps);
    const gaps = s.slice(1).map((x, i) => x.start - s[i]!.end);
    expect(gaps).toEqual([30_000, 60_000, 120_000, 300_000, 300_000]);
  });
  it("run() of a failing task rejects with the task's own error", async () => {
    const { clock, gov } = setup();
    const err = new TypeError("mine");
    const p = gov.run(async () => { throw err; }, "steady");
    const q = p.catch((e: unknown) => e);
    await drain(clock, [q]);
    expect(await q).toBe(err);
  });
  it("the NEXT task still waits the backoff first, even if it was queued before the failure", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const a = gov.run(failing(clock, s, true), "steady").catch(() => "x");
    const b = gov.run(failing(clock, s, false), "steady");
    await drain(clock, [a, b]);
    expect(s[1]!.start - s[0]!.end).toBe(30_000);
  });
  it("success resets the backoff ladder", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const plan = [true, true, false, true];
    const ps = [...plan, false].map((f) => gov.run(failing(clock, s, f), "steady").catch(() => "x"));
    await drain(clock, ps);
    const gaps = s.slice(1).map((x, i) => x.start - s[i]!.end);
    expect(gaps).toEqual([30_000, 60_000, 500, 30_000]);
  });
  it("the backoff never undercuts the duty wait of a long failing task", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const ps = [gov.run(timed(clock, 60_000, s, true), "initial").catch(() => "x"), gov.run(timed(clock, 0, s), "initial")];
    await drain(clock, ps);
    expect(s[1]!.start - s[0]!.end).toBe(240_000);
  });
  it("state: ok -> backoff -> busy after 3 failures -> ok after a success", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    expect(gov.state).toBe("ok");
    const seen: string[] = [];
    const mk = (fail: boolean) => gov.run(failing(clock, s, fail), "steady").catch(() => "x").then(() => { seen.push(gov.state); });
    await drain(clock, [mk(true), mk(true), mk(true), mk(true), mk(false)]);
    expect(seen).toEqual(["backoff", "backoff", "busy", "busy", "ok"]);
    expect(gov.state).toBe("ok");
  });
  it("busyAfterFailures is configurable", async () => {
    const { clock, gov } = setup({ busyAfterFailures: 1 });
    const s: Span[] = [];
    await drain(clock, [gov.run(failing(clock, s, true), "steady").catch(() => "x")]);
    expect(gov.state).toBe("busy");
  });
  it("backoff list shorter than failures clamps at the last step; one-element list works", async () => {
    const { clock, gov } = setup({ backoffMs: [7_000] });
    const s: Span[] = [];
    await drain(clock, Array.from({ length: 4 }, () => gov.run(failing(clock, s, true), "steady").catch(() => "x")));
    expect(s.slice(1).map((x, i) => x.start - s[i]!.end)).toEqual([7_000, 7_000, 7_000]);
  });
  it("no tight retry loop: nothing retries on its own, one attempt per run()", async () => {
    const { clock, gov } = setup();
    let calls = 0;
    const p = gov.run(async () => { calls++; throw new Error("x"); }, "steady").catch(() => "x");
    await drain(clock, [p]);
    await clock.advance(1_000_000);
    expect(calls).toBe(1);
  });
});

describe("clock jumps: no burst, no negative or unbounded waits", () => {
  it("a 6 h forward jump between tasks does not shorten the duty wait", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const a = gov.run(timed(clock, 4000, s), "steady");
    const b = gov.run(timed(clock, 4000, s), "steady");
    const c = gov.run(timed(clock, 4000, s), "steady");
    await clock.advance(4000); // task a ends
    clock.jump(6 * 3_600_000);
    await drain(clock, [a, b, c]);
    // virtual (monotonic) gap, i.e. the wall gap minus the jump
    const mono = (x: number) => x - 6 * 3_600_000;
    expect(mono(s[1]!.start) - s[0]!.end).toBe(8000);
    expect(s[2]!.start - s[1]!.end).toBe(8000);
  });
  it("a 6 h jump DURING a task: wait is clamped to factor x (timeout + margin), then normal again", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const a = gov.run(async () => { await clock.sleep(1000); clock.jump(6 * 3_600_000); await clock.sleep(1000); }, "steady");
    const b = gov.run(timed(clock, 1000, s), "steady");
    const c = gov.run(timed(clock, 1000, s), "steady");
    const t0 = clock.now();
    await drain(clock, [a, b, c]);
    void t0;
    const clamped = 2 * (60_000 + 5_000);
    // b starts after a's end plus the clamped wait (virtual axis: a ended at 2000)
    expect(s[0]!.start - 6 * 3_600_000).toBe(2000 + clamped);
    expect(s[1]!.start - s[0]!.end).toBe(2000);
    expect(clamped).toBeLessThan(6 * 3_600_000);
  });
  it("a backwards jump during a task: wait never below minGap and never negative", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const a = gov.run(async () => { await clock.sleep(500); clock.jump(-3_600_000); await clock.sleep(500); }, "initial");
    const b = gov.run(timed(clock, 10, s), "steady");
    await drain(clock, [a, b]);
    const gap = s[0]!.start + 3_600_000 - 1000;
    expect(gap).toBe(500);
  });
  it("NaN-producing clock never yields a NaN or zero wait", async () => {
    let bad = false;
    const base = new FakeClock();
    const weird = { now: () => (bad ? Number.NaN : base.now()), sleep: (ms: number) => { expect(Number.isNaN(ms)).toBe(false); expect(ms).toBeGreaterThan(0); return base.sleep(ms); } };
    const gov = new Governor(cfg(), weird);
    const p = gov.run(async () => { bad = true; await base.sleep(10); }, "steady");
    const q = gov.run(async () => 1, "steady");
    await drain(base, [p, q]);
  });
});

describe("pause / resume", () => {
  it("while paused no task starts; a running task finishes; resume continues", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const a = gov.run(timed(clock, 1000, s), "steady");
    const b = gov.run(timed(clock, 1000, s), "steady");
    await clock.advance(500);
    gov.pause();
    await clock.advance(100_000);
    expect(s.length).toBe(1);
    expect(s[0]!.end).toBe(1000); // a finished during the pause
    await a;
    expect(s.length).toBe(1);
    gov.resume();
    await drain(clock, [b]);
    expect(s.length).toBe(2);
  });
  it("tasks queued while paused wait; pause before the first task holds it", async () => {
    const { clock, gov } = setup();
    gov.pause();
    let ran = false;
    const p = gov.run(async () => { ran = true; }, "steady");
    await clock.advance(1_000_000);
    expect(ran).toBe(false);
    gov.resume();
    await drain(clock, [p]);
    expect(ran).toBe(true);
  });
  it("resume does not skip the remaining duty wait", async () => {
    const { clock, gov } = setup();
    const s: Span[] = [];
    const a = gov.run(timed(clock, 4000, s), "steady");
    const b = gov.run(timed(clock, 10, s), "steady");
    await clock.advance(4000);
    gov.pause();
    await clock.advance(3000);
    gov.resume();
    await settle();
    expect(s.length).toBe(1);
    await drain(clock, [a, b]);
    expect(s[1]!.start - s[0]!.end).toBe(8000);
  });
  it("pause/resume are idempotent and resume without pause is harmless", async () => {
    const { clock, gov } = setup();
    gov.resume();
    gov.pause();
    gov.pause();
    gov.resume();
    gov.resume();
    await drain(clock, [gov.run(async () => 1, "steady")]);
  });
});

describe("dispose", () => {
  it("rejects queued tasks with a clear error and never starts them", async () => {
    const { clock, gov } = setup();
    let ran = 0;
    const a = gov.run(async () => { ran++; await clock.sleep(1000); return "a"; }, "steady");
    const rest = Array.from({ length: 5 }, () => gov.run(async () => { ran++; }, "steady").catch((e: unknown) => e));
    await settle();
    gov.dispose();
    const errs = await Promise.all(rest);
    for (const e of errs) {
      expect(e).toBeInstanceOf(GovernorDisposedError);
      expect((e as Error).message).toMatch(/disposed/i);
    }
    expect(gov.queued).toBe(0);
    await drain(clock, [a]);
    expect(await a).toBe("a");
    expect(ran).toBe(1);
  });
  it("dispose releases a paused queue and run() after dispose rejects", async () => {
    const { gov } = setup();
    gov.pause();
    const p = gov.run(async () => 1, "steady").catch((e: unknown) => e);
    gov.dispose();
    expect(await p).toBeInstanceOf(GovernorDisposedError);
    await expect(gov.run(async () => 1, "steady")).rejects.toBeInstanceOf(GovernorDisposedError);
    gov.dispose();
  });
  it("leaves no pending fake timers behind after the queue drains", async () => {
    const { clock, gov } = setup();
    await drain(clock, [gov.run(async () => 1, "steady")]);
    await clock.advance(1_000_000);
    expect(clock.pendingTimers).toBe(0);
  });
});

describe("nextSize", () => {
  const c = cfg({ slowMs: 10_000, fastMs: 2_000 });
  it.each([
    [500, 11_000, 250],
    [250, 1_000, 500],
    [500, 1_000, 500],
    [500, 5_000, 500],
    [250, 5_000, 250],
    [500, 10_000, 500],
    [500, 10_001, 250],
    [500, 2_000, 500],
    [250, 1_999, 500],
    [250, 2_000, 250],
    [1, 11_000, 1],
    [1, 0, 2],
    [3, 20_000, 1],
    [400, 100, 500],
    [999, 100, 500],
    [999, 5000, 500],
    [0, 100, 2],
    [-5, 100, 2],
    [500, Infinity, 250],
    [500, 60_000, 250],
    [500, 59_999, 250],
    [1, Infinity, 1],
    [500, Number.NaN, 250],
    [500, -1, 500],
    [Number.NaN, 100, 500],
    [2.7, 100, 4],
  ])("nextSize(%s, %s) = %s", (prev, last, want) => {
    expect(nextSize(c, prev, last)).toBe(want);
    expect(new Governor(c, new FakeClock()).nextSize(prev, last)).toBe(want);
  });
  it("is pure and respects a different maxRecords", () => {
    const small = cfg({ maxRecords: 100 });
    expect(nextSize(small, 80, 10)).toBe(100);
    expect(nextSize(small, 500, 5_000)).toBe(100);
    expect(nextSize(c, 80, 10)).toBe(160);
  });
  it("always within [1, maxRecords] for a grid of inputs", () => {
    for (const prev of [-1, 0, 1, 2, 3, 99, 250, 499, 500, 501, 10_000, Infinity, Number.NaN])
      for (const last of [-1, 0, 1, 1999, 2000, 5000, 10_000, 10_001, 59_999, 60_000, Infinity, Number.NaN]) {
        const n = nextSize(c, prev, last);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(c.maxRecords);
        expect(Number.isInteger(n)).toBe(true);
      }
  });
});
