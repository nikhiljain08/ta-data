import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Heartbeat } from "../src/cloud/heartbeat";
import { pair } from "../src/cloud/pairing";
import { MemoryTokenStore, SafeStorageTokenStore, type SafeStorageLike } from "../src/cloud/tokens";
import type { FetchLike } from "../src/cloud/uploader";
import { makeLogger, registerSecret } from "../src/log";

const TOKEN = "tsy_SECRET_TOKEN_VALUE";
const BASE = "https://cloud.test/functions/v1/";
const jres = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function fake(reply: (n: number) => Response | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const r = reply(calls.length);
    if (r instanceof Error) throw r;
    return r;
  };
  return { calls, fetchFn };
}
const errOf = async (p: Promise<unknown>): Promise<Error> => {
  try {
    await p;
  } catch (e) {
    return e as Error;
  }
  throw new Error("expected rejection");
};

describe("pair", () => {
  it("posts code and device name to <base>/pair and stores the token", async () => {
    const f = fake(() => jres(200, { agent_id: "a1", token: TOKEN }));
    const store = new MemoryTokenStore();
    const r = await pair(BASE, "ABCD-1234", "PC-1", { fetch: f.fetchFn, store });
    expect(r).toEqual({ agentId: "a1", token: TOKEN });
    expect(store.get()).toBe(TOKEN);
    expect(f.calls[0]!.url).toBe("https://cloud.test/functions/v1/pair");
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({ code: "ABCD-1234", device_name: "PC-1" });
  });
  it("a wrong, used or expired code gives a clear error and stores nothing", async () => {
    const f = fake(() => jres(400, { error: "code is invalid, used or expired" }));
    const store = new MemoryTokenStore();
    const e = await errOf(pair(BASE, "BAD", "PC-1", { fetch: f.fetchFn, store }));
    expect(e.message).toMatch(/invalid, already used or expired/i);
    expect(store.get()).toBeNull();
  });
  it("maps rate limit, server error and network failure", async () => {
    const store = new MemoryTokenStore();
    expect((await errOf(pair(BASE, "X", "d", { fetch: fake(() => jres(429, {})).fetchFn, store }))).message).toMatch(/too many/i);
    expect((await errOf(pair(BASE, "X", "d", { fetch: fake(() => jres(500, {})).fetchFn, store }))).message).toMatch(/unavailable/i);
    expect((await errOf(pair(BASE, "X", "d", { fetch: fake(() => new TypeError("boom")).fetchFn, store }))).message).toMatch(/cannot reach/i);
    expect(store.get()).toBeNull();
  });
  it("rejects a malformed success body and stores nothing", async () => {
    const store = new MemoryTokenStore();
    for (const body of [{}, { agent_id: "a", token: 5 }, { agent_id: "", token: TOKEN }, "x"]) {
      await errOf(pair(BASE, "X", "d", { fetch: fake(() => jres(200, body)).fetchFn, store }));
    }
    expect(store.get()).toBeNull();
  });
  it("never puts the token in an error, even when fetch error text or the body echoes it", async () => {
    const f1 = fake(() => new Error(`connect failed ${BASE}pair?token=${TOKEN} Bearer ${TOKEN}`));
    expect((await errOf(pair(BASE, "X", "d", { fetch: f1.fetchFn }))).message).not.toContain(TOKEN);
    const f2 = fake(() => jres(200, { agent_id: "a", token: TOKEN, extra: 1 }));
    const store = new MemoryTokenStore();
    store.set = () => {
      throw new Error(`disk failed for ${TOKEN}`);
    };
    const e = await errOf(pair(BASE, "X", "d", { fetch: f2.fetchFn, store }));
    expect(e.message).not.toContain(TOKEN);
  });
});

