import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlanItem } from "../src/main/components/check";
import { applyPlan, ApplyError, ComponentStore, signedText, verifySignature } from "../src/main/components/install";
import { safeRelative, unpackTarGz } from "../src/main/components/tar";

function tar(entries: { name: string; data?: string; type?: string }[]): Buffer {
  const parts: Buffer[] = [];
  for (const e of entries) {
    const body = Buffer.from(e.data ?? "");
    const h = Buffer.alloc(512);
    h.write(e.name, 0);
    h.write(body.length.toString(8).padStart(11, "0"), 124);
    h.write(e.type ?? "0", 156);
    parts.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
const keys = [{ id: "k1", key: raw }];
const limits = { maxBytes: 1_000_000, maxFiles: 100 };

function item(component: PlanItem["component"], version: string, pkg: Buffer, over: Partial<PlanItem> = {}): PlanItem {
  const base = { component, version, sha256: createHash("sha256").update(pkg).digest("hex"), size: pkg.length };
  return { ...base, url: `https://h.example/${component}-${version}.tgz`, signature: sign(null, Buffer.from(signedText(base, "win-x64")), privateKey).toString("base64"), keyId: "k1", provides: {}, requires: {}, notes: "", ...over };
}

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ts-comp-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const opts = (pkgs: Record<string, Buffer>, extra: Partial<Parameters<typeof applyPlan>[1]> = {}) => ({
  store: new ComponentStore(join(dir, "components")), platform: "win-x64", keys, timeoutMs: 5000, keepVersions: 2, limits, work: join(dir, "work"),
  doFetch: async (u: string) => { const p = pkgs[u.split("/").pop()!]; return p ? new Response(new Uint8Array(p)) : new Response("", { status: 404 }); },
  ...extra,
});

describe("signatures", () => {
  it("accepts a good one and rejects tampering or unknown keys", () => {
    const pkg = gzipSync(tar([{ name: "a.txt", data: "x" }]));
    const it1 = item("web", "1.0.0", pkg);
    expect(verifySignature(it1, "win-x64", keys)).toBe(true);
    expect(verifySignature({ ...it1, version: "1.0.1" }, "win-x64", keys)).toBe(false);
    expect(verifySignature(it1, "linux-x64", keys)).toBe(false);
    expect(verifySignature({ ...it1, keyId: "k9" }, "win-x64", keys)).toBe(false);
    expect(verifySignature(it1, "win-x64", [])).toBe(false);
  });
});

describe("unpack", () => {
  const unpack = async (t: Buffer, l = limits) => { const f = join(dir, "p.tgz"); writeFileSync(f, gzipSync(t)); return unpackTarGz(f, join(dir, "out"), l); };
  it("extracts files and folders", async () => {
    expect(await unpack(tar([{ name: "d", type: "5" }, { name: "d/a.txt", data: "hello" }, { name: "b.txt", data: "x".repeat(700) }]))).toBe(2);
    expect(readFileSync(join(dir, "out", "d", "a.txt"), "utf8")).toBe("hello");
  });
  it("refuses unsafe names, links and oversize", async () => {
    await expect(unpack(tar([{ name: "../x", data: "a" }]))).rejects.toThrow();
    await expect(unpack(tar([{ name: "/abs", data: "a" }]))).rejects.toThrow();
    await expect(unpack(tar([{ name: "l", type: "2" }]))).rejects.toThrow(/plain file/);
    await expect(unpack(tar([{ name: "a", data: "x".repeat(50) }]), { maxBytes: 10, maxFiles: 5 })).rejects.toThrow(/larger/);
    expect(() => safeRelative("a/../b")).toThrow();
    expect(() => safeRelative("c:/x")).toThrow();
  });
});

describe("applyPlan", () => {
  const pkgOf = (n: string) => gzipSync(tar([{ name: "v.txt", data: n }]));

  it("installs, activates and keeps the previous version", async () => {
    const p1 = pkgOf("1"), p2 = pkgOf("2");
    const o = opts({ "web-1.0.0.tgz": p1, "web-1.1.0.tgz": p2 });
    await applyPlan([item("web", "1.0.0", p1)], o);
    await applyPlan([item("web", "1.1.0", p2)], o);
    expect(o.store.state()).toEqual({ current: { web: "1.1.0" }, previous: { web: "1.0.0" } });
    expect(readFileSync(join(o.store.dir("web", "1.1.0"), "v.txt"), "utf8")).toBe("2");
    expect(o.store.rollback("web")).toBe(true);
    expect(o.store.current("web")).toBe("1.0.0");
  });

  it("refuses without trusted keys, with a bad signature, or a bad checksum, and leaves nothing behind", async () => {
    const p = pkgOf("1");
    await expect(applyPlan([item("web", "1.0.0", p)], opts({ "web-1.0.0.tgz": p }, { keys: [] }))).rejects.toThrow(/trusted signing key/);
    const o = opts({ "web-1.0.0.tgz": p });
    await expect(applyPlan([item("web", "1.0.0", p, { signature: "AAAA" })], o)).rejects.toThrow(/not signed/);
    await expect(applyPlan([item("web", "1.0.0", p)], opts({ "web-1.0.0.tgz": pkgOf("tampered!") }))).rejects.toThrow(ApplyError);
    expect(o.store.state().current).toEqual({});
    expect(existsSync(o.store.dir("web", "1.0.0"))).toBe(false);
  });

  it("is all or nothing: a failing second item activates neither", async () => {
    const a = pkgOf("a");
    const o = opts({ "agent-1.0.0.tgz": a });
    await expect(applyPlan([item("agent", "1.0.0", a), item("web", "1.0.0", a)], o)).rejects.toThrow();
    expect(o.store.state().current).toEqual({});
    expect(existsSync(o.store.dir("agent", "1.0.0"))).toBe(false);
  });

  it("undoes the activation when the start check fails", async () => {
    const p1 = pkgOf("1"), p2 = pkgOf("2");
    const o = opts({ "web-1.0.0.tgz": p1, "web-1.1.0.tgz": p2 });
    await applyPlan([item("web", "1.0.0", p1)], o);
    await expect(applyPlan([item("web", "1.1.0", p2)], { ...o, afterActivate: async () => { throw new Error("no start"); } })).rejects.toThrow(/undone/);
    expect(o.store.current("web")).toBe("1.0.0");
  });

  it("rejects a download larger than announced", async () => {
    const p = pkgOf("1");
    await expect(applyPlan([item("web", "1.0.0", p, { size: p.length - 1 })], opts({ "web-1.0.0.tgz": p }))).rejects.toThrow();
  });

  it("prunes old versions but keeps current and previous", async () => {
    const o = opts({});
    for (const v of ["1.0.0", "1.1.0", "1.2.0", "1.3.0"]) {
      const p = pkgOf(v);
      o.doFetch = async () => new Response(new Uint8Array(p));
      await applyPlan([item("web", v, p)], { ...o, keepVersions: 0 });
    }
    expect([1, 2, 3].map((i) => existsSync(o.store.dir("web", `1.${i}.0`)))).toEqual([false, true, true]);
    expect(existsSync(o.store.dir("web", "1.0.0"))).toBe(false);
  });
});
