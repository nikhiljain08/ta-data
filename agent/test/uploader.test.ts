import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../src/config/defaults";
import { BatchQueue } from "../src/cloud/queue";
import { Uploader, type FetchLike } from "../src/cloud/uploader";
import { FakeClock, settle } from "../src/sched/clock";
import type { Batch } from "../src/sync/runner";
import type { Mode } from "../src/sched/governor";

const TOKEN = "tsy_SECRET_TOKEN_VALUE";
const batch = (n = 1, id = 0): Batch => ({
  company_guid: "g1",
  entity: "ledgers",
  records: Array.from({ length: n }, (_, i) => ({ guid: `r${id}-${i}`, name: "x" })) as unknown as Batch["records"],
  max_alter_id: id,
});
const reply = (status: number, headers: Record<string, string> = {}, body = "{}") => new Response(body, { status, headers });

const at = (c: Call[], i: number): number => c[i]!.at;
interface Call { at: number; url: string; init: RequestInit }
/** A scripted fake cloud. `script` answers by call number; default is 200. Latency runs on the fake clock. */
function fakeCloud(clock: FakeClock, opts: { latency?: number; script?: (n: number) => Response | Error } = {}) {
  const calls: Call[] = [];
  let inFlight = 0;
  const stats = { maxInFlight: 0 };
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ at: clock.now(), url: String(url), init });
    const n = calls.length;
    inFlight++;
    stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
    try {
      await clock.sleep(opts.latency ?? 0);
      const r = opts.script?.(n) ?? reply(200);
      if (r instanceof Error) throw r;
      return r;
    } finally {
      inFlight--;
    }
  };
  return { calls, stats, fetchFn };
}
const make = (clock: FakeClock, fetchFn: FetchLike, mode: Mode = "steady") =>
  new Uploader({ baseUrl: "https://cloud.test/functions/v1/", token: () => TOKEN, clock, cfg: DEFAULTS, fetch: fetchFn, mode: () => mode });

async function drain(clock: FakeClock, ps: Promise<unknown>[], limitMs = 3_000_000): Promise<void> {
  let done = 0;
  ps.forEach((p) => void p.then(() => done++, () => done++));
  for (let t = 0; t < limitMs && done < ps.length; t += 50) await clock.advance(50);
  await settle();
  if (done < ps.length) throw new Error(`not drained: ${done}/${ps.length}`);
}

