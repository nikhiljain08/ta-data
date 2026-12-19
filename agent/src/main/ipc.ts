import type { AgentState } from "./controller";
import type { InstallResult, UpdateState } from "./updater";
import type { UpdateMode } from "./update-info";
import type { CompanyInfo, Detail, DetailRequest, KpiResult, ListRequest, ListResult, QueryApi, Scope, SyncHealth } from "./query/types";
import { QueryInputError } from "./query/validate";

/** The only channels the window may use. Nothing here reads or writes Tally (Rule 0). */
export const CHANNELS = {
  out: ["agent:state", "agent:progress", "agent:update-state"],
  in: ["agent:get-state", "agent:choose-companies", "agent:pause", "agent:resume", "agent:sync-now", "agent:retry", "agent:update-check", "agent:update-install", "agent:update-download", "agent:backup", "agent:restore"],
  /** Read-only data requests. Each answers with a QueryReply; none can change anything (D54). */
  query: ["query:companies", "query:kpis", "query:list", "query:detail", "query:sync-health"],
} as const;

/** What every query channel returns. A bad request is { ok: false } with a message safe to show; it never throws across IPC. */
export type QueryReply<T> = { ok: true; data: T } | { ok: false; error: string };

function reply<T>(fn: () => T): QueryReply<T> {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    if (e instanceof QueryInputError) return { ok: false, error: e.message };
    // Internal errors can name SQL or paths: log the text locally, tell the window only that it failed.
    console.error("query failed:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: "Could not read the data." };
  }
}

export interface Snapshot {
  companies: { guid: string; name: string; booksFrom: string }[];
  selected: string[] | null;
}

export interface ControllerLike {
  state: AgentState;
  snapshot(): Snapshot;
  on(ev: "state" | "progress", fn: (e: unknown) => void): void;
  chooseCompanies(guids: string[]): Promise<void>;
  pause(): void;
  resume(): void;
  syncNow(): void;
}

/** The updater as the window sees it. Nothing here touches Tally. */
export interface UpdatesLike {
  version: string;
  getState(): UpdateState;
  onState(fn: (s: UpdateState) => void): void;
  checkNow(): void;
  installNow(): InstallResult;
  /** Opens the fixed download link in the browser. Takes nothing from the window. */
  openDownload(): void;
  mode: UpdateMode;
}

/** Backup and restore as the window sees them. The window sends only a passphrase; main picks the files with its own dialogs. */
export type BackupReply = { ok: true; message: string } | { ok: false; error: string };
export interface BackupLike {
  backup(passphrase: string): Promise<BackupReply>;
  restore(passphrase: string): Promise<BackupReply>;
}

export interface UpdatePayload {
  state: UpdateState;
  version: string;
  mode: UpdateMode;
}

export interface StatePayload extends Snapshot {
  state: AgentState;
  update?: UpdatePayload;
}