describe("Heartbeat.tick", () => {
  const hb = (fetchFn: FetchLike) => new Heartbeat({ baseUrl: BASE, token: () => TOKEN, version: "0.1.0", fetch: fetchFn });
  it("posts version and companies with a bearer token", async () => {
    const f = fake(() => jres(200, { ok: true, settings: { paused: false, companies: [] } }));
    await hb(f.fetchFn).tick([{ guid: "g1", name: "Acme" }]);
    expect(f.calls[0]!.url).toBe("https://cloud.test/functions/v1/heartbeat");
    expect(new Headers(f.calls[0]!.init.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({ version: "0.1.0", companies: [{ guid: "g1", name: "Acme" }] });
  });
  it("returns only paused and companies{guid,sync}; every extra field is dropped (Rule 0)", async () => {
    const f = fake(() =>
      jres(200, {
        ok: true,
        command: "run",
        url: "http://x",
        settings: { paused: true, exec: "calc", companies: [{ guid: "g1", sync: true, name: "n", cmd: "x" }, { guid: "g2", sync: false }] },
      }),
    );
    const s = await hb(f.fetchFn).tick([]);
    expect(s).toEqual({ paused: true, companies: [{ guid: "g1", sync: true }, { guid: "g2", sync: false }] });
    expect(Object.keys(s).sort()).toEqual(["companies", "paused"]);
    expect(Object.keys(s.companies[0]!).sort()).toEqual(["guid", "sync"]);
  });
  it("rejects malformed responses with a clear error", async () => {
    const bad: unknown[] = [
      null,
      {},
      { settings: null },
      { settings: { paused: "no", companies: [] } },
      { settings: { paused: false } },
      { settings: { paused: false, companies: "x" } },
      { settings: { paused: false, companies: [{ guid: 1, sync: true }] } },
      { settings: { paused: false, companies: [{ guid: "g", sync: "yes" }] } },
    ];
    for (const b of bad) expect((await errOf(hb(fake(() => jres(200, b)).fetchFn).tick([]))).message).toMatch(/unexpected heartbeat response/i);
  });
  it("maps 401, 400, 5xx and network errors; none leak the token", async () => {
    expect((await errOf(hb(fake(() => jres(401, {})).fetchFn).tick([]))).message).toBe("token rejected");
    expect((await errOf(hb(fake(() => jres(400, { error: "company limit" })).fetchFn).tick([]))).message).toMatch(/rejected the heartbeat/i);
    expect((await errOf(hb(fake(() => jres(503, {})).fetchFn).tick([]))).message).toMatch(/unavailable/i);
    const e = await errOf(hb(fake(() => new Error(`Bearer ${TOKEN} at ${BASE}`)).fetchFn).tick([]));
    expect(e.message).toMatch(/cannot reach/i);
    expect(e.message).not.toContain(TOKEN);
  });
});

describe("log redaction", () => {
  it("redacts bearer tokens and registered secrets", () => {
    const lines: string[] = [];
    const lg = makeLogger((l) => lines.push(l));
    lg.info(`sending Authorization: Bearer ${TOKEN} now`);
    expect(lines[0]).not.toContain(TOKEN);
    expect(lines[0]).toContain("Bearer [redacted]");
    registerSecret("plain-secret-123");
    lg.warn("value plain-secret-123 here", { k: "plain-secret-123" });
    expect(lines[1]).not.toContain("plain-secret-123");
  });
  it("pairing and the token store register the token so later logs hide it", async () => {
    const lines: string[] = [];
    const lg = makeLogger((l) => lines.push(l));
    const store = new MemoryTokenStore();
    await pair(BASE, "X", "d", { fetch: fake(() => jres(200, { agent_id: "a", token: "tsy_registered_9999" })).fetchFn, store });
    lg.error("oops tsy_registered_9999");
    expect(lines[0]).not.toContain("tsy_registered_9999");
  });
});

describe("token stores", () => {
  it("memory store get/set/clear", () => {
    const s = new MemoryTokenStore();
    expect(s.get()).toBeNull();
    s.set("t");
    expect(s.get()).toBe("t");
    s.clear();
    expect(s.get()).toBeNull();
  });
  const fakeStorage = (available = true): SafeStorageLike => ({
    isEncryptionAvailable: () => available,
    encryptString: (s) => Buffer.from(s.split("").reverse().join(""), "utf8"),
    decryptString: (b) => b.toString("utf8").split("").reverse().join(""),
  });
  it("safeStorage store writes only ciphertext and reads it back", () => {
    const path = join(mkdtempSync(join(tmpdir(), "tok-")), "token.bin");
    const s = new SafeStorageTokenStore(fakeStorage(), path);
    expect(s.get()).toBeNull();
    s.set(TOKEN);
    expect(readFileSync(path).toString("utf8")).not.toContain(TOKEN);
    expect(new SafeStorageTokenStore(fakeStorage(), path).get()).toBe(TOKEN);
    s.clear();
    expect(s.get()).toBeNull();
    expect(() => s.clear()).not.toThrow();
  });
  it("refuses to store when encryption is unavailable (no plaintext fallback)", () => {
    const path = join(mkdtempSync(join(tmpdir(), "tok-")), "token.bin");
    const s = new SafeStorageTokenStore(fakeStorage(false), path);
    expect(() => s.set(TOKEN)).toThrow(/encryption is not available/i);
    expect(() => s.set(TOKEN)).not.toThrow(new RegExp(TOKEN));
    expect(s.get()).toBeNull();
  });
  it("a corrupt file reads as no token", () => {
    const path = join(mkdtempSync(join(tmpdir(), "tok-")), "token.bin");
    writeFileSync(path, "x");
    const st: SafeStorageLike = { ...fakeStorage(), decryptString: () => { throw new Error("bad"); } };
    expect(new SafeStorageTokenStore(st, path).get()).toBeNull();
  });
});
