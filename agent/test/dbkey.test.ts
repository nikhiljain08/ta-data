import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keyPragma, loadOrCreateDbKey } from "../src/main/dbkey";
import type { AsyncSafeStorage } from "../src/main/dbkey";

// Fake DPAPI (async API): reversible, but not readable as plain text.
function fakeStorage(available = true, reEncrypt = false): AsyncSafeStorage & { decrypts: number } {
  return {
    decrypts: 0,
    isAsyncEncryptionAvailable: async () => available,
    encryptStringAsync: async (s) => Buffer.from(Buffer.from(s, "utf8").reverse().map((b) => b ^ 0x5a)),
    async decryptStringAsync(b) {
      this.decrypts++;
      return { result: Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a)).reverse().toString("utf8"), shouldReEncrypt: reEncrypt };
    },
  };
}
const HEX = "ab".repeat(32);
const rnd = (n: number) => Buffer.alloc(n, 0xab);
const newPath = () => join(mkdtempSync(join(tmpdir(), "dbkey-")), "sub", "db.key");

describe("loadOrCreateDbKey", () => {
  it("creates a 32-byte key on first run and stores it wrapped, never in plain text", async () => {
    const path = newPath();
    const key = await loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    expect(key).toBe(HEX);
    expect(readFileSync(path).includes(HEX)).toBe(false);
  });

  it("returns the same key on the next start without making a new one", async () => {
    const path = newPath();
    const s = fakeStorage();
    await loadOrCreateDbKey({ storage: s, path, randomBytes: rnd });
    const again = await loadOrCreateDbKey({ storage: s, path, randomBytes: () => Buffer.alloc(32, 1) });
    expect(again).toBe(HEX);
  });

  it("refuses when secure storage is not available (no plain text fallback) and writes nothing", async () => {
    const path = newPath();
    await expect(loadOrCreateDbKey({ storage: fakeStorage(false), path, randomBytes: rnd })).rejects.toThrow(/not available/);
    expect(existsSync(path)).toBe(false);
  });

  it("does not replace a key file it cannot read (that would orphan the database)", async () => {
    const path = newPath();
    const s = fakeStorage();
    await loadOrCreateDbKey({ storage: s, path, randomBytes: rnd });
    const before = readFileSync(path);
    const broken: AsyncSafeStorage = { ...s, decryptStringAsync: async () => { throw new Error("other user"); } };
    await expect(loadOrCreateDbKey({ storage: broken, path, randomBytes: rnd })).rejects.toThrow(/cannot be read/);
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it("rejects a stored value that is not a 64 hex key", async () => {
    const path = newPath();
    const s = fakeStorage();
    await loadOrCreateDbKey({ storage: s, path, randomBytes: rnd });
    writeFileSync(path, await s.encryptStringAsync("not-a-key"));
    await expect(loadOrCreateDbKey({ storage: s, path, randomBytes: rnd })).rejects.toThrow(/cannot be read/);
  });

  it("rejects a random source that returns the wrong length", async () => {
    await expect(loadOrCreateDbKey({ storage: fakeStorage(), path: newPath(), randomBytes: () => Buffer.alloc(16) })).rejects.toThrow(/32 bytes/);
  });

  it("when the OS says the wrapped key should be re-encrypted, rewrites the file and still returns the same key", async () => {
    const path = newPath();
    await loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    const before = readFileSync(path);
    let encrypts = 0;
    const s = fakeStorage(true, true);
    const enc = s.encryptStringAsync;
    s.encryptStringAsync = async (x) => (encrypts++, enc(x));
    expect(await loadOrCreateDbKey({ storage: s, path, randomBytes: rnd })).toBe(HEX);
    expect(encrypts).toBe(1);
    expect(readFileSync(path).equals(before)).toBe(true); // fake is deterministic; the point is that it was rewritten without error
    expect(readdirSync(join(path, ".."))).toEqual(["db.key"]);
  });

  it("a failed re-encrypt never blocks opening the database", async () => {
    const path = newPath();
    await loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    const s = fakeStorage(true, true);
    s.encryptStringAsync = async () => { throw new Error("os busy"); };
    expect(await loadOrCreateDbKey({ storage: s, path, randomBytes: rnd })).toBe(HEX);
  });

  it("does not call the deprecated sync API", async () => {
    const s = fakeStorage() as unknown as Record<string, unknown>;
    for (const k of ["isEncryptionAvailable", "encryptString", "decryptString"]) s[k] = () => { throw new Error(`deprecated ${k} used`); };
    const path = newPath();
    await loadOrCreateDbKey({ storage: s as unknown as AsyncSafeStorage, path, randomBytes: rnd });
    expect(await loadOrCreateDbKey({ storage: s as unknown as AsyncSafeStorage, path, randomBytes: rnd })).toBe(HEX);
  });

  it("leaves no temp file behind and errors never contain the key", async () => {
    const path = newPath();
    await loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    expect(readdirSync(join(path, ".."))).toEqual(["db.key"]);
    writeFileSync(path, Buffer.from("junk"));
    try {
      await loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    } catch (e) {
      expect(String((e as Error).message)).not.toContain(HEX);
    }
  });
});

describe("keyPragma", () => {
  it("builds the raw-key pragma for 64 hex chars", () => {
    expect(keyPragma(HEX)).toBe(`key="x'${HEX}'"`);
  });
  it("rejects anything else (no SQL injection through the key)", () => {
    expect(() => keyPragma("abc")).toThrow();
    expect(() => keyPragma(`${"a".repeat(63)}'`)).toThrow();
    expect(() => keyPragma(`${"g".repeat(64)}`)).toThrow();
  });
});
