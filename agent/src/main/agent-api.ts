import type { ComponentsState } from "./components/check";
import type { AgentState } from "./controller";
import type { InstallResult, UpdateState } from "./updater";
import type { UpdateMode } from "./update-info";
import { QueryInputError } from "./query/validate";
import type { RemoteInfo } from "./web/remote";
import type { ActivityEntry, ActivityLog } from "./activity";

/** What a read-only data request returns. A bad request is { ok: false } with a message safe to show; it never throws. */
export type QueryReply<T> = { ok: true; data: T } | { ok: false; error: string };

export function reply<T>(fn: () => T): QueryReply<T> {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    if (e instanceof QueryInputError) return { ok: false, error: e.message };
    // Internal errors can name SQL or paths: log the text locally, tell the page only that it failed.
    console.error("query failed:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: "Could not read the data." };
  }
}

export interface Snapshot {
  companies: { guid: string; name: string; booksFrom: string }[];
  selected: string[] | null;
}

/** The sync controller as the website sees it. Nothing here reads or writes Tally (Rule 0). */
export interface ControllerLike {
  state: AgentState;
  snapshot(): Snapshot;
  on(ev: "state" | "progress", fn: (e: unknown) => void): void;
  chooseCompanies(guids: string[]): Promise<void>;
  pause(): void;
  resume(): void;
  syncNow(): void;
}

export interface UpdatesLike {
  version: string;
  getState(): UpdateState;
  checkNow(): void;
  installNow(): InstallResult;
  /** Opens the fixed download link in the browser. Takes nothing from the page. */
  openDownload(): void;
  mode: UpdateMode;
  components?(): ComponentsState;
  applyComponents?(): void;
  /** The version of each layer that is running (D67). */
  layers?(): LayerVersions;
}

export interface LayerVersions {
  runtime: string;
  agent: string;
  /** null while the website app is starting. */
  web: string | null;
}

export interface UpdatePayload {
  state: UpdateState;
  version: string;
  mode: UpdateMode;
  components?: ComponentsState;
  layers?: LayerVersions;
}

export type BackupReply = { ok: true; message: string } | { ok: false; error: string };

/** Backup and restore. The page sends only a passphrase; main picks the files with its own dialogs. */
export interface BackupLike {
  backup(passphrase: string): Promise<BackupReply>;
  restore(passphrase: string): Promise<BackupReply>;
}

export type Progress = Record<string, { done: number; total: number; entity?: string }>;

export interface StatePayload extends Snapshot {
  state: AgentState;
  progress: Progress;
  update?: UpdatePayload;
  /** Whether a sign-in PIN exists. null = PIN sign-in is not offered (tests). */
  pinSet?: boolean | null;
  /** True when the one asking is another device (D72). */
  remote?: true;
  /** Remote access as its owner sees it. Never sent to a remote device. */
  remoteAccess?: RemoteInfo;
}

/** Everything the website may ask the agent to do besides reading data. Each is a control of the agent itself. */
export interface AgentApi {
  state(): StatePayload;
  /** The last requests sent to Tally, newest first. */
  activity(): ActivityEntry[];
  chooseCompanies(guids: string[]): Promise<void>;
  pause(): void;
  resume(): void;
  syncNow(): void;
  updateCheck(): void;
  updateInstall(): InstallResult;
  updateDownload(): void;
  componentsApply(): void;
  backup(passphrase: string): Promise<BackupReply>;
  restore(passphrase: string): Promise<BackupReply>;
}

export function createAgentApi(c: ControllerLike, updates?: UpdatesLike, backups?: BackupLike, activity?: ActivityLog): AgentApi {
  const progress: Progress = {};
  c.on("progress", (e) => {
    const p = e as { guid?: unknown; done?: unknown; total?: unknown; entity?: unknown };
    if (typeof p.guid === "string" && typeof p.done === "number" && typeof p.total === "number") {
      progress[p.guid] = { done: p.done, total: p.total, ...(typeof p.entity === "string" ? { entity: p.entity } : {}) };
    }
  });
  return {
    state: () => ({
      state: c.state,
      ...c.snapshot(),
      progress: { ...progress },
      ...(updates === undefined ? {} : { update: { state: updates.getState(), version: updates.version, mode: updates.mode, ...(updates.components === undefined ? {} : { components: updates.components() }), ...(updates.layers === undefined ? {} : { layers: updates.layers() }) } }),
    }),
    activity: () => activity?.recent() ?? [],
    chooseCompanies: (guids) => c.chooseCompanies(guids),
    pause: () => c.pause(),
    resume: () => c.resume(),
    syncNow: () => c.syncNow(),
    updateCheck: () => updates?.checkNow(),
    updateInstall: () => updates?.installNow() ?? "not-ready",
    updateDownload: () => updates?.openDownload(),
    componentsApply: () => updates?.applyComponents?.(),
    backup: (p) => backups?.backup(p) ?? Promise.resolve({ ok: false, error: "Backup is not available." }),
    restore: (p) => backups?.restore(p) ?? Promise.resolve({ ok: false, error: "Restore is not available." }),
  };
}