export function registerIpc(
  ipc: { handle(ch: string, fn: (e: unknown, ...a: unknown[]) => unknown): void },
  c: ControllerLike,
  send: (ch: (typeof CHANNELS.out)[number], payload: unknown) => void,
  updates?: UpdatesLike,
  queries?: QueryApi,
  backups?: BackupLike,
): void {
  const updatePayload = (): UpdatePayload | undefined => (updates === undefined ? undefined : { state: updates.getState(), version: updates.version, mode: updates.mode });
  const payload = (state: AgentState): StatePayload => {
    const update = updatePayload();
    return { state, ...c.snapshot(), ...(update === undefined ? {} : { update }) };
  };
  c.on("state", (s) => send("agent:state", payload(s as AgentState)));
  c.on("progress", (p) => send("agent:progress", p));

  updates?.onState(() => send("agent:update-state", updatePayload()));
  // The window asks for the current state when it loads: a state change that happened before it was ready is not replayed.
  ipc.handle("agent:get-state", () => payload(c.state));
  ipc.handle("agent:choose-companies", async (_e, guids) => {
    if (!Array.isArray(guids) || !guids.every((g) => typeof g === "string")) throw new Error("guids must be strings");
    await c.chooseCompanies(guids);
  });
  ipc.handle("agent:pause", () => c.pause());
  ipc.handle("agent:resume", () => c.resume());
  ipc.handle("agent:sync-now", () => c.syncNow());
  // "Check again" only wakes the loop; the controller then sends the same read-only company list request.
  ipc.handle("agent:retry", () => c.syncNow());
  // Update checks go only to electron-updater, which talks to our signed releases repo.
  ipc.handle("agent:update-check", () => updates?.checkNow());
  ipc.handle("agent:update-install", () => updates?.installNow() ?? "not-ready");
  // Manual mode: the window sends no URL. Any argument is ignored; main opens its own fixed constant.
  ipc.handle("agent:update-download", () => void updates?.openDownload());

  const passphrase = (v: unknown): string => {
    if (typeof v !== "string") throw new Error("passphrase must be a string");
    return v;
  };
  ipc.handle("agent:backup", (_e, p) => backups?.backup(passphrase(p)) ?? { ok: false, error: "Backup is not available." });
  ipc.handle("agent:restore", (_e, p) => backups?.restore(passphrase(p)) ?? { ok: false, error: "Restore is not available." });

  if (queries !== undefined) {
    // Only the request object is read; the layer validates it again. There is no channel that takes SQL or writes.
    ipc.handle("query:companies", () => reply(() => queries.companies()));
    ipc.handle("query:kpis", (_e, req) => reply(() => queries.kpis(req as { company: Scope })));
    ipc.handle("query:list", (_e, req) => reply(() => queries.list(req as ListRequest)));
    ipc.handle("query:detail", (_e, req) => reply(() => queries.detail(req as DetailRequest)));
    ipc.handle("query:sync-health", (_e, req) => reply(() => queries.syncHealth(req as { staleAfterMs?: number } | undefined)));
  }
}

export interface RendererIpc {
  invoke(ch: string, ...a: unknown[]): Promise<unknown>;
  on(ch: string, fn: (e: unknown, payload: unknown) => void): void;
}

export function createPreloadApi(r: RendererIpc) {
  return {
    onState: (fn: (p: StatePayload) => void) => r.on("agent:state", (_e, p) => fn(p as StatePayload)),
    onProgress: (fn: (p: unknown) => void) => r.on("agent:progress", (_e, p) => fn(p)),
    getState: () => r.invoke("agent:get-state") as Promise<StatePayload>,
    chooseCompanies: (guids: string[]) => r.invoke("agent:choose-companies", guids),
    pause: () => r.invoke("agent:pause"),
    resume: () => r.invoke("agent:resume"),
    syncNow: () => r.invoke("agent:sync-now"),
    retry: () => r.invoke("agent:retry"),
    onUpdateState: (fn: (p: UpdatePayload) => void) => r.on("agent:update-state", (_e, p) => fn(p as UpdatePayload)),
    checkForUpdates: () => r.invoke("agent:update-check"),
    installUpdate: () => r.invoke("agent:update-install") as Promise<InstallResult>,
    downloadUpdate: () => r.invoke("agent:update-download"),
    backupData: (passphrase: string) => r.invoke("agent:backup", passphrase) as Promise<BackupReply>,
    restoreData: (passphrase: string) => r.invoke("agent:restore", passphrase) as Promise<BackupReply>,
    queryCompanies: () => r.invoke("query:companies") as Promise<QueryReply<CompanyInfo[]>>,
    queryKpis: (req: { company: Scope }) => r.invoke("query:kpis", req) as Promise<QueryReply<KpiResult>>,
    queryList: (req: ListRequest) => r.invoke("query:list", req) as Promise<QueryReply<ListResult>>,
    queryDetail: (req: DetailRequest) => r.invoke("query:detail", req) as Promise<QueryReply<Detail | null>>,
    querySyncHealth: (req?: { staleAfterMs?: number }) => (req === undefined ? r.invoke("query:sync-health") : r.invoke("query:sync-health", req)) as Promise<QueryReply<SyncHealth>>,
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
