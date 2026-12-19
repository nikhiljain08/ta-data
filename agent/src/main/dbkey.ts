import { randomBytes as nodeRandomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { SafeStorageLike } from "../cloud/tokens";

const HEX_KEY = /^[0-9a-f]{64}$/;

export interface DbKeyDeps {
  storage: SafeStorageLike;
  path: string;
  randomBytes?: (n: number) => Buffer;
}

/**
 * Returns the 32-byte database key as 64 hex chars. First run: makes a random key and stores it
 * wrapped by safeStorage (DPAPI on Windows). Later runs: unwraps it.
 * A key file that cannot be read is an error, never replaced: a new key would orphan the data.
 */
export function loadOrCreateDbKey({ storage, path, randomBytes = nodeRandomBytes }: DbKeyDeps): string {
  if (!storage.isEncryptionAvailable()) throw new Error("secure storage encryption is not available on this computer");

  if (existsSync(path)) {
    let key: string;
    try {
      key = storage.decryptString(readFileSync(path));
    } catch {
      throw new Error("database key file cannot be read");
    }
    if (!HEX_KEY.test(key)) throw new Error("database key file cannot be read");
    return key;
  }

  const raw = randomBytes(32);
  if (raw.length !== 32) throw new Error("database key needs 32 bytes");
  const key = raw.toString("hex");
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, storage.encryptString(key), { mode: 0o600 });
  renameSync(tmp, path);
  return key;
}

/** SQLCipher-style raw key pragma. Only 64 hex chars pass, so nothing can be injected. */
export function keyPragma(hexKey: string): string {
  if (!HEX_KEY.test(hexKey)) throw new Error("database key must be 64 hex characters");
  return `key="x'${hexKey}'"`;
}
