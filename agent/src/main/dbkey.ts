import { randomBytes as nodeRandomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const HEX_KEY = /^[0-9a-f]{64}$/;

/**
 * The async part of Electron's safeStorage (the sync calls are deprecated since Electron 45).
 * Kept as an interface so this file never imports electron and tests pass a fake.
 */
export interface AsyncSafeStorage {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(plainText: string): Promise<Buffer>;
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export interface DbKeyDeps {
  storage: AsyncSafeStorage;
  path: string;
  randomBytes?: (n: number) => Buffer;
}

/**
 * Returns the 32-byte database key as 64 hex chars. First run: makes a random key and stores it
 * wrapped by safeStorage (DPAPI on Windows). Later runs: unwraps it.
 * A key file that cannot be read is an error, never replaced: a new key would orphan the data.
 */
export async function loadOrCreateDbKey({ storage, path, randomBytes = nodeRandomBytes }: DbKeyDeps): Promise<string> {
  if (!(await storage.isAsyncEncryptionAvailable())) throw new Error("secure storage encryption is not available on this computer");

  if (existsSync(path)) {
    let key: string;
    let reEncrypt: boolean;
    try {
      const r = await storage.decryptStringAsync(readFileSync(path));
      key = r.result;
      reEncrypt = r.shouldReEncrypt;
    } catch {
      throw new Error("database key file cannot be read");
    }
    if (!HEX_KEY.test(key)) throw new Error("database key file cannot be read");
    // The OS asked for a fresh wrap (its own key rotated). Best effort: the old wrap still works.
    if (reEncrypt) await writeWrapped(storage, path, key).catch(() => {});
    return key;
  }

  const raw = randomBytes(32);
  if (raw.length !== 32) throw new Error("database key needs 32 bytes");
  const key = raw.toString("hex");
  await writeWrapped(storage, path, key);
  return key;
}

/** Wraps an existing key (a restored backup's) with this computer's safeStorage and saves it. */
export async function storeDbKey({ storage, path, keyHex }: { storage: AsyncSafeStorage; path: string; keyHex: string }): Promise<void> {
  if (!HEX_KEY.test(keyHex)) throw new Error("database key must be 64 hex characters");
  if (!(await storage.isAsyncEncryptionAvailable())) throw new Error("secure storage encryption is not available on this computer");
  await writeWrapped(storage, path, keyHex);
}

async function writeWrapped(storage: AsyncSafeStorage, path: string, key: string): Promise<void> {
  const wrapped = await storage.encryptStringAsync(key);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, wrapped, { mode: 0o600 });
  renameSync(tmp, path);
}

/** SQLCipher-style raw key pragma. Only 64 hex chars pass, so nothing can be injected. */
export function keyPragma(hexKey: string): string {
  if (!HEX_KEY.test(hexKey)) throw new Error("database key must be 64 hex characters");
  return `key="x'${hexKey}'"`;
}
