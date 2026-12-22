import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareVersions } from "../update-info";
import type { ComponentId } from "./check";

export interface Versions {
  current: Partial<Record<ComponentId, string>>;
  previous: Partial<Record<ComponentId, string>>;
}

/** A new agent that has not yet shown that it works. `before` is what to go back to, the website included: it may need the new agent. */
export interface Trial {
  version: string;
  starts: number;
  before: Versions;
}

export interface StateFile extends Versions {
  trial?: Trial;
  /** Versions that did not start on this computer. They are not offered again. */
  rejected?: Partial<Record<ComponentId, string[]>>;
}

const VERSION = /^\d+\.\d+\.\d+$/;
const MAX_REJECTED = 20;
/** Any start count at or above this ends the trial at the next start. */
export const MAX_TRIAL_STARTS = 2;

/** Layout: `<root>/<component>/<version>/...` and `<root>/state.json`, which names the version in use and the one before it. */
export class ComponentStore {
  constructor(private readonly root: string) {}

  state(): StateFile {
    try {
      const s = JSON.parse(readFileSync(join(this.root, "state.json"), "utf8")) as Partial<StateFile>;
      return { ...s, current: s.current ?? {}, previous: s.previous ?? {} };
    } catch {
      return { current: {}, previous: {} };
    }
  }

  private write(s: StateFile): void {
    mkdirSync(this.root, { recursive: true });
    const tmp = join(this.root, "state.json.tmp");
    writeFileSync(tmp, JSON.stringify(s, null, 2));
    renameSync(tmp, join(this.root, "state.json"));
  }

  dir(id: ComponentId, version: string): string {
    // The version becomes a folder name, and the state file is plain text on disk.
    if (!VERSION.test(version)) throw new Error("bad version");
    return join(this.root, id, version);
  }

  current(id: ComponentId): string | null {
    return this.state().current[id] ?? null;
  }

  has(id: ComponentId, version: string): boolean {
    return VERSION.test(version) && existsSync(this.dir(id, version));
  }

  /** Downloaded versions worth starting, best first: the current and the previous one, if they are newer than what the installer brought. */
  candidates(id: ComponentId, shipped: string): string[] {
    const s = this.state();
    const list = [s.current[id], s.previous[id]].filter((v): v is string => v !== undefined && this.has(id, v) && compareVersions(v, shipped) > 0);
    return [...new Set(list)].filter((v) => !this.isRejected(id, v));
  }

  activate(id: ComponentId, version: string): void {
    const s = this.state();
    if (s.current[id] === version) return;
    if (s.current[id] !== undefined) s.previous[id] = s.current[id];
    s.current[id] = version;
    this.write(s);
  }

  /** Puts a saved state back, undoing activations. */
  restore(s: StateFile): void {
    this.write(s);
  }

  /** Back to the version before. Returns false when there is none. */
  rollback(id: ComponentId): boolean {
    const s = this.state();
    const prev = s.previous[id];
    if (prev === undefined || !this.has(id, prev)) return false;
    s.current[id] = prev;
    delete s.previous[id];
    this.write(s);
    return true;
  }

  isRejected(id: ComponentId, version: string): boolean {
    return this.state().rejected?.[id]?.includes(version) ?? false;
  }

  /** Marks a version as not working here and stops using it. */
  reject(id: ComponentId, version: string): void {
    const s = this.state();
    const list = s.rejected?.[id] ?? [];
    if (!list.includes(version)) s.rejected = { ...s.rejected, [id]: [...list, version].slice(-MAX_REJECTED) };
    if (s.current[id] === version) {
      if (s.previous[id] === undefined) delete s.current[id];
      else s.current[id] = s.previous[id];
      delete s.previous[id];
    }
    this.write(s);
  }

  beginTrial(version: string, before: Versions): void {
    this.write({ ...this.state(), trial: { version, starts: 0, before } });
  }

  countStart(): void {
    const s = this.state();
    if (s.trial !== undefined) this.write({ ...s, trial: { ...s.trial, starts: s.trial.starts + 1 } });
  }

  /** The new agent said itself that it cannot work: the next start goes back at once. */
  failTrial(): void {
    const s = this.state();
    if (s.trial !== undefined) this.write({ ...s, trial: { ...s.trial, starts: MAX_TRIAL_STARTS } });
  }

  /** The trial is over and the version stays. */
  endTrial(): void {
    const { trial: _done, ...s } = this.state();
    if (_done !== undefined) this.write(s);
  }

  /** The trial failed: everything that came with it is undone. */
  rejectTrial(): void {
    const { trial, ...s } = this.state();
    if (trial === undefined) return;
    this.write({ ...s, current: trial.before.current, previous: trial.before.previous });
    this.reject("agent", trial.version);
  }

  /** Removes old versions, always keeping the current and the previous one and the newest `keep` in all. */
  prune(id: ComponentId, keep: number): void {
    const s = this.state();
    const dir = join(this.root, id);
    if (!existsSync(dir)) return;
    const keepSet = new Set([s.current[id], s.previous[id]].filter((v): v is string => v !== undefined));
    const all = readdirSync(dir).filter((v) => VERSION.test(v)).sort((a, b) => compareVersions(b, a));
    for (const v of all.slice(0, Math.max(0, keep))) keepSet.add(v);
    for (const v of all) if (!keepSet.has(v)) rmSync(join(dir, v), { recursive: true, force: true });
  }
}