describe("Uploader", () => {
  it("posts the batch as JSON with a bearer token to <base>/ingest", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock);
    await make(clock, c.fetchFn).send(batch(2, 7));
    expect(c.calls).toHaveLength(1);
    expect(c.calls[0]!.url).toBe("https://cloud.test/functions/v1/ingest");
    expect(c.calls[0]!.init.method).toBe("POST");
    const h = new Headers(c.calls[0]!.init.headers);
    expect(h.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(h.get("content-type")).toBe("application/json");
    expect(JSON.parse(String(c.calls[0]!.init.body)).max_alter_id).toBe(7);
  });

  it("429 with Retry-After: 3 waits 3 s on the fake clock, then succeeds", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: (n) => (n === 1 ? reply(429, { "retry-after": "3" }) : reply(200)) });
    let done = false;
    const p = make(clock, c.fetchFn).send(batch()).then(() => (done = true));
    await clock.advance(2999);
    expect(done).toBe(false);
    expect(c.calls).toHaveLength(1);
    await clock.advance(1);
    await p;
    expect(c.calls).toHaveLength(2);
    expect(at(c.calls, 1) - at(c.calls, 0)).toBeGreaterThanOrEqual(3000);
  });

  it("429 without a usable Retry-After still waits (at least 1 s)", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: (n) => (n === 1 ? reply(429) : reply(200)) });
    const p = make(clock, c.fetchFn).send(batch());
    await drain(clock, [p]);
    expect(at(c.calls, 1) - at(c.calls, 0)).toBeGreaterThanOrEqual(1000);
  });

  it("a network error is retried with backoff and resends the identical body", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: (n) => (n <= 2 ? new TypeError("fetch failed") : reply(200)) });
    const p = make(clock, c.fetchFn).send(batch(3, 9));
    await drain(clock, [p]);
    expect(c.calls).toHaveLength(3);
    expect(at(c.calls, 1) - at(c.calls, 0)).toBeGreaterThanOrEqual(DEFAULTS.backoffMs[0]!);
    expect(at(c.calls, 2) - at(c.calls, 1)).toBeGreaterThanOrEqual(DEFAULTS.backoffMs[1]!);
    expect(c.calls[1]!.init.body).toBe(c.calls[0]!.init.body);
    expect(c.calls[2]!.init.body).toBe(c.calls[0]!.init.body);
  });

  it("backoff stays at the last step (300 s) after the list runs out", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: (n) => (n <= 6 ? new TypeError("down") : reply(200)) });
    await drain(clock, [make(clock, c.fetchFn).send(batch())]);
    const gaps = c.calls.slice(1).map((x, i) => x.at - at(c.calls, i));
    expect(gaps[4]!).toBeGreaterThanOrEqual(300_000);
    expect(gaps[5]!).toBeGreaterThanOrEqual(300_000);
  });

  it("5xx is retried like a network error", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: (n) => (n === 1 ? reply(500) : reply(200)) });
    await drain(clock, [make(clock, c.fetchFn).send(batch())]);
    expect(c.calls).toHaveLength(2);
    expect(at(c.calls, 1) - at(c.calls, 0)).toBeGreaterThanOrEqual(DEFAULTS.backoffMs[0]!);
  });

  it("two sends start at least 250 ms apart", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock);
    const u = make(clock, c.fetchFn);
    await drain(clock, [u.send(batch(1, 1)), u.send(batch(1, 2)), u.send(batch(1, 3))]);
    expect(at(c.calls, 1) - at(c.calls, 0)).toBeGreaterThanOrEqual(250);
    expect(at(c.calls, 2) - at(c.calls, 1)).toBeGreaterThanOrEqual(250);
  });

  it("initial mode: never more than one request in flight", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { latency: 1000 });
    const u = make(clock, c.fetchFn, "initial");
    await drain(clock, [1, 2, 3, 4].map((i) => u.send(batch(1, i))));
    expect(c.calls).toHaveLength(4);
    expect(c.stats.maxInFlight).toBe(1);
  });

  it("steady mode: up to 4 in flight, never a fifth, and at most 4 starts per second", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { latency: 5000 });
    const u = make(clock, c.fetchFn, "steady");
    await drain(clock, Array.from({ length: 12 }, (_, i) => u.send(batch(1, i))));
    expect(c.calls).toHaveLength(12);
    expect(c.stats.maxInFlight).toBe(4);
    const starts = c.calls.map((x) => x.at);
    for (const s of starts) expect(starts.filter((t) => t >= s && t < s + 1000).length).toBeLessThanOrEqual(4);
  });

  it("steady mode with fast replies still stays inside 4 batches per second", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { latency: 10 });
    const u = make(clock, c.fetchFn, "steady");
    await drain(clock, Array.from({ length: 20 }, (_, i) => u.send(batch(1, i))));
    const starts = c.calls.map((x) => x.at);
    for (const s of starts) expect(starts.filter((t) => t >= s && t < s + 1000).length).toBeLessThanOrEqual(4);
  });

  it("a retry waiting in backoff does not hold an in-flight slot", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: (n) => (n === 1 ? new TypeError("down") : reply(200)) });
    const u = make(clock, c.fetchFn, "initial");
    const first = u.send(batch(1, 1));
    await clock.advance(10);
    const second = u.send(batch(1, 2));
    await clock.advance(1000);
    await second; // done long before the 30 s backoff of the first
    expect(c.calls.length).toBe(2);
    await drain(clock, [first]);
  });

  it("401 stops at once and reports `token rejected` without the token", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: () => reply(401, {}, JSON.stringify({ error: `invalid ${TOKEN}` })) });
    const err = await make(clock, c.fetchFn).send(batch()).then(() => null, (e: unknown) => e as Error);
    expect(err).toBeInstanceOf(Error);
    expect(err?.message).toBe("token rejected");
    expect(String(err?.stack)).not.toContain(TOKEN);
    expect(c.calls).toHaveLength(1);
  });

  it("400, 403 and 413 are not retried and the error carries no token", async () => {
    for (const status of [400, 403, 413]) {
      const clock = new FakeClock();
      const c = fakeCloud(clock, { script: () => reply(status, {}, `{"error":"no"}`) });
      const err = await make(clock, c.fetchFn).send(batch()).then(() => null, (e: unknown) => e as Error);
      expect(err?.message).toContain(String(status));
      expect(err?.message).not.toContain(TOKEN);
      expect(c.calls).toHaveLength(1);
    }
  });

  it("a network error message never leaks the token", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock, { script: () => new Error(`bad header Bearer ${TOKEN}`) });
    const logs: string[] = [];
    const u = new Uploader({ baseUrl: "https://c.test", token: () => TOKEN, clock, cfg: DEFAULTS, fetch: c.fetchFn, onRetry: (m) => logs.push(m) });
    const p = u.send(batch());
    await clock.advance(100);
    expect(logs.join(" ")).not.toContain(TOKEN);
    void p.catch(() => {});
  });

  it("rejects a batch over the mode limit (50 steady, 1000 max) before any request", async () => {
    const clock = new FakeClock();
    const c = fakeCloud(clock);
    await expect(make(clock, c.fetchFn, "steady").send(batch(51))).rejects.toThrow(/records/);
    await expect(make(clock, c.fetchFn, "initial").send(batch(1001))).rejects.toThrow(/records/);
    expect(c.calls).toHaveLength(0);
  });
});

describe("BatchQueue", () => {
  it("push on a full queue of 3 waits until pull", async () => {
    const q = new BatchQueue(3);
    await q.push(batch(1, 1));
    await q.push(batch(1, 2));
    await q.push(batch(1, 3));
    let done = false;
    const p = q.push(batch(1, 4)).then(() => (done = true));
    await settle();
    expect(done).toBe(false);
    expect(q.size).toBe(3);
    expect((await q.pull()).max_alter_id).toBe(1);
    await p;
    expect(q.size).toBe(3);
  });

  it("pull on an empty queue waits for a push, in order", async () => {
    const q = new BatchQueue(3);
    const p = q.pull();
    await q.push(batch(1, 5));
    expect((await p).max_alter_id).toBe(5);
  });

  it("1,000 pushes with a stalled consumer keep at most 3 batches in memory", async () => {
    const q = new BatchQueue(3);
    let peak = 0;
    let pushed = 0;
    void (async () => {
      for (let i = 0; i < 1000; i++) {
        await q.push(batch(1, i));
        pushed++;
        peak = Math.max(peak, q.size);
      }
    })();
    await settle();
    await settle();
    expect(pushed).toBe(3);
    expect(peak).toBeLessThanOrEqual(3);
    // consumer resumes: everything flows, still bounded
    for (let i = 0; i < 1000; i++) {
      await q.pull();
      peak = Math.max(peak, q.size);
      await settle();
    }
    expect(pushed).toBe(1000);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("rejects a max below 1", () => {
    expect(() => new BatchQueue(0)).toThrow();
  });
});
