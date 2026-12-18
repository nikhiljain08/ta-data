import type { AgentState } from "./controller";

/** The only channels the window may use. Nothing here reads or writes Tally (Rule 0). */
export const CHANNELS = {
  out: ["agent:state", "agent:progress"],
  in: ["agent:connect", "agent:choose-companies", "agent:pause", "agent:resume", "agent:sync-now", "agent:retry"],
} as const;

export interface Snapshot {
  companies: { guid: string; name: string; booksFrom: string }[];
  selected: string[] | null;
}

export interface ControllerLike {
  state: AgentState;
  snapshot(): Snapshot;
  on(ev: "state" | "progress", fn: (e: unknown) => void): void;
  connect(code: string): Promise<void>;
  chooseCompanies(guids: string[]): Promise<void>;
  pause(): void;
  resume(): void;
  syncNow(): void;
}

export interface StatePayload extends Snapshot {
  state: AgentState;
}

export function registerIpc(
  ipc: { handle(ch: string, fn: (e: unknown, ...a: unknown[]) => unknown): void },
  c: ControllerLike,
  send: (ch: (typeof CHANNELS.out)[number], payload: unknown) => void,
): void {
  const payload = (state: AgentState): StatePayload => ({ state, ...c.snapshot() });
  c.on("state", (s) => send("agent:state", payload(s as AgentState)));
  c.on("progress", (p) => send("agent:progress", p));

  ipc.handle("agent:connect", async (_e, code) => {
    if (typeof code !== "string") throw new Error("code must be a string");
    try {
      await c.connect(code);
      return {};
    } catch (e) {
      // pair() throws a message that is safe to show; nothing else is passed on.
      return { error: e instanceof Error ? e.message : "Could not connect." };
    }
  });
  ipc.handle("agent:choose-companies", async (_e, guids) => {
    if (!Array.isArray(guids) || !guids.every((g) => typeof g === "string")) throw new Error("guids must be strings");
    await c.chooseCompanies(guids);
  });
  ipc.handle("agent:pause", () => c.pause());
  ipc.handle("agent:resume", () => c.resume());
  ipc.handle("agent:sync-now", () => c.syncNow());
  // "Check again" only wakes the loop; the controller then sends the same read-only company list request.
  ipc.handle("agent:retry", () => c.syncNow());
}

export interface RendererIpc {
  invoke(ch: string, ...a: unknown[]): Promise<unknown>;
  on(ch: string, fn: (e: unknown, payload: unknown) => void): void;
}

export function createPreloadApi(r: RendererIpc) {
  return {
    onState: (fn: (p: StatePayload) => void) => r.on("agent:state", (_e, p) => fn(p as StatePayload)),
    onProgress: (fn: (p: unknown) => void) => r.on("agent:progress", (_e, p) => fn(p)),
    connect: (code: string) => r.invoke("agent:connect", code) as Promise<{ error?: string }>,
    chooseCompanies: (guids: string[]) => r.invoke("agent:choose-companies", guids),
    pause: () => r.invoke("agent:pause"),
    resume: () => r.invoke("agent:resume"),
    syncNow: () => r.invoke("agent:sync-now"),
    retry: () => r.invoke("agent:retry"),
  };
}
export type PreloadApi = ReturnType<typeof createPreloadApi>;

/** Only this object reaches the page. ipcRenderer itself is never exposed. */
export function exposePreload(bridge: { exposeInMainWorld(k: string, v: unknown): void }, r: RendererIpc): void {
  bridge.exposeInMainWorld("agent", createPreloadApi(r));
}

export function secureWebPreferences(preload: string) {
  return { contextIsolation: true, nodeIntegration: false, sandbox: true, preload };
}
