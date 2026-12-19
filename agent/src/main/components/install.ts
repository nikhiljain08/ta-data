import { createHash, createPublicKey, verify } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TrustedKey } from "../../config/update-config";
import { compareVersions } from "../update-info";
import type { ComponentId, ComponentsFetch, PlanItem } from "./check";
import { unpackTarGz, UnpackError, type UnpackLimits } from "./tar";

export class ApplyError extends Error {}

/** What a release signature covers. The publish script signs exactly this text. */
export function signedText(item: Pick<PlanItem, "component" | "version" | "sha256" | "size">, platform: string): string {
  return `tallysync-release-v1\n${item.component}\n${item.version}\n${platform}\n${item.sha256}\n${item.size}`;
}

const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");

export function verifySignature(item: PlanItem, platform: string, keys: TrustedKey[]): boolean {
  const k = keys.find((x) => x.id === item.keyId);
  if (k === undefined) return false;
  try {
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(k.key, "base64")]), format: "der", type: "spki" });
    return verify(null, Buffer.from(signedText(item, platform)), key, Buffer.from(item.signature, "base64"));
  } catch {
    return false;
  }
}

/** Streams the file to `dest`, never taking more than `size` bytes, and checks the hash at the end. */
export async function download(item: PlanItem, dest: string, doFetch: ComponentsFetch, timeoutMs: number): Promise<void> {
  const res = await doFetch(item.url, { method: "GET", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  if (res.status !== 200 || res.body === null) throw new ApplyError("The download failed.");
  const hash = createHash("sha256");
  const out = createWriteStream(dest, { flags: "wx" });
  let got = 0;
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      got += chunk.length;
      if (got > item.size) throw new ApplyError("The download is larger than announced.");
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
  } finally {
    await new Promise<void>((r) => out.end(() => r()));
  }
  if (got !== item.size || hash.digest("hex") !== item.sha256) throw new ApplyError("The download does not match its checksum.");
}

export interface StateFile {
  current: Partial<Record<ComponentId, string>>;
  previous: Partial<Record<ComponentId, string>>;
}

/** Layout: `<root>/<component>/<version>/...` and `<root>/state.json`, which names the version in use and the one before it. */
export class ComponentStore {
  constructor(private readonly root: string) {}

  state(): StateFile {
    try {
      const s = JSON.parse(readFileSync(join(this.root, "state.json"), "utf8")) as Partial<StateFile>;
      return { current: s.current ?? {}, previous: s.previous ?? {} };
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
    return join(this.root, id, version);
  }

  current(id: ComponentId): string | null {
    return this.state().current[id] ?? null;
  }

  has(id: ComponentId, version: string): boolean {
    return existsSync(this.dir(id, version));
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

  /** Removes old versions, always keeping the current and the previous one and the newest `keep` in all. */
  prune(id: ComponentId, keep: number): void {
    const s = this.state();
    const dir = join(this.root, id);
    if (!existsSync(dir)) return;
    const keepSet = new Set([s.current[id], s.previous[id]].filter((v): v is string => v !== undefined));
    const all = readdirSync(dir).filter((v) => /^\d+\.\d+\.\d+/.test(v)).sort((a, b) => compareVersions(b, a));
    for (const v of all.slice(0, Math.max(0, keep))) keepSet.add(v);
    for (const v of all) if (!keepSet.has(v)) rmSync(join(dir, v), { recursive: true, force: true });
  }
}

export interface ApplyOptions {
  store: ComponentStore;
  platform: string;
  keys: TrustedKey[];
  doFetch: ComponentsFetch;
  timeoutMs: number;
  keepVersions: number;
  limits: UnpackLimits;
  /** A scratch folder for downloads, on the same drive as the store so the final move is a rename. */
  work: string;
  /** Runs after everything is staged and activated. If it throws, every activation is undone. */
  afterActivate?: (applied: PlanItem[]) => Promise<void>;
  progress?: (step: string) => void;
}

/**
 * All-or-nothing: every item is downloaded, checked (size, SHA-256, signature) and unpacked into its own folder first.
 * Only when all of them are ready are they switched on, in plan order, so a half-finished plan never mixes layers.
 */
export async function applyPlan(plan: PlanItem[], o: ApplyOptions): Promise<PlanItem[]> {
  if (plan.length === 0) return [];
  if (o.keys.length === 0) throw new ApplyError("No trusted signing key is configured, so upgrades cannot be applied.");
  rmSync(o.work, { recursive: true, force: true });
  mkdirSync(o.work, { recursive: true });
  const staged: { item: PlanItem; fresh: boolean }[] = [];
  try {
    for (const item of plan) {
      if (!verifySignature(item, o.platform, o.keys)) throw new ApplyError(`The ${item.component} ${item.version} package is not signed by a trusted key.`);
      if (o.store.has(item.component, item.version)) {
        staged.push({ item, fresh: false });
        continue;
      }
      o.progress?.(`Downloading ${item.component} ${item.version}`);
      const file = join(o.work, `${item.component}-${item.version}.tgz`);
      await download(item, file, o.doFetch, o.timeoutMs);
      o.progress?.(`Unpacking ${item.component} ${item.version}`);
      const tmp = join(o.work, `${item.component}-${item.version}`);
      await unpackTarGz(file, tmp, o.limits);
      mkdirSync(join(o.store.dir(item.component, item.version), ".."), { recursive: true });
      renameSync(tmp, o.store.dir(item.component, item.version));
      rmSync(file, { force: true });
      staged.push({ item, fresh: true });
    }
  } catch (e) {
    for (const s of staged) if (s.fresh) rmSync(o.store.dir(s.item.component, s.item.version), { recursive: true, force: true });
    rmSync(o.work, { recursive: true, force: true });
    throw e instanceof ApplyError ? e : e instanceof UnpackError ? new ApplyError(e.message) : new ApplyError("The upgrade could not be prepared.");
  }
  const before = o.store.state();
  const applied: PlanItem[] = [];
  try {
    for (const s of staged) {
      o.store.activate(s.item.component, s.item.version);
      applied.push(s.item);
    }
    await o.afterActivate?.(applied);
  } catch {
    o.store.restore(before);
    throw new ApplyError("The upgrade did not start correctly and was undone.");
  } finally {
    rmSync(o.work, { recursive: true, force: true });
  }
  for (const item of applied) o.store.prune(item.component, o.keepVersions);
  return applied;
}
