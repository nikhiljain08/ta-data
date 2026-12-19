import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keyPragma, loadOrCreateDbKey } from "../src/main/dbkey";
import type { SafeStorageLike } from "../src/cloud/tokens";

// Fake DPAPI: reversible, but not readable as plain text.
function fakeStorage(available = true): SafeStorageLike & { decrypts: number } {
  return {
    decrypts: 0,
    isEncryptionAvailable: () => available,
    encryptString: (s) => Buffer.from(Buffer.from(s, "utf8").reverse().map((b) => b ^ 0x5a)),
    decryptString(b) {
      this.decrypts++;
      return Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a)).reverse().toString("utf8");
    },
  };
}
const HEX = "ab".repeat(32);
const rnd = (n: number) => Buffer.alloc(n, 0xab);
const newPath = () => join(mkdtempSync(join(tmpdir(), "dbkey-")), "sub", "db.key");

describe("loadOrCreateDbKey", () => {
  it("creates a 32-byte key on first run and stores it wrapped, never in plain text", () => {
    const path = newPath();
    const key = loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    expect(key).toBe(HEX);
    expect(readFileSync(path).includes(HEX)).toBe(false);
  });

  it("returns the same key on the next start without making a new one", () => {
    const path = newPath();
    const s = fakeStorage();
    loadOrCreateDbKey({ storage: s, path, randomBytes: rnd });
    const again = loadOrCreateDbKey({ storage: s, path, randomBytes: () => Buffer.alloc(32, 1) });
    expect(again).toBe(HEX);
  });

  it("refuses when secure storage is not available (no plain text fallback) and writes nothing", () => {
    const path = newPath();
    expect(() => loadOrCreateDbKey({ storage: fakeStorage(false), path, randomBytes: rnd })).toThrow(/not available/);
    expect(existsSync(path)).toBe(false);
  });

  it("does not replace a key file it cannot read (that would orphan the database)", () => {
    const path = newPath();
    const s = fakeStorage();
    loadOrCreateDbKey({ storage: s, path, randomBytes: rnd });
    const before = readFileSync(path);
    const broken: SafeStorageLike = { ...s, decryptString: () => { throw new Error("other user"); } };
    expect(() => loadOrCreateDbKey({ storage: broken, path, randomBytes: rnd })).toThrow(/cannot be read/);
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it("rejects a stored value that is not a 64 hex key", () => {
    const path = newPath();
    const s = fakeStorage();
    loadOrCreateDbKey({ storage: s, path, randomBytes: rnd });
    writeFileSync(path, s.encryptString("not-a-key"));
    expect(() => loadOrCreateDbKey({ storage: s, path, randomBytes: rnd })).toThrow(/cannot be read/);
  });

  it("rejects a random source that returns the wrong length", () => {
    expect(() => loadOrCreateDbKey({ storage: fakeStorage(), path: newPath(), randomBytes: () => Buffer.alloc(16) })).toThrow(/32 bytes/);
  });

  it("leaves no temp file behind and errors never contain the key", () => {
    const path = newPath();
    loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
    expect(readdirSync(join(path, ".."))).toEqual(["db.key"]);
    writeFileSync(path, Buffer.from("junk"));
    try {
      loadOrCreateDbKey({ storage: fakeStorage(), path, randomBytes: rnd });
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
