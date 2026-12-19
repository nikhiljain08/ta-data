import { afterEach, describe, expect, it, vi } from "vitest";
import { CHANNELS, createPreloadApi, registerIpc } from "../src/main/ipc";
import { openReader } from "../src/main/query";
import type { CompanyInfo, KpiResult, ListResult, QueryApi } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

const QUERY_CHANNELS = ["query:companies", "query:kpis", "query:list", "query:detail", "query:sync-health"];
type Handler = (e: unknown, ...a: unknown[]) => unknown;

let fx: Fixture;
let reader: (QueryApi & { close(): void }) | undefined;
afterEach(() => {
  reader?.close();
  reader = undefined;
  fx?.close();
});

function wire() {
  fx = seed();
  reader = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
  const handlers = new Map<string, Handler>();
  const controller = { state: "idle" as const, snapshot: () => ({ companies: [], selected: null }), on: vi.fn(), connect: vi.fn(), chooseCompanies: vi.fn(), pause: vi.fn(), resume: vi.fn(), syncNow: vi.fn() };
  registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, controller, vi.fn(), undefined, reader);
  const call = <T>(ch: string, ...a: unknown[]) => handlers.get(ch)!({}, ...a) as T;
  return { handlers, call };
}

describe("query channels", () => {
  it("are exactly the five read channels, in their own list", () => {
    expect([...CHANNELS.query].sort()).toEqual([...QUERY_CHANNELS].sort());
    expect(CHANNELS.query.every((c) => c.startsWith("query:"))).toBe(true);
  });

  it("are registered only when a query layer is given", () => {
    const handle = vi.fn();
    registerIpc({ handle }, { state: "idle", snapshot: () => ({ companies: [], selected: null }), on: vi.fn(), connect: vi.fn(), chooseCompanies: vi.fn(), pause: vi.fn(), resume: vi.fn(), syncNow: vi.fn() }, vi.fn());
    expect(handle.mock.calls.map((c) => c[0] as string).filter((c) => c.startsWith("query:"))).toEqual([]);
  });

  it("main registers those five and no channel that writes", () => {
    const { handlers } = wire();
    expect([...handlers.keys()].filter((c) => c.startsWith("query:")).sort()).toEqual([...QUERY_CHANNELS].sort());
    expect([...handlers.keys()].some((c) => /write|update-row|delete|insert|sql|exec/i.test(c))).toBe(false);
  });
});

describe("query handlers return real data in a { ok, data } envelope", () => {
  it("companies, kpis, list, detail, sync-health", () => {
    const { call } = wire();
    const cos = call<{ ok: true; data: CompanyInfo[] }>("query:companies");
    expect(cos.ok).toBe(true);
    expect(cos.data.map((c) => c.name)).toEqual(["Acme Ltd", "Beta Traders", "Delta New", "Gamma Inc"]);

    const k = call<{ ok: true; data: KpiResult }>("query:kpis", { company: "all" });
    expect(k.data.groups.map((g) => g.currency)).toEqual(["INR", "USD"]);

    const l = call<{ ok: true; data: ListResult }>("query:list", { kind: "ledgers", company: fx.ids.acme, pageSize: 3 });
    expect(l.data.rows).toHaveLength(3);
    expect(l.data.total).toBe(11);

    const id = l.data.rows[0]!["id"] as number;
    const d = call<{ ok: true; data: { row: { name: string } } | null }>("query:detail", { kind: "ledger", company: "all", id });
    expect(d.data!.row.name).toBe(l.data.rows[0]!["name"]);
    expect(call<{ ok: true; data: null }>("query:detail", { kind: "ledger", company: "all", id: 99999 })).toEqual({ ok: true, data: null });

    const h = call<{ ok: true; data: { companies: unknown[] } }>("query:sync-health");
    expect(h.data.companies).toHaveLength(4);
  });

  it("the whole reply survives structured clone (plain JSON, no BigInt, no class instances)", () => {
    const { call } = wire();
    for (const r of [call("query:companies"), call("query:kpis", { company: "all" }), call("query:list", { kind: "vouchers", company: "all" }), call("query:sync-health")]) {
      expect(() => structuredClone(r)).not.toThrow();
      expect(() => JSON.stringify(r)).not.toThrow();
    }
  });
});

describe("query handlers reject bad input without touching the data", () => {
  it.each<[string, unknown[]]>([
    ["query:list", [{ kind: "ledgers", company: "all", pageSize: 100000 }]],
    ["query:list", [{ kind: "ledgers", company: "all", pageSize: 0 }]],
    ["query:list", [{ kind: "ledgers", company: "all", page: -1 }]],
    ["query:list", [{ kind: "ledgers", company: "all", sort: "name; DROP TABLE ledgers" }]],
    ["query:list", [{ kind: "sqlite_master", company: "all" }]],
    ["query:list", ["SELECT * FROM ledgers"]],
    ["query:list", []],
    ["query:kpis", [{ company: "x" }]],
    ["query:kpis", [null]],
    ["query:detail", [{ kind: "ledger", company: "all", id: "1 OR 1=1" }]],
    ["query:sync-health", [{ staleAfterMs: -5 }]],
  ])("%s %j -> { ok: false }", (ch, args) => {
    const { call } = wire();
    const r = call<{ ok: boolean; error?: string }>(ch, ...args);
    expect(r.ok).toBe(false);
    expect(typeof r.error).toBe("string");
    expect(r.error).not.toMatch(/SELECT|sqlite|stack|at .*\(/i);
    expect(fx.store.selectAll("SELECT count(*) AS n FROM ledgers")[0]).toEqual({ n: 15 });
  });

  it("an unexpected failure gives a generic message, not internals", () => {
    fx = seed();
    const broken: QueryApi = { ...openReader({ path: fx.path, keyHex: KEY }), companies: () => { throw new Error("SELECT secret FROM ledgers exploded at C:\\Users\\x"); } } as unknown as QueryApi;
    const handlers = new Map<string, Handler>();
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, { state: "idle", snapshot: () => ({ companies: [], selected: null }), on: vi.fn(), connect: vi.fn(), chooseCompanies: vi.fn(), pause: vi.fn(), resume: vi.fn(), syncNow: vi.fn() }, vi.fn(), undefined, broken);
    const r = handlers.get("query:companies")!({}) as { ok: boolean; error: string };
    expect(r).toEqual({ ok: false, error: "Could not read the data." });
  });
});

describe("preload bridge", () => {
  it("adds one method per query channel and sends only the request object", () => {
    const invoke = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: null }));
    const api = createPreloadApi({ invoke, on: vi.fn() });
    void api.queryCompanies();
    void api.queryKpis({ company: "all" });
    void api.queryList({ kind: "ledgers", company: 1 });
    void api.queryDetail({ kind: "voucher", company: "all", id: 3 });
    void api.querySyncHealth();
    expect(invoke.mock.calls).toEqual([
      ["query:companies"],
      ["query:kpis", { company: "all" }],
      ["query:list", { kind: "ledgers", company: 1 }],
      ["query:detail", { kind: "voucher", company: "all", id: 3 }],
      ["query:sync-health"],
    ]);
    expect(Object.keys(api)).toEqual(expect.arrayContaining(["queryCompanies", "queryKpis", "queryList", "queryDetail", "querySyncHealth"]));
  });
});
