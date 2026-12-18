import { describe, expect, it, vi } from "vitest";
import { CHANNELS, createPreloadApi, exposePreload, registerIpc, secureWebPreferences } from "../src/main/ipc";

const ALLOWED_IN = ["agent:connect", "agent:choose-companies", "agent:pause", "agent:resume", "agent:sync-now", "agent:retry"];
const ALLOWED_OUT = ["agent:state", "agent:progress"];

function fakeController() {
  const listeners: Record<string, (e: unknown) => void> = {};
  return {
    state: "idle" as const,
    snapshot: () => ({ companies: [], selected: null }),
    on: (ev: string, fn: (e: unknown) => void) => void (listeners[ev] = fn),
    connect: vi.fn(async () => {}),
    chooseCompanies: vi.fn(async () => {}),
    pause: vi.fn(),
    resume: vi.fn(),
    syncNow: vi.fn(),
    listeners,
  };
}

describe("IPC allow-list", () => {
  it("lists exactly the approved channels", () => {
    expect([...CHANNELS.in].sort()).toEqual([...ALLOWED_IN].sort());
    expect([...CHANNELS.out].sort()).toEqual([...ALLOWED_OUT].sort());
  });

  it("main registers handlers for those channels and no others", () => {
    const handle = vi.fn();
    registerIpc({ handle }, fakeController(), vi.fn());
    expect(handle.mock.calls.map((c) => c[0]).sort()).toEqual([...ALLOWED_IN].sort());
  });

  it("the preload API talks only on allowed channels", () => {
    const invoke = vi.fn(async (..._a: unknown[]) => {});
    const on = vi.fn();
    const api = createPreloadApi({ invoke, on });
    void api.connect("K7QX-4M2P");
    void api.chooseCompanies(["a"]);
    void api.pause();
    void api.resume();
    void api.syncNow();
    void api.retry();
    api.onState(() => {});
    api.onProgress(() => {});
    expect(invoke.mock.calls.map((c) => c[0]).sort()).toEqual([...ALLOWED_IN].sort());
    expect(on.mock.calls.map((c) => c[0]).sort()).toEqual([...ALLOWED_OUT].sort());
    expect(Object.keys(api).sort()).toEqual(["chooseCompanies", "connect", "onProgress", "onState", "pause", "resume", "retry", "syncNow"]);
  });

  it("exposes only that API through contextBridge, never ipcRenderer", () => {
    const exposeInMainWorld = vi.fn();
    exposePreload({ exposeInMainWorld }, { invoke: vi.fn(async () => {}), on: vi.fn() });
    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
    const [, api] = exposeInMainWorld.mock.calls[0] as [string, Record<string, unknown>];
    expect(JSON.stringify(Object.keys(api))).not.toMatch(/ipcRenderer|send|require/);
  });
});

describe("IPC handlers", () => {
  it("passes a code and guids to the controller and checks their types", async () => {
    const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    const c = fakeController();
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, c, vi.fn());
    await handlers.get("agent:connect")!({}, "K7QX-4M2P");
    expect(c.connect).toHaveBeenCalledWith("K7QX-4M2P");
    await handlers.get("agent:choose-companies")!({}, ["a", "b"]);
    expect(c.chooseCompanies).toHaveBeenCalledWith(["a", "b"]);
    await expect(handlers.get("agent:connect")!({}, 42)).rejects.toThrow();
    await expect(handlers.get("agent:choose-companies")!({}, "a")).rejects.toThrow();
    handlers.get("agent:retry")!({});
    expect(c.syncNow).toHaveBeenCalled();
  });

  it("returns a safe message when pairing fails, so the screen can show it", async () => {
    const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    const c = fakeController();
    c.connect.mockRejectedValueOnce(new Error("That code was not accepted."));
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, c, vi.fn());
    expect(await handlers.get("agent:connect")!({}, "BAD")).toEqual({ error: "That code was not accepted." });
  });

  it("pushes state and progress to the window", () => {
    const c = fakeController();
    const send = vi.fn();
    registerIpc({ handle: vi.fn() }, c, send);
    c.listeners["state"]!("syncing");
    c.listeners["progress"]!({ company: "A", guid: "g", mode: "initial", done: 1, total: 4, entity: "vouchers" });
    expect(send.mock.calls.map((x) => x[0])).toEqual(["agent:state", "agent:progress"]);
  });
});

describe("window security", () => {
  it("isolates the renderer", () => {
    expect(secureWebPreferences("/p/preload.js")).toEqual({ contextIsolation: true, nodeIntegration: false, sandbox: true, preload: "/p/preload.js" });
  });
});
