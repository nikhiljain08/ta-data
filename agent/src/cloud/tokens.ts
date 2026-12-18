import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { registerSecret } from "../log";

export interface TokenStore {
  get(): string | null;
  set(t: string): void;
  clear(): void;
}

export class MemoryTokenStore implements TokenStore {
  private t: string | null = null;
  get(): string | null {
    return this.t;
  }
  set(t: string): void {
    registerSecret(t);
    this.t = t;
  }
  clear(): void {
    this.t = null;
  }
}

/** The small part of Electron's safeStorage we use, so this file never imports electron. */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(s: string): Buffer;
  decryptString(b: Buffer): string;
}

export class SafeStorageTokenStore implements TokenStore {
  constructor(
    private readonly storage: SafeStorageLike,
    private readonly path: string,
  ) {}

  get(): string | null {
    try {
      const t = this.storage.decryptString(readFileSync(this.path));
      registerSecret(t);
      return t;
    } catch {
      // Missing, unreadable or from another user: treat as not paired.
      return null;
    }
  }

  set(t: string): void {
    registerSecret(t);
    // Never fall back to plain text: a token on disk in the clear is worse than not pairing.
    if (!this.storage.isEncryptionAvailable()) throw new Error("secure storage encryption is not available on this computer");
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, this.storage.encryptString(t), { mode: 0o600 });
  }

  clear(): void {
    rmSync(this.path, { force: true });
  }
}
