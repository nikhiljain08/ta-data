import { describe, expect, it, vi } from "vitest";
import type { UpdateState } from "../src/main/updater";
import { CHANNELS, createPreloadApi, exposePreload, registerIpc, secureWebPreferences } from "../src/main/ipc";

const ALLOWED_IN = ["agent:get-state", "agent:choose-companies", "agent:pause", "agent:resume", "agent:sync-now", "agent:retry", "agent:update-check", "agent:update-install", "agent:update-download", "agent:backup", "agent:restore"];
const ALLOWED_OUT = ["agent:state", "agent:progress", "agent:update-state"];

function fakeUpdates() {
  let cur: UpdateState = { kind: "idle" };
  let fn: (s: UpdateState) => void = () => {};
  return {
    getState: () => cur,
    onState: (f: (s: UpdateState) => void) => void (fn = f),
    checkNow: vi.fn(),
    installNow: vi.fn((): "busy" => "busy"),
    openDownload: vi.fn(),
    mode: "manual" as const,
    version: "1.0.0",
    emit: (s: UpdateState) => {
      cur = s;
      fn(s);
    },
  };
}

function fakeController() {
  const listeners: Record<string, (e: unknown) => void> = {};
  return {
    state: "idle" as const,
    snapshot: () => ({ companies: [], selected: null }),
    on: (ev: string, fn: (e: unknown) => void) => void (listeners[ev] = fn),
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
    registerIpc({ handle }, fakeController(), vi.fn(), fakeUpdates());
    expect(handle.mock.calls.map((c) => c[0]).sort()).toEqual([...ALLOWED_IN].sort());
  });

  it("the preload API talks only on allowed channels", () => {
    const invoke = vi.fn(async (..._a: unknown[]) => {});
    const on = vi.fn();
    const api = createPreloadApi({ invoke, on });
    void api.getState();
    void api.chooseCompanies(["a"]);
    void api.pause();
    void api.resume();
    void api.syncNow();
    void api.retry();
    void api.checkForUpdates();
    void api.installUpdate();
    void api.downloadUpdate();
    void api.backupData("passphrase1");
    void api.restoreData("passphrase1");
    api.onState(() => {});
    api.onProgress(() => {});
    api.onUpdateState(() => {});
    expect(invoke.mock.calls.map((c) => c[0]).sort()).toEqual([...ALLOWED_IN].sort());
    expect(on.mock.calls.map((c) => c[0]).sort()).toEqual([...ALLOWED_OUT].sort());
    expect(Object.keys(api).sort()).toEqual(["backupData", "checkForUpdates", "chooseCompanies", "downloadUpdate", "getState", "installUpdate", "onProgress", "onState", "onUpdateState", "pause", "queryCompanies", "queryDetail", "queryKpis", "queryList", "querySyncHealth", "restoreData", "resume", "retry", "syncNow"]);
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
  it("passes guids to the controller and checks their types", async () => {
    const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    const c = fakeController();
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, c, vi.fn());
    await handlers.get("agent:choose-companies")!({}, ["a", "b"]);
    expect(c.chooseCompanies).toHaveBeenCalledWith(["a", "b"]);
    await expect(handlers.get("agent:choose-companies")!({}, "a")).rejects.toThrow();
    handlers.get("agent:retry")!({});
    expect(c.syncNow).toHaveBeenCalled();
  });

  it("answers get-state with the current state, so a window that loads late still shows the right screen", async () => {
    const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    const c = { ...fakeController(), state: "choose-companies" as const, snapshot: () => ({ companies: [{ guid: "g", name: "Abc", booksFrom: "20240401" }], selected: null }) };
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, c, vi.fn());
    expect(await handlers.get("agent:get-state")!({})).toEqual({ state: "choose-companies", companies: [{ guid: "g", name: "Abc", booksFrom: "20240401" }], selected: null });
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

describe("update IPC", () => {
  it("check and install go to the updater; install returns its result", async () => {
    const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    const up = fakeUpdates();
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, fakeController(), vi.fn(), up);
    handlers.get("agent:update-check")!({});
    expect(up.checkNow).toHaveBeenCalled();
    expect(handlers.get("agent:update-install")!({})).toBe("busy");
  });
  it("update-download takes no argument from the window and opens only the fixed link via the updater", async () => {
    const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    const up = fakeUpdates();
    registerIpc({ handle: (ch, fn) => void handlers.set(ch, fn) }, fakeController(), vi.fn(), up);
    handlers.get("agent:update-download")!({}, "https://evil.example/x.exe");
    expect(up.openDownload).toHaveBeenCalledTimes(1);
    expect(up.openDownload.mock.calls[0]).toEqual([]);
  });
  it("the preload sends no url on update-download", () => {
    const invoke = vi.fn(async (..._a: unknown[]) => {});
    createPreloadApi({ invoke, on: vi.fn() }).downloadUpdate();
    expect(invoke.mock.calls[0]).toEqual(["agent:update-download"]);
  });
  it("pushes update state with the app version", () => {
    const send = vi.fn();
    const up = fakeUpdates();
    registerIpc({ handle: vi.fn() }, fakeController(), send, up);
    up.emit({ kind: "checking" });
    expect(send).toHaveBeenCalledWith("agent:update-state", { state: { kind: "checking" }, version: "1.0.0", mode: "manual" });
  });
  it("the state payload is also available on request through the state push", () => {
    const send = vi.fn();
    const c = fakeController();
    registerIpc({ handle: vi.fn() }, c, send, fakeUpdates());
    c.listeners["state"]!("idle");
    expect(send.mock.calls[0]![1]).toMatchObject({ update: { state: { kind: "idle" }, version: "1.0.0" } });
  });
});

describe("window security", () => {
  it("isolates the renderer", () => {
    expect(secureWebPreferences("/p/preload.js")).toEqual({ contextIsolation: true, nodeIntegration: false, sandbox: true, preload: "/p/preload.js" });
  });
});
